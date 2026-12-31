import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { callsTools, must, nextStep, waitsWhole, type Screen } from '@appdyno/core';
import {
  askedNames,
  toMaestro,
  FlowError,
  namesOf,
  verdictText,
  type Recording,
} from '@appdyno/flows';
import type { ErrorCode } from '@appdyno/protocol';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { redact } from '../policy.js';
import { FlowOut } from './schemas.js';
import { Remeasure } from '../perf/schemas.js';
import { Scenario } from '../perf/shared.js';
import { beyond, ToolError, reply, defineOp, DESTRUCTIVE, type Op } from '../tool.js';
import { journeyText, measureJourney } from './journey.js';
import { runIt, testIt } from './run-again.js';
import type { FlowRunner } from './runner.js';
import {
  FLOW_FILE,
  envValues,
  flagged,
  keepRecording,
  loadRecording,
  notesOf,
  readFlow,
  refuseHeldSecret,
  saveRecording,
  startRecording,
  stepsOf,
} from './shared.js';
import { inside, writeInside } from '../writes.js';
import { imported } from './import.js';
import { MOST_HELD } from '../holdings.js';
import { deviceLines, heldDevices, replayHeld, runHeld } from './test-held.js';
import { flowFiles, flowsTagged } from './test-plan.js';
import { runTests } from './test-run.js';

/** `NAME=value` words as a record. */
export function paramsOf(words: string[] = []): Record<string, string> {
  return Object.fromEntries(
    words.map((w) => {
      const at = w.indexOf('=');
      if (at < 1)
        throw new ToolError(
          `a parameter is NAME=value: ${must(w.split('=')[0], 'its name')}`,
          'INVALID_ARGUMENT',
        );
      return [w.slice(0, at), w.slice(at + 1)];
    }),
  );
}

/**
 * `params` on record, stop or save: each value named in the recording, as a param. At stop and save a name no step holds
 * is refused, as it would name nothing; what it says is where each is.
 */
function nameParams(r: Recording, params: string[] | undefined, held: boolean): string[] {
  const named = Object.entries(paramsOf(params));
  try {
    for (const [name, value] of named) r.nameParam(name, value);
  } catch (e) {
    if (e instanceof FlowError) throw new ToolError(e.message, 'INVALID_ARGUMENT');
    throw e;
  }
  if (!held) return [];
  return named.map(([name]) => {
    const at = r.state.steps.flatMap((st, i) => (namesOf(st).includes(name) ? [i + 1] : []));
    if (at.length === 0)
      throw new ToolError(
        `no recorded step holds the value of ${name}: it would name nothing`,
        'INVALID_ARGUMENT',
        'give the value as it was typed or read, NAME=value',
      );
    return `param ${name}: step${at.length > 1 ? 's' : ''} ${at.join(', ')}`;
  });
}

/** What begins a recording. */
const toRecord = () => nextStep('run_flow', { action: 'record' });

/** A recording written to its file, and the answer that shows it, as a client with no file tools reads it only here. */
function saved(
  held: Recording,
  path: string,
  overwrite: boolean | undefined,
  named: string[],
  stopped: boolean,
  end: Screen | undefined,
) {
  let notes: string[];
  try {
    notes = saveRecording(held, path, overwrite, end);
  } catch (e) {
    const n = held.state.steps.length;
    if (stopped && e instanceof ToolError)
      e.message += `; the recording stopped, and its ${stepsOf(n)} ${n === 1 ? 'is kept' : 'are kept'}: ${nextStep('run_flow', { action: 'save', file: '<file>' })} writes ${n === 1 ? 'it' : 'them'}`;
    throw e;
  }
  keepRecording(held);
  const t = `${stopped ? 'stopped, and saved' : 'saved'} ${stepsOf(held.state.steps.length)} to ${path}`;
  const next = `to run it: ${runIt(path, askedNames(held.flow()))}`;
  const lines = [t, '', held.text(), ...named, ...notes.map((n) => `look at ${n}`), next];
  return reply(lines.join('\n'), {
    done: t,
    steps: held.state.steps.length,
    flagged: notes,
  });
}

/**
 * `test`: a file or a folder of flows on the selected device, as `appdyno test` runs them, with the report in a folder
 * this server may write in; with `serials`, on each of those held devices at the same time, a line a device after the
 * verdict. A run that fails is an answer, not a refusal: its verdict and each failure are what was asked.
 */
async function tested(
  ctx: ServerContext,
  runner: FlowRunner,
  o: {
    file?: string;
    to?: string;
    params?: string[];
    envFile?: string;
    retries?: number;
    tags?: string[];
  },
  serials?: string[],
) {
  if (!o.file)
    throw new ToolError('test needs file: a .flow file, or a folder of them', 'INVALID_ARGUMENT');
  const artifacts = inside(ctx.policy, o.to ?? 'appdyno-artifacts');
  const run = {
    files: flowsTagged(ctx.policy, flowFiles(ctx.policy, [o.file]), o.tags),
    devices: [],
    artifacts,
    params: paramsOf(o.params),
    ...(o.envFile && { fromFile: envValues(ctx.policy, o.envFile), envFile: o.envFile }),
    ...(o.retries && { retries: o.retries }),
    command: ['run_flow', 'test', o.file],
  };
  const { record } = await (serials
    ? runHeld(ctx, runner, run, serials)
    : runTests(ctx, runner, run));
  const notRun = record.cases.filter((c) => c.outcome === 'not_run').map((c) => c.label);
  // the file kept is a person's to read, by the commands in it
  const said = callsTools()
    ? verdictText(
        record,
        (under) => join(artifacts, under),
        (c) => testIt(c, !!serials),
      )
    : readFileSync(join(artifacts, 'verdict.txt'), 'utf8');
  const [verdict = '', ...rest] = said.trimEnd().split('\n');
  const each = serials ? deviceLines(ctx, record, serials) : [];
  const page = join(artifacts, 'index.html');
  return reply([verdict, ...each, ...rest, `report: ${page}`].join('\n'), {
    done: record.verdict,
    verdict: record.verdict,
    record: join(artifacts, 'run.json'),
    page,
    failed: record.cases.filter((c) => c.outcome === 'failed').map((c) => c.label),
    ...(notRun.length > 0 && { notRun }),
  });
}

/** A flow's run or test lasts as long as its steps, past any client's minute: what it waits for, it waits for whole. */
const wholeRuns = <T extends Op>(op: T): T => ({
  ...op,
  handler: (a) =>
    a.action === 'run' || a.action === 'test' ? waitsWhole(() => op.handler(a)) : op.handler(a),
});

/** What run_flow's inputs are, each with the actions that take it. */
const FLOW_WORDS = {
  action: 'save: write one stopped with no file; export, import: Maestro YAML',
  file: 'the .flow; test: or a folder; import: a .yaml or folder',
  to: 'test: report folder, default appdyno-artifacts; export: a .yaml; import: a folder, none only shows',
  from: 'run: the step to begin at, from 1',
  params: 'NAME=value: recorded, the value becomes ${NAME}; run, test fill it',
  envFile: 'run, test: params as NAME=value lines',
  overwrite: 'replace an existing file',
  iterations: 'run: 1 to 50 times, for compare_performance',
  remeasure: 'with iterations: up to 3 more while undecided',
  retries: 'test: reruns of a failed flow, 0 to 5',
  tags: 'test: only flows with any of these',
  devices: 'run, test: on several at once, by serial or held name',
};

export function flowOps(ctx: ServerContext, runner: FlowRunner) {
  const done = (t: string, data: Record<string, unknown> = {}) => reply(t, { done: t, ...data });
  return [
    defineOp({
      name: 'run_flow',
      title: 'Record and replay a flow',
      description:
        'Record your calls as a repeatable test, a .flow file, and replay it with no model. record, do the steps, stop with file. run replays one, to the first step that fails; test runs a file or folder to one verdict and report. A few actions now: run_steps; with no server: capture_network mock from a .har first. Returns steps, times or verdict, and why it failed.',
      words: FLOW_WORDS,
      input: z
        .object({
          action: z.enum(['record', 'stop', 'save', 'run', 'test', 'export', 'import']),
          file: z.string().max(1_000).optional(),
          to: z.string().max(1_000).optional(),
          from: z.number().refine(Number.isInteger, 'a step number').optional(),
          params: z.array(z.string().max(2_000)).optional(),
          envFile: z.string().max(1_000).optional(),
          overwrite: z.boolean().optional(),
          iterations: z.number().int().min(1).max(50).optional(),
          remeasure: Remeasure,
          retries: z.number().int().min(0).max(5).optional(),
          tags: z.array(z.string().max(100)).optional(),
          scenario: Scenario,
          devices: z
            .array(z.string().max(64))
            .min(2, 'two or more, each by its serial or the name use_device gave it')
            .max(MOST_HELD)
            .optional(),
        })
        .strict(),
      output: FlowOut,
      // as far as the steps of a flow reach
      annotations: beyond(DESTRUCTIVE),
      run: async (input) => {
        const {
          action,
          file,
          to,
          from,
          params,
          envFile,
          overwrite,
          iterations,
          scenario,
          remeasure,
        } = input;
        const need = () => {
          if (!file)
            throw new ToolError(`${action} needs file: a path ending in .flow`, 'INVALID_ARGUMENT');
          if (!FLOW_FILE.test(file))
            throw new ToolError(`a flow's file ends in .flow: ${file}`, 'INVALID_ARGUMENT');
          return file;
        };
        if (input.devices && action !== 'test' && action !== 'run')
          throw new ToolError(
            `devices runs a flow on several devices at once: test and run take it, ${action} does not`,
            'INVALID_ARGUMENT',
          );
        if (params && (action === 'export' || action === 'import'))
          throw new ToolError(
            `${action} takes no params: a flow holds its names, and a run takes their values`,
            'INVALID_ARGUMENT',
          );
        if (action === 'import') return imported(ctx.policy, input);
        if (action === 'export') {
          if (to !== undefined && !/\.ya?ml$/.test(to))
            throw new ToolError(`to is a .yaml file: ${to}`, 'INVALID_ARGUMENT');
          try {
            const flow = readFlow(need(), ctx.policy);
            // before a line of YAML is made: neither an answer nor the file `to` may hold one
            refuseHeldSecret(flow, need(), ctx.policy.secrets);
            const yaml = toMaestro(flow);
            if (to === undefined) return reply(yaml, { done: 'exported' });
            const written = writeInside(ctx.policy, to, yaml, overwrite);
            return reply(`${yaml}\nwritten to ${written}`, { done: 'exported', file: written });
          } catch (e) {
            if (e instanceof FlowError)
              throw new ToolError(redact(ctx.policy, e.message), 'INVALID_ARGUMENT');
            throw e;
          }
        }
        const measured = [iterations, scenario, remeasure].some((x) => x !== undefined);
        const serials = input.devices && (await heldDevices(ctx, input.devices, measured));
        if (action === 'test') return tested(ctx, runner, input, serials);
        // a run's alone: record, stop and save read params their own way, and no env file
        const replayOf = () => ({
          params: paramsOf(params),
          ...(envFile && { fromFile: envValues(ctx.policy, envFile) }),
          ...(from !== undefined && { from }),
        });
        if (action === 'run' && serials)
          return replayHeld(ctx, runner, need(), replayOf(), serials);
        const s = await ctx.session();
        const serial = s.device.serial;
        const held = loadRecording(ctx, serial);
        // the screen a recording ends on, as a stop or a save finds it
        const end = () => s.current().catch(() => undefined);
        switch (action) {
          case 'record': {
            if (held?.state.running)
              throw new ToolError(
                `a recording is running on ${serial}: stop it first`,
                'INVALID_ARGUMENT',
              );
            // selected from here on: the file has one app for its steps that name none, whichever is launched in it
            const pkg = s.meantApp;
            if (pkg) s.select(pkg);
            startRecording(ctx, serial, pkg, s.owner, (r) => nameParams(r, params, false));
            return done(`recording on ${serial}${pkg ? ` (${pkg})` : ''}`);
          }
          case 'stop': {
            if (!held)
              throw new ToolError(`no recording to stop: ${toRecord()} begins one`, 'NOT_FOUND');
            // a file refused before anything stops leaves the recording running, as it was
            const path = file === undefined ? undefined : inside(ctx.policy, need());
            const named = nameParams(held, params, true);
            held.state.running = false;
            keepRecording(held);
            const n = held.state.steps.length;
            if (path && n > 0) return saved(held, path, overwrite, named, true, await end());
            const notes = n > 0 ? notesOf(held, await end()) : flagged(held.flow());
            const t =
              n > 0
                ? `stopped: ${stepsOf(n)}, kept until the next record; ${nextStep('run_flow', { action: 'save', file: '<file>' })} writes them`
                : 'stopped: nothing was recorded';
            return reply(
              [
                t,
                ...(n > 0 ? [held.text()] : []),
                ...named,
                ...notes.map((x) => `look at ${x}`),
              ].join('\n'),
              { done: t, steps: n, flagged: notes },
            );
          }
          case 'save': {
            if (!held)
              throw new ToolError(`no recording to save: ${toRecord()} begins one`, 'NOT_FOUND');
            if (held.state.steps.length === 0)
              throw new ToolError('nothing was recorded yet', 'NOT_FOUND');
            const path = inside(ctx.policy, need());
            return saved(held, path, overwrite, nameParams(held, params, true), false, await end());
          }
          case 'run': {
            const path = need();
            const replay = replayOf();
            const { result, journey } = iterations
              ? await measureJourney(ctx, runner, s, readFlow(path, ctx.policy), path, {
                  ...replay,
                  iterations,
                  ...(scenario && { scenario }),
                  ...(remeasure !== undefined && { remeasure }),
                })
              : {
                  result: await runner.run(s, readFlow(path, ctx.policy), path, replay),
                  journey: undefined,
                };
            // what a teardown or the run could not clean up is said beside the failure, and is the refusal after a pass
            const left = [runner.teardownText(path, result), ...(result.cleanup ?? [])]
              .filter(Boolean)
              .join('\n');
            if (result.failure)
              throw new ToolError(
                [
                  runner.failureText(path, result.failure),
                  ...(left ? [left] : []),
                  ...(journey ? [`what passed before it is kept: ${journeyText(journey)}`] : []),
                ].join('\n'),
                (result.failure.code ?? 'NOT_FOUND') as ErrorCode,
                result.failure.hint,
              );
            if (left)
              throw new ToolError(
                `passed: ${stepsOf(result.steps.length)}\n${left}`,
                'CHECK_FAILED',
                'the next run starts from what was left: put that right first',
              );
            const t = runner.linesOf(result).join('\n');
            return reply(
              journey ? journeyText(journey) : `${t}\npassed: ${stepsOf(result.steps.length)}`,
              {
                done: 'passed',
                steps: result.steps.length,
                timings: result.steps,
                ...(journey && { journey }),
              },
            );
          }
        }
      },
    }),
  ].map(wholeRuns);
}
