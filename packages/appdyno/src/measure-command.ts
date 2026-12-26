import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { HostBusy, MEASURE_PID, measureAlone } from '@appdyno/core';
import { MARKS, startMeasure, type Marks, type ReadLine, type ServerContext } from '@appdyno/ops';
import {
  EXIT,
  exitAs,
  isInconclusiveAs,
  isSampleCount,
  unmeasuredExit,
  type InconclusiveAs,
} from '@appdyno/perf';
import { COMMANDS, usage } from './usage.js';

/** What the command line's context takes of `measure`'s flags. */
type Opens = (values: {
  app?: string;
  device?: string;
  share?: boolean;
  wait?: string;
  measurements?: string;
}) => ServerContext;

/** The exit code a shell gives a process a signal ended: 130 for Ctrl-C, 137 for a kill. */
const signalled = (signal: NodeJS.Signals) => 128 + constants.signals[signal];

/** What a shell says of a command that could not start. */
const NOT_STARTED = 127;

/**
 * `command` as its own process, in this folder, with no shell: its output passes through as it comes and is kept, each
 * line with when it was read. Ctrl-C and a stop are passed to it, and it is waited for: it ends as it chooses.
 */
export function runWrapped(
  command: string[],
  env: NodeJS.ProcessEnv,
  write: { out: (b: Buffer) => void; err: (b: Buffer) => void; say: (line: string) => void },
): Promise<{ exit: number; output: ReadLine[] }> {
  const [file = '', ...args] = command;
  const output: ReadLine[] = [];
  const parts = { out: '', err: '' };
  const read = (which: 'out' | 'err') => (b: Buffer) => {
    write[which](b);
    const lines = (parts[which] + b.toString('utf8')).split(/\r?\n/);
    parts[which] = lines.pop() ?? '';
    const at = Date.now();
    for (const text of lines) output.push({ at, text });
  };
  return new Promise((done) => {
    const child = spawn(file, args, { stdio: ['inherit', 'pipe', 'pipe'], env });
    const pass = (signal: NodeJS.Signals) => () => child.kill(signal);
    const handlers = (['SIGINT', 'SIGTERM'] as const).map((s) => [s, pass(s)] as const);
    for (const [s, h] of handlers) process.on(s, h);
    child.stdout.on('data', read('out'));
    child.stderr.on('data', read('err'));
    let failed: string | undefined;
    child.on('error', (e) => (failed = e.message));
    child.on('close', (code, signal) => {
      for (const [s, h] of handlers) process.off(s, h);
      const at = Date.now();
      for (const text of [parts.out, parts.err]) if (text) output.push({ at, text });
      if (failed) write.say(`${file}: ${failed}`);
      done({
        exit: failed ? NOT_STARTED : (code ?? (signal ? signalled(signal) : 1)),
        output,
      });
    });
  });
}

/** Until Ctrl-C or a stop, for a person who runs their tests elsewhere. */
const untilStopped = () =>
  new Promise<{ exit?: number }>((done) => {
    const end = () => {
      process.off('SIGINT', end);
      process.off('SIGTERM', end);
      done({});
    };
    process.on('SIGINT', end);
    process.on('SIGTERM', end);
  });

/**
 * The exit code: the command's own, always, but where it passed and the gate did not, or the measure could not be
 * `written`: 1 then with no gate asked, as for any command that did not do what it was asked, and with one, what a
 * measure that measured nothing exits, never a pass. A wrapper that turned a failing run into a pass would be worse
 * than none.
 */
export const exitOf = (
  exit: number | undefined,
  gate: { outcome: keyof typeof EXIT } | undefined,
  inconclusive?: InconclusiveAs,
  written = true,
) =>
  exit !== undefined && exit !== 0
    ? exit
    : !written
      ? gate
        ? unmeasuredExit(inconclusive)
        : 1
      : gate
        ? exitAs(EXIT[gate.outcome], inconclusive)
        : 0;

const stamp = () => new Date().toISOString().replace(/\W/g, '');

/**
 * `appdyno measure`: watches an app with nothing of appdyno's on its device while another runner's command runs, or
 * until stopped, and writes what it saw. The host is the measure's alone meanwhile, as any measure's is.
 * @internal the bin's own, and the published types have none of what it takes
 */
export async function measureCommand(args: string[], context: Opens, err: (line: string) => void) {
  const cut = args.indexOf('--');
  const command = cut < 0 ? [] : args.slice(cut + 1);
  const { values } = parseArgs({
    args: cut < 0 ? args : args.slice(0, cut),
    options: COMMANDS.measure.flags,
  });
  const { app, scenario, gate, inconclusive, 'min-samples': least, marks = 'both' } = values;
  const until = values['until-stopped'] === true;
  if (
    !app ||
    command.length > 0 === until ||
    !(MARKS as readonly string[]).includes(marks) ||
    (inconclusive !== undefined && !isInconclusiveAs(inconclusive)) ||
    (least !== undefined && !isSampleCount(least)) ||
    (gate && !scenario)
  ) {
    err(usage('measure'));
    if (gate && !scenario) err('--gate judges what --scenario keeps: name one');
    return 2;
  }
  const as = inconclusive;
  const ctx = context({
    app,
    // it holds the device from no one: another runner has it meanwhile
    share: true,
    ...(values.device && { device: values.device }),
    ...(values.wait !== undefined && { wait: values.wait }),
    ...(values.measurements && { measurements: values.measurements }),
    ...(least !== undefined && { 'min-samples': least }),
  });
  try {
    const serial = await ctx.defaultSerial();
    const device = ctx.deviceFor(serial);
    const dir = resolve(values.dir ?? join('appdyno-measure', stamp()));
    const ended = await measureAlone(
      ctx.options.tool ?? 'appdyno',
      ctx.waitsMs,
      ctx.say,
      async () => {
        const running = await startMeasure(ctx, device, {
          app,
          dir,
          marks: marks as Marks,
          ...(scenario && { scenario }),
        });
        err(
          `measuring ${app} on ${serial} with nothing of appdyno's on it, holding it from no one${until ? ': Ctrl-C ends it' : ''}`,
        );
        const ran = until
          ? await untilStopped()
          : await runWrapped(
              command,
              {
                ...process.env,
                APPDYNO_DEVICE: serial,
                APPDYNO_APP: app,
                APPDYNO_MEASURE_DIR: dir,
                // an `appdyno test` it runs runs its files under this measure, not after it
                [MEASURE_PID]: String(process.pid),
              },
              {
                out: (b) => process.stdout.write(b),
                err: (b) => process.stderr.write(b),
                say: err,
              },
            );
        const done = await running
          .stop({ ...(!until && { command }), ...ran, ...(gate && { gate: true }) })
          .catch((e: unknown) => {
            err(
              `appdyno: the measure could not be written: ${e instanceof Error ? e.message : String(e)}`,
            );
            return undefined;
          });
        return { ...ran, done };
      },
    ).catch((e: unknown) => {
      if (!(e instanceof HostBusy)) throw e;
      // nothing ran: no pass, whatever a pipeline asked an undecided gate to be
      err(`INCONCLUSIVE: ${e.message.replace(/^inconclusive: /, '')}; the command was not run`);
      return undefined;
    });
    if (!ended) return unmeasuredExit(as);
    const { done } = ended;
    if (done) {
      console.log(done.line);
      if (done.gate) console.log(done.gate.line);
      for (const f of done.files) console.log(f);
    }
    // a measure that could not be written decided nothing a gate was asked for
    const judged = gate && !done ? { outcome: 'inconclusive' as const } : done?.gate;
    return exitOf(ended.exit, judged, as, done !== undefined);
  } finally {
    await ctx.end().catch(() => []);
    ctx.close();
  }
}
