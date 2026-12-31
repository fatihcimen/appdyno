import {
  a11yOfRun,
  must,
  nearest,
  throwIfCancelled,
  reportProgress,
  UNCHANGED,
  type Screen,
} from '@appdyno/core';
import {
  type FlowStep,
  type RunOptions,
  type Flow,
  type Executor,
  type StepOutcome,
  type StepResult,
  type RunResult,
  valuesFor,
  fillApp,
  runSteps,
  runsOn,
  stepsInOrder,
  type RunFailure,
} from '@appdyno/flows';
import { z } from 'zod';
import type { Answers } from '../answers.js';
import { asStepBegan } from '../app-death.js';
import { overApp } from '../between.js';
import type { ServerContext } from '../context.js';
import { pastPerson } from '../mirror/takeover.js';
import { checkApp } from '../policy.js';
import { LOOKS_ONLY, showSelector } from '../step-schemas.js';
import { selectorOf } from '../checks.js';
import type { ActionOut } from '../schemas.js';
import type { Clean } from '../answer-summary.js';
import type { Session } from '../session.js';
import type { Steps } from '../steps.js';
import { keyboardFirst } from '../keyboard.js';
import { refused, ToolError, type Op } from '../tool.js';
import { WHOLE_STEP } from '../tool-kinds.js';
import { NO_ALERT } from '../act.js';
import { dropRules, heldNow } from '../network-capture.js';
import { requestsFrom } from '../network-check.js';
import { failedSince } from '../network-watch.js';
import { mockLine, opCall, REPLAY_WAIT_MS, SHOTS_DIR, type StepPlace } from './op-call.js';
import { seenAsItFailed, stillUp, type Was } from './failed-at.js';
import { cleared, freshen, startedAgain } from './fresh.js';
import { overWholeWait } from './long-wait.js';
import { readerAsTheFlowSays } from './reader.js';
import {
  afterMock,
  beforeMock,
  firstNetwork,
  readsBodies,
  stepOp,
  type FirstNetwork,
} from './run-network.js';
import { checkedHere, checkHere } from './own-checks.js';
import { prepared, preparedCommand, type PreparePlace } from './prepare.js';
import { howGiven, runIt, toGiveAgain } from './run-again.js';
import { runAudits, type Audits } from './run-audits.js';
import { cleanupLine, loadRecording, readsOf } from './shared.js';
import { looksStill } from './still.js';

/** What a step took: the device's own count from action to settled where it has one, else the action on this Mac's clock. */
export const stepTime = (action: FlowStep['action'], r: StepResult) =>
  !WHOLE_STEP.has(action) && r.settledMs !== undefined
    ? { ms: r.settledMs, throughHost: false }
    : { ms: r.actMs ?? r.ms, throughHost: true };

export type ReplayOptions = Pick<RunOptions, 'from' | 'onStep' | 'progress'> & {
  params?: Record<string, string>;
  /** An env file's values: under `params`, over the context's environment, and hidden as a secret is once used. */
  fromFile?: Record<string, string>;
  /** Whoever asked for this replay had no way to give it a param, as one that looks for a regression's cause. */
  noParams?: boolean;
  /** Where a failure leaves its screenshot and tree. */
  evidence?: string;
  /** Where a `screenshot` step saves: ./appdyno-screenshots unless a test run keeps its own. */
  shots?: string;
  /** Which go at the file this is, from 1, as a test run's retries count them: a `prepare` command reads it. */
  attempt?: number;
  /** Where the values `prepare` steps print are put, by name, for the project's cleanup after a test run's go. */
  printed?: Record<string, string>;
  /**
   * A person at a terminal started this run: a `prepare` step's command, the project's own, runs with nothing asked,
   * as does a `fresh clear` the project or the file says.
   */
  prepares?: boolean;
  /** A test run reads the answers' shapes: the capture its `mock` and `network` steps start or find keeps bodies. */
  bodies?: boolean;
  /** What the run sets of the app's network before its first step: see `FirstNetwork`. */
  network?: FirstNetwork;
  /**
   * The app stopped before that network is set and started after it, where its start did not: each go of a fault sweep
   * starts the app as the probe's own start does, with none of what the go before it left. A flow's `fresh clear` stays.
   */
  startFresh?: boolean;
  /** At the failure that ends the steps, once its moment is read: the screen it left, where it could be read. */
  failedOn?: (failure: RunFailure, screen: Screen | undefined) => void;
};

/** The values a run took from an env file or the environment, the empty ones aside: what a param gave is the caller's. */
const filedValues = (values: Record<string, string>, o: ReplayOptions) =>
  Object.entries(values).flatMap(([name, v]) => (o.params?.[name] === undefined && v ? [v] : []));

const lineOf = (r: RunResult['steps'][number]) =>
  `${r.phase ? `${r.phase} ` : ''}${r.n}. ${r.step}: ${r.skipped ? `skipped, ${r.skipped}` : r.settledMs !== undefined ? `settled in ${r.settledMs} ms` : `${r.ms} ms`}${r.settled === false ? ' (the screen may still be changing)' : ''}${r.note ? `; ${r.note}` : ''}`;

/** A failure's first line: where it is, and of which part of the run. */
const failedAt = (file: string, f: RunFailure) =>
  `${f.file ?? file}:${f.line}: ${f.phase ? `${f.phase} ` : ''}step ${f.n} failed: ${f.step}`;

/**
 * A step's refusal under the whole screen the failure lists: without the same screen it said itself, as a first step does,
 * or its word that the screen did not change, which counts what is listed under it.
 */
function ownWords(f: RunFailure) {
  if (!f.screen) return f.message;
  const said = f.message.endsWith(`\n${f.screen}`)
    ? f.message.slice(0, -f.screen.length - 1)
    : f.message;
  return said
    .split('\n')
    .filter((l) => !l.startsWith(UNCHANGED))
    .join('\n');
}

const failureText = (file: string, f: RunFailure) =>
  [
    failedAt(file, f),
    ownWords(f),
    ...(f.screen ? [f.screen] : []),
    // a setup runs whole on every run: there is no going on from inside it
    ...(f.phase ? [] : [`to go on from here: ${runIt(file, f.given, f.n)}`]),
  ].join('\n');

/** Every step that ran to its end, in order: the setup's, the flow's own, the teardown's. */
const linesOf = (r: RunResult) => [
  ...[...(r.setup ?? []), ...r.steps, ...(r.teardown?.steps ?? [])].map(lineOf),
  ...(r.a11y?.length ? [a11yOfRun(r.a11y).verdict] : []),
];

/**
 * A teardown's failures, apart from how the flow's own steps ended: what it was to clean up is still there, so the
 * next run starts from it.
 */
const teardownText = (file: string, r: RunResult) =>
  r.teardown && !r.teardown.ok
    ? [
        'the teardown failed, so what runs next starts from what it left:',
        ...r.teardown.failed.map((f) => `${failedAt(file, f)}\n${f.message}`),
      ].join('\n')
    : undefined;

type Place = StepPlace & PreparePlace & Audits & { platform: string };

/** A run's place on this device: refused where no step of the flow is for its platform, as nothing would run. */
function placeOf(
  ctx: ServerContext,
  s: Session,
  flow: Flow,
  file: string,
  o: ReplayOptions,
  audits: Audits,
): Place {
  const { platform } = s.device;
  if (!flow.steps.some((st) => runsOn(st, platform)))
    throw new ToolError(
      `${file}: nothing to run on ${platform}: every step of it is for the other platform alone`,
      'INVALID_ARGUMENT',
    );
  return {
    file,
    shots: o.shots ?? SHOTS_DIR,
    // a run in another language saves no baseline
    update: ctx.options.updateBaselines === true && !audits.locale,
    mocked: [],
    made: [],
    scenario: [],
    platform,
    prepares: o.prepares === true,
    attempt: o.attempt ?? 1,
    printed: o.printed ?? {},
    secrets: flow.secrets,
    kept: new Set(Object.keys(o.params ?? {})),
    ...audits,
  };
}

/** A replay is refused while a recording runs, which would take it in, and from a step the flow does not have. */
function mayReplay(ctx: ServerContext, s: Session, flow: Flow, from: number) {
  if (loadRecording(ctx, s.device.serial)?.state.running)
    throw new ToolError(
      'stop the recording first: a replay would be recorded in it',
      'INVALID_ARGUMENT',
    );
  if (from < 1 || from > flow.steps.length)
    throw new ToolError(
      `from ${from}: this flow has steps 1 to ${flow.steps.length}`,
      'INVALID_ARGUMENT',
    );
}

/** What a step waits for before it acts: a still screen for a picture, the screen it is for, and its target, still. */
async function prepareStep(steps: Steps, s: Session, st: FlowStep) {
  // the visual tool waits for a still screen itself
  if (st.action === 'screenshot') await looksStill(s);
  if (st.args.screen) {
    const w = await steps.windowSize(s);
    if (st.args.screen !== `${w.w}x${w.h}`)
      throw new ToolError(
        `this step is for a ${String(st.args.screen)} screen and this one is ${w.w}x${w.h}: name its target in the flow`,
        'INVALID_ARGUMENT',
      );
  }
  if (!st.selector || LOOKS_ONLY.has(st.action) || st.action === 'scroll_to') return;
  await keyboardFirst(s, st.selector);
  // no error here: if it never comes, the op itself refuses, with the nearest candidates
  await steps.waitFor(s, { selector: st.selector, gone: false, timeoutMs: REPLAY_WAIT_MS }, false);
  await steps.holdsStill(s, st.selector);
}

/** A step's op that refused: no failure where an alert answered once is gone, a wait that ran out said as its time. */
async function refusedStep(s: Session, st: FlowStep, e: unknown, steps: Steps, clean: Clean) {
  if (!(e instanceof ToolError)) throw e;
  // a prompt comes once: a run after the one that answered it finds none, and that is no failure of the run; a
  // button not on it, or a screen not read, is
  if (st.action === 'alert' && e.code === 'NOT_FOUND' && e.message.startsWith(NO_ALERT))
    return undefined;
  // a wait that ran out fails as a check does, and a flow says it as the time it is
  if (st.action !== 'wait_for' || e.code !== 'CHECK_FAILED') throw e;
  const screen = await s.read();
  const what = showSelector(selectorOf(st.selector) ?? {});
  const near = nearest(screen.list, st.selector?.text ?? st.selector?.id).map((e) => steps.line(e));
  throw new ToolError(
    `${st.args.gone ? '' : overApp(s, screen, clean)}${what} ${st.args.gone ? 'still there' : 'not shown'} after ${String(st.args.timeoutMs ?? REPLAY_WAIT_MS)} ms${near.length > 0 ? `; nearest: ${near.join('; ')}` : ''}`,
    'TIMEOUT',
  );
}

/** Runs flows through the operations themselves, as an agent's calls would. */
export function flowRunner(
  ctx: ServerContext,
  ops: () => Record<string, Op>,
  answers: Answers,
  steps: Steps,
) {
  const { clean } = answers;
  const opInput = (name: string, args: Record<string, unknown>, where: string) => {
    const p = must(ops()[name], `the op ${name}`).input.safeParse(args);
    if (!p.success)
      throw new ToolError(`${where}: ${z.prettifyError(p.error)}`, 'INVALID_ARGUMENT');
    return p.data;
  };

  /**
   * Every step's arguments, before the first runs: a typo is not found at step 40. And no baseline is saved after a
   * step that acts on a target picked by its index: on this run that may be another element, and a baseline of the
   * screen it led to would pass ever after, where a comparison would have failed.
   */
  const validate = (flow: Flow, at: Place) => {
    let picked: FlowStep | undefined;
    for (const st of stepsInOrder(flow, 1, at.platform)) {
      if (st.action === 'unrecorded' || checkedHere(st)) continue;
      if (st.action === 'prepare') {
        preparedCommand(readsOf(ctx, at), st, at.file);
        continue;
      }
      const where = `${st.file ?? at.file}:${st.line}`;
      if (at.update && st.action === 'visual' && picked)
        throw new ToolError(
          `${where}: no baseline is saved after ${picked.file ?? at.file}:${picked.line}, whose target is picked by its index among several (!ambiguous): it may be another element on this run`,
          'INVALID_ARGUMENT',
          'name that target by a selector that finds it alone, and take !ambiguous off its line',
        );
      // a check of another element fails or passes, and leads to no other screen
      if (st.flags.includes('ambiguous') && !LOOKS_ONLY.has(st.action)) picked ??= st;
      const [name, args] = opCall(st, at);
      opInput(name, args, where);
    }
  };

  const { inLanguage, afterStep, goAndAgain } = runAudits(ops, opInput, clean);

  const act = async (s: Session, st: FlowStep, at: Place): Promise<StepOutcome> => {
    const t0 = Date.now();
    const own = at.locale && (await inLanguage(s, st, at, t0));
    if (own) return own;
    if (st.action === 'prepare') {
      const values = await prepared(ctx, s, st, at, clean);
      return { actMs: Date.now() - t0, values };
    }
    if (st.action === 'clear') return cleared(ctx, s, st, at.prepares);
    if (checkedHere(st)) {
      await checkHere(s, st, clean, steps.line);
      const failed = await failedSince(s, t0, '', clean, false);
      return { actMs: Date.now() - t0, ...(failed.length > 0 && { warnings: failed }) };
    }
    const [name, given] = opCall(st, at);
    // in another language, each start of the app is in it
    const args =
      at.locale && name === 'launch_app' ? { ...given, language: at.locale.value } : given;
    const op = stepOp(must(ops()[name], `the op ${name}`), st, at.file);
    if (st.action === 'mock') beforeMock(s, st, at);
    const answered = await overWholeWait(st, args, (given) =>
      op.handler(opInput(name, given, st.action)),
    ).catch((e: unknown) => refusedStep(s, st, e, steps, clean));
    const data = (answered?.data ?? {}) as Partial<ActionOut> & { added?: string[] };
    // what a file of answers made is this run's too
    if (st.action === 'mock') afterMock(st, at, mockLine(st, at), data.added);
    // a step that only looks has no answer to say it in: a request that failed under it is this step's all the same
    const warnings = [...(data.warnings ?? []), ...(await failedSince(s, t0, '', clean, false))];
    const whole = Date.now() - t0;
    const note = await afterStep(s, st, at, t0, answered);
    const settledMs = WHOLE_STEP.has(st.action)
      ? whole
      : LOOKS_ONLY.has(st.action)
        ? undefined
        : data.settleMs;
    return {
      actMs: whole,
      ...(settledMs !== undefined && { settledMs }),
      ...(data.settled !== undefined && { settled: data.settled }),
      ...(data.changed !== undefined && { changed: data.changed }),
      ...(warnings.length > 0 && { warnings }),
      ...(note && { note }),
    };
  };

  // the run's failure is read from what these throw, and a replay from code has no op around it
  const executor = (s: Session, was: Was, at: Place): Executor => ({
    prepare: async (st) => {
      await pastPerson(ctx, s.device.serial).catch(refused);
      Object.assign(was, {
        ...asStepBegan(s, s.fresh?.foreground),
        since: was.began,
        began: Date.now(),
        step: st,
      });
      return prepareStep(steps, s, st).catch(refused);
    },
    act: async (st) => {
      const outcome = await act(s, st, at).catch(refused);
      await stillUp(s, st, was, clean);
      return outcome;
    },
  });

  /**
   * A flow on the session's device, with each step's time from action to settled. A secret's value is
   * hidden from all this run shows or saves, as a screen may hold it. `onStep` is the hook a measure of
   * each step takes (the journey performance suite).
   */
  const go = async (
    s: Session,
    flow: Flow,
    file: string,
    o: ReplayOptions,
    audits: Audits,
  ): Promise<RunResult> => {
    const from = o.from ?? 1;
    mayReplay(ctx, s, flow, from);
    const at = placeOf(ctx, s, flow, file, o, audits);
    validate(flow, at);
    await readerAsTheFlowSays(s, flow, at.platform);
    const asked = stepsInOrder(flow, 1, at.platform).filter((st) => st.action === 'request');
    if (asked.length > 0) at.after = await requestsFrom(s);
    at.bodies = o.bodies === true || asked.some(readsBodies);
    let values: Record<string, string>;
    try {
      const env = { ...ctx.options.env, ...o.fromFile };
      values = valuesFor(flow, o.params ?? {}, env, from, at.platform);
    } catch (e) {
      throw new ToolError(`${file}: ${howGiven(e as Error, o.noParams)}`, 'INVALID_ARGUMENT');
    }
    // for good, not for this run: the screen it typed a value on is read after it
    ctx.hide(filedValues(values, o));
    if (flow.app) {
      s.select(checkApp(ctx.policy, fillApp(flow.app, values)));
      s.forgetProcess();
    }
    const undo = ctx.hide(flow.secrets.flatMap((n) => values[n] ?? []));
    const held = heldNow(s.device.serial);
    const was: Was & { ran: number } = {
      ran: Date.now(),
      app: undefined,
      up: false,
      pid: undefined,
      since: Date.now(),
      began: Date.now(),
    };
    let result: RunResult | undefined;
    try {
      const fresh = o.startFresh && flow.fresh !== 'clear' ? 'stop' : flow.fresh;
      await freshen(ctx, s, fresh, at.prepares);
      await s.device.usualLog?.();
      // what the run sets of the app's network before its first step goes at its end, as a mock step's rules do
      const judge = await firstNetwork(s, file, o.network, (st) => act(s, st, at));
      const recorded = [...at.made];
      if (o.startFresh) await startedAgain(s);
      result = await runSteps(flow, executor(s, was, at), {
        from,
        values,
        platform: at.platform,
        hide: clean,
        // read whether or not a caller asks for the screen: `failedOn?.(…)` would skip it where none does
        onFailure: async (f) => {
          const left = await seenAsItFailed(ctx, s, f, was, o.evidence, answers);
          o.failedOn?.(f, left);
        },
        ...(o.onStep && { onStep: o.onStep }),
        ...(o.progress && { progress: o.progress }),
        checkpoint: (n, total, st) => {
          // a step that fails before it begins, on a value missing, named nothing on the screen
          was.step = undefined;
          throwIfCancelled('run_flow');
          reportProgress(`step ${n} of ${total}: ${st.action}`);
        },
      });
      if (judge) result = await judge(result, recorded);
      if (at.audits.length) result.a11y = at.audits;
      return toGiveAgain(result, flow, { ...o.fromFile, ...o.params });
    } finally {
      undo();
      // the rules its mock steps added, on a pass and on a failure alike: one a person or an agent set stays
      const left = dropRules(s, at.mocked, held);
      if (left && result) result.cleanup = [cleanupLine('take out its mock rules', clean(left))];
    }
  };

  /**
   * A flow on the session's device, with each step's time from action to settled. A secret's value is
   * hidden from all this run shows or saves, as a screen may hold it. `onStep` is the hook a measure of
   * each step takes (the journey performance suite). Where its audit steps ask for a language, the flow runs again in it
   * after a pass.
   */
  const run = (s: Session, flow: Flow, file: string, o: ReplayOptions = {}): Promise<RunResult> =>
    goAndAgain(s, flow, file, o, go);

  return { run, linesOf, failureText, teardownText };
}

export type FlowRunner = ReturnType<typeof flowRunner>;
