import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { inCall, type Device, type ViewerOrder, type WindowControl } from '@appdyno/core';
import { stepLine } from '@appdyno/flows';
import {
  askInApp,
  ciLineOf,
  importFlows,
  opsFor,
  ownReach,
  readFlow,
  ToolError,
  writeNew,
  type Policy,
  type ServerContext,
} from '@appdyno/ops';
import { toastOf } from './controls.js';
import { failedSays, flowRows, type Says } from './flow-words.js';
import { WINDOW, windowContext } from './measures.js';
import { failedStepOf, ownWords, placeOf, STEP_GONE, TEST_GONE } from './run-failures.js';

/**
 * How a replay stands: under way, or how it ended and in how long; `why`: why its step failed, in a person's words;
 * `detail`: all the run said of its failure; `at`: the step it failed at, which the pane offers to go on from.
 */
export type Replay = {
  state: 'running' | 'passed' | 'failed' | 'stopped';
  ms?: number;
  why?: Says;
  detail?: string;
  at?: number;
};

/** What a run says as each step begins, and the first line of its failure. */
const BEGINS = /^step (\d+) of \d+/;
const FAILED = /\bstep (\d+) failed: /;

/** The run's word to an agent on how to go on, a command: a person has a button for it. */
const GO_ON = 'to go on from here: ';
const goesOn = (line: string) => line.startsWith(GO_ON);

/** A run's timings, as `run_flow run` answers them. */
type Timing = { n: number; ms: number; skipped?: string };

const MAESTRO = /\.ya?ml$/i;

/**
 * A Maestro test as a flow with a file of its own, which a Replay runs: made beside it, with the files it runs, by the
 * writer of `run_flow import`. One that stands there stays, as a person may have written in it since.
 */
function fromMaestro(policy: Policy, file: string) {
  const { flows, notes } = importFlows(policy, { file });
  const own = flows.find((f) => f.from === resolve(file) && !f.after)?.to;
  if (own === undefined) throw new Error(`${file}: not a Maestro flow`);
  const before = existsSync(own);
  for (const f of flows) if (!existsSync(f.to)) writeNew(f.to, f.text, false);
  const look = notes.length > 0 ? `: ${notes.length} to look at` : '';
  const name = basename(own);
  return {
    file: own,
    said: before ? `Opened ${name}, made before` : `Made ${name} from Maestro YAML${look}`,
  };
}

/** Why a recording or another flow waits: one thing at a time drives the device. */
export const REPLAY_RUNS = 'Wait for the replay to end, or stop it';

/**
 * A flow's file run again from the Flow pane, as `run_flow run` runs it for an agent: each step's outcome and time as it
 * goes, and the step that failed with why. A flow that begins by opening its app starts it anew first, as a person's
 * recording began with the app and not with the screen it was left on; one with a `fresh` line has its own say. One that
 * goes on `from` a later step goes on as the device stands.
 */
export function windowReplay(
  ctx: ServerContext,
  device: Device,
  names: () => ReadonlyMap<string, string>,
  tell: (m: ViewerOrder) => void,
) {
  // a person's own file, picked or saved by the window: read where it is, as their command line reads it
  const policy = ownReach(ctx.policy);
  const own = windowContext(ctx, device, policy);
  let stop: AbortController | undefined;

  /** A flow's file, read as the pane shows it: its lines and its steps in a person's words. */
  const read = (file: string) => {
    const flow = readFlow(file, policy);
    return { file, flow, lines: flow.steps.map(stepLine), rows: flowRows(flow, names()) };
  };

  /** What the pane shows of it, with how a replay of it stands where there is one. */
  const show = ({ file, lines, rows }: ReturnType<typeof read>, run?: Replay) =>
    tell({
      op: 'flow',
      on: false,
      starting: false,
      look: [],
      file,
      lines,
      steps: rows,
      ...(run && { run }),
    });

  const run = async (file: string, from = 1) => {
    const shown = read(file);
    const { flow, rows } = shown;
    const began = Date.now();
    let at = 0;
    let since = began;
    const step = (n: number) => rows[n - 1];
    const passed = (n: number) => {
      const row = step(n);
      if (row?.ran === 'running') Object.assign(row, { ran: 'passed', ms: Date.now() - since });
    };
    const progress = (line: string) => {
      const n = Number(BEGINS.exec(line)?.[1] ?? 0);
      const row = step(n);
      if (!row || n === at) return;
      passed(at);
      at = n;
      since = Date.now();
      row.ran = 'running';
      show(shown, { state: 'running' });
    };
    const ending = new AbortController();
    stop = ending;
    show(shown, { state: 'running' });
    try {
      if (from === 1 && !flow.fresh && flow.app && flow.steps[0]?.action === 'launch')
        await device.terminate(flow.app).catch(() => undefined);
      const op = opsFor(own).run_flow;
      if (!op) throw new Error('No replay here');
      const { data } = await inCall(
        { client: WINDOW, signal: ending.signal, progress, ask: askInApp(ctx) },
        () => op.handler(op.input.parse({ action: 'run', file, ...(from > 1 && { from }) })),
      );
      for (const t of (data as { timings?: Timing[] }).timings ?? []) {
        const row = step(t.n);
        if (row) Object.assign(row, { ran: t.skipped ? 'skipped' : 'passed', ms: t.ms });
      }
      show(shown, { state: 'passed', ms: Date.now() - began });
    } catch (e) {
      const lines = (e instanceof Error ? e.message : String(e)).split('\n');
      const failedAt = Number(FAILED.exec(lines[0] ?? '')?.[1] ?? 0);
      const n = failedAt || at;
      for (let i = 1; i < n; i++) passed(i);
      const row = step(n);
      if (row) Object.assign(row, { ran: 'failed', ms: Date.now() - since });
      // a failed step's first line of its own, after where it is in the file; else what refused the run
      const said = (FAILED.test(lines[0] ?? '') ? lines[1] : lines[0]) ?? '';
      const code = e instanceof ToolError ? e.code : undefined;
      const why = said && failedSays(flow.steps[n - 1], code, said);
      show(shown, {
        state: ending.signal.aborted ? 'stopped' : 'failed',
        ms: Date.now() - began,
        ...(!ending.signal.aborted && why && { why }),
        // the run's whole words, as an agent reads them: where in the file, what the screen showed
        ...(!ending.signal.aborted && {
          detail: lines.filter((l) => !goesOn(l)).join('\n'),
          ...(failedAt > 0 && lines.some(goesOn) && { at: failedAt }),
        }),
      });
    } finally {
      if (stop === ending) stop = undefined;
    }
  };

  /**
   * A test's file at the step a run of it failed at, as a replay that failed there leaves it; the file as it is now where
   * it lost that step, and what became of it.
   */
  const failed = (folder: string, id: string, at: number, say: (text: string) => void) => {
    const { file, failure, ran } = failedStepOf(folder, id, at);
    if (!existsSync(file)) {
      say(TEST_GONE);
      return;
    }
    const shown = read(file);
    const { flow, rows } = shown;
    const n = placeOf(flow, failure.n, failure.step);
    if (n === undefined) {
      show(shown);
      say(STEP_GONE);
      return;
    }
    for (const t of ran) {
      const row = rows[(placeOf(flow, t.n, t.step) ?? 0) - 1];
      if (row) Object.assign(row, { ran: 'passed', ms: t.ms });
    }
    Object.assign(rows[n - 1] ?? {}, { ran: 'failed' });
    const said = failure.detail.split('\n');
    const why = failedSays(flow.steps[n - 1], failure.code, ownWords(failure.message));
    show(shown, {
      state: 'failed',
      why,
      detail: said.filter((l) => !goesOn(l)).join('\n'),
      ...(said.some(goesOn) && { at: n }),
    });
  };

  /** A flow's file as Maestro YAML, by `run_flow export`'s own writer, to the file chosen in a panel that asked before it replaced one. */
  const exported = async (file: string, to: string) => {
    const op = opsFor(own).run_flow;
    if (!op) throw new Error('No export here');
    await op.handler(op.input.parse({ action: 'export', file, to, overwrite: true }));
    tell(toastOf(`Exported as ${basename(to)}`, to));
  };

  return {
    /**
     * The pane's Replay and its Stop, a flow opened by File › Open…, a failed test's step, and a recording asked for while a replay runs;
     * false: another's. `recording`: one runs, and no replay or open may meanwhile.
     */
    control(m: WindowControl, recording: boolean, say: (text: string) => void) {
      if (m.op !== 'control') return false;
      if (m.name === 'recordFlow' && stop) say(REPLAY_RUNS);
      else if (m.name === 'recordFlow') return false;
      else if (m.name === 'replayFlow') {
        if (recording) say('Stop the recording first');
        else if (!stop)
          void run(m.file, m.from).catch((e: unknown) =>
            say(e instanceof Error ? e.message : String(e)),
          );
      } else if (m.name === 'openFlow') {
        // File › Open…: its steps stand as a recording saved there stands, Replay ready, and nothing runs
        if (recording) say('Stop the recording first');
        else if (stop) say(REPLAY_RUNS);
        else
          try {
            const made = MAESTRO.test(m.file) ? fromMaestro(policy, m.file) : undefined;
            const file = made?.file ?? m.file;
            show(read(file));
            if (made) tell(toastOf(made.said, file));
          } catch (e) {
            say(e instanceof Error ? e.message : String(e));
          }
      } else if (m.name === 'failedStep') {
        const waits = recording ? 'Stop the recording first' : stop && REPLAY_RUNS;
        try {
          if (waits) say(waits);
          else failed(m.folder, m.run, m.case, say);
        } catch (e) {
          say(e instanceof Error ? e.message : String(e));
        }
      } else if (m.name === 'exportFlow')
        void exported(m.file, m.to).catch((e: unknown) =>
          say(e instanceof Error ? e.message : String(e)),
        );
      else if (m.name === 'copyFlowCI') {
        tell({ op: 'copyText', text: ciLineOf(m.file) });
        tell(toastOf('Copied'));
      } else if (m.name === 'replayStop') stop?.abort();
      else return false;
      return true;
    },
    stop: () => stop?.abort(),
    running: () => stop !== undefined,
  };
}
