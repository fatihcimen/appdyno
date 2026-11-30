import {
  a11yOfRun,
  anchorsOf,
  inBy,
  LOCALE_LANGUAGE,
  must,
  nearest,
  runAuditOf,
  runFindingOf,
  sameScreen,
  selectIn,
  sizeUnitOf,
  throwIfCancelled,
  reportProgress,
  UNCHANGED,
  variantFindings,
  type RunAudit,
  type Swept,
} from '@appdyno/core';
import type { AuditType, Standard, SweepVariant } from '@appdyno/protocol';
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
import { basename } from 'node:path';
import { z } from 'zod';
import type { Answers } from '../answers.js';
import { asStepBegan, diedHint, diedLine, diedUnder } from '../app-death.js';
import { overApp } from '../between.js';
import type { ServerContext } from '../context.js';
import { checkApp } from '../policy.js';
import { LOOKS_ONLY, showSelector } from '../step-schemas.js';
import { selectorOf } from '../checks.js';
import type { ActionOut } from '../schemas.js';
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
import { freshen } from './fresh.js';
import { readerAsTheFlowSays } from './reader.js';
import { auditWithin, checkedHere, checkHere } from './own-checks.js';
import { keptAsIs } from '../a11y-sweep.js';
import { evaluatedOf, lastAudit, OBSERVED_MAX } from '../audit-scan.js';
import { auditOfScreen } from '../audit-screens.js';
import { prepared, preparedCommand, type PreparePlace } from './prepare.js';
import { cleanupLine, loadRecording, readsOf } from './shared.js';
import { looksStill } from './still.js';
import { keepEvidence } from './test-evidence.js';

/** What a step took: the device's own count from action to settled where it has one, else the action on this Mac's clock. */
export const stepTime = (action: FlowStep['action'], r: StepResult) =>
  !WHOLE_STEP.has(action) && r.settledMs !== undefined
    ? { ms: r.settledMs, throughHost: false }
    : { ms: r.actMs ?? r.ms, throughHost: true };

export type ReplayOptions = Pick<RunOptions, 'from' | 'onStep' | 'progress'> & {
  params?: Record<string, string>;
  /** An env file's values: under `params`, over the context's environment, and hidden as a secret is once used. */
  fromFile?: Record<string, string>;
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
    ...(f.phase ? [] : [`to go on from here: appdyno run-flow run ${file} --from ${f.n}`]),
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

/** What a `prepare` step needs of its run beside a step's place. */
/**
 * What a run keeps of its audits: each as answered, and the screen it was of, in order; the screens an `audit each`
 * line audited, by layout; that line once read. `locale`: the language a run starts its flow in again, whose audits are
 * the run's own, to compare with the run's in the app's own language.
 */
type Audits = {
  audits: RunAudit[];
  swept: Swept[];
  seen: Set<string>;
  each?: FlowStep;
  locale?: SweepVariant;
};

type Place = StepPlace & PreparePlace & Audits & { platform: string };
type Ended = NonNullable<RunAudit['sweep']>['ran'][number]['outcome'];
type Back = { restored: string[]; notRestored: string[] };

/** An audit of a run in another language: no baseline file was matched with its findings, which fail no step. */
const unmatched = ({ baseline: _, ...a }: RunAudit): RunAudit => a;

/** A step's op: a rule a flow's `mock` sets is said to be its file's, beside a person's and a client's own. */
const stepOp = (op: Op, st: FlowStep, at: Place): Op =>
  st.action === 'mock'
    ? { ...op, handler: (args) => inBy(`flow ${basename(at.file)}`, () => op.handler(args)) }
    : op;

/**
 * The app as the step began, and when the step before it began: a step that fails as the app is gone failed for its
 * death. `step`: the step under way, its values in, once it began.
 */
type Was = ReturnType<typeof asStepBegan> & { since: number; began: number; step?: FlowStep };

/** The failure's own moment, read before a teardown changes the screen it left: its screen, the app's death, the evidence. */
async function seenAsItFailed(
  ctx: ServerContext,
  s: Session,
  f: RunFailure,
  was: Was & { ran: number },
  evidence: string | undefined,
  { header, clean, show }: Answers,
) {
  f.message = clean(f.message);
  const screen = await s.read().catch(() => undefined);
  if (screen) {
    show(s, screen);
    f.screen = header(screen);
  }
  const appDied =
    f.code === 'APP_NOT_RUNNING'
      ? undefined
      : await diedUnder(s, was.app, screen?.foreground, was.pid, was.since, clean, was.up);
  if (appDied)
    Object.assign(f, {
      message: `${f.message}\n${diedLine(appDied)}, by step ${f.n}`,
      code: 'APP_NOT_RUNNING',
      hint: diedHint(appDied),
    });
  // what the step named, where the screen still shows it: alone, or by its index among several; none of a count of many
  const sel = was.step?.selector;
  const hits = screen && sel ? selectIn(screen.list, sel) : [];
  const named =
    sel?.index === undefined ? (hits.length === 1 ? hits[0] : undefined) : hits[sel.index];
  if (evidence)
    f.saved = await keepEvidence(ctx, s, evidence, {
      screen,
      since: was.ran,
      clean,
      outline: named?.rect,
    });
}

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
    platform,
    prepares: o.prepares === true,
    attempt: o.attempt ?? 1,
    printed: o.printed ?? {},
    secrets: flow.secrets,
    kept: new Set(Object.keys(o.params ?? {})),
    ...audits,
  };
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

  /** An audit the tool answered, kept with the screen it was of: `after`, the step whose new screen `audit each` took. */
  const keep = (s: Session, st: FlowStep, at: Place, t0: number, after?: number) => {
    const last = lastAudit.get(s);
    if (!last) return;
    // the screen audited, not one a sweep's settings left a read of
    const { screen } = last;
    at.seen.add(screen);
    at.swept.push(last.swept);
    at.audits.push(
      runAuditOf(last.scan, {
        line: st.line,
        ...(st.file && { file: st.file }),
        ...(after !== undefined && { after }),
        screen,
        ms: Date.now() - t0,
      }),
    );
  };

  /** In another language, an audit is the run's own, of the screen alone: compared after, and failing no step. */
  const ownAudit = async (s: Session, st: FlowStep, at: Place, t0: number, after?: number) => {
    const types = (st.args.types as string | undefined)?.split(',') as AuditType[] | undefined;
    const { r, screen } = await auditOfScreen(s, () =>
      s.device.audit({ ...(types && { types }), maxIssues: OBSERVED_MAX }),
    );
    const judged = evaluatedOf(s, r, screen, {
      standard: st.args.standard as Standard | undefined,
      types,
      clean,
    });
    at.seen.add(screen.hash);
    at.swept.push(judged);
    at.audits.push(
      runAuditOf(judged.scan, {
        line: st.line,
        ...(st.file && { file: st.file }),
        ...(after !== undefined && { after }),
        screen: screen.hash,
        ms: Date.now() - t0,
      }),
    );
  };

  /** Under an `audit each` line, the screen a step led to, audited once by its layout as if that line stood here. */
  const auditEach = async (s: Session, st: FlowStep, at: Place) => {
    const each = must(at.each, 'an audit each line');
    const now = await s.current();
    if (at.seen.has(now.hash)) return;
    at.seen.add(now.hash);
    const t0 = Date.now();
    if (at.locale) {
      await ownAudit(s, each, at, t0, st.line);
      return undefined;
    }
    const [name, args] = opCall(each, at);
    const answered = await must(ops()[name], `the op ${name}`).handler(
      opInput(name, args, `audit each, line ${String(each.line)}`),
    );
    keep(s, each, at, t0, st.line);
    try {
      const said = auditWithin(each, answered);
      return said && `audit each (line ${String(each.line)}): ${said}`;
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      throw new ToolError(
        `audit each (line ${String(each.line)}) on the screen this step led to: ${e.message}`,
        e.code,
        e.hint,
      );
    }
  };

  const act = async (s: Session, st: FlowStep, at: Place): Promise<StepOutcome> => {
    const t0 = Date.now();
    if (at.locale && st.action === 'audit') {
      await ownAudit(s, st, at, t0);
      if (st.args.each) at.each = st;
      return { actMs: Date.now() - t0 };
    }
    // a picture in another language is no baseline's, and the run's own pictures stay as it took them
    if (at.locale && (st.action === 'visual' || st.action === 'screenshot')) return { actMs: 0 };
    if (st.action === 'prepare') {
      const values = await prepared(ctx, s, st, at, clean);
      return { actMs: Date.now() - t0, values };
    }
    if (checkedHere(st)) {
      await checkHere(s, st, clean, steps.line);
      return { actMs: Date.now() - t0 };
    }
    const [name, given] = opCall(st, at);
    // in another language, each start of the app is in it
    const args =
      at.locale && name === 'launch_app' ? { ...given, language: at.locale.value } : given;
    const op = stepOp(must(ops()[name], `the op ${name}`), st, at);
    const answered = await op.handler(opInput(name, args, st.action)).catch(async (e: unknown) => {
      if (!(e instanceof ToolError)) throw e;
      // a prompt comes once: a run after the one that answered it finds none, and that is no failure of the run; a
      // button not on it, or a screen not read, is
      if (st.action === 'alert' && e.code === 'NOT_FOUND' && e.message.startsWith(NO_ALERT))
        return undefined;
      // a wait that ran out fails as a check does, and a flow says it as the time it is
      if (st.action !== 'wait_for' || e.code !== 'CHECK_FAILED') throw e;
      const screen = await s.read();
      const what = showSelector(selectorOf(st.selector) ?? {});
      const near = nearest(screen.list, st.selector?.text ?? st.selector?.id).map((e) =>
        steps.line(e),
      );
      throw new ToolError(
        `${st.args.gone ? '' : overApp(s, screen, clean)}${what} ${st.args.gone ? 'still there' : 'not shown'} after ${String(st.args.timeoutMs ?? REPLAY_WAIT_MS)} ms${near.length > 0 ? `; nearest: ${near.join('; ')}` : ''}`,
        'TIMEOUT',
      );
    });
    const data = (answered?.data ?? {}) as Partial<ActionOut> & { added?: string[] };
    // what a file of answers made is this run's too
    if (st.action === 'mock')
      at.mocked.push(...(st.args.request === undefined ? (data.added ?? []) : [mockLine(st, at)]));
    // a step that only looks has no answer to say it in: a request that failed under it is this step's all the same
    const warnings = [...(data.warnings ?? []), ...(await failedSince(s, t0, '', clean))];
    const whole = Date.now() - t0;
    let note: string | undefined;
    if (st.action === 'audit' && answered) {
      keep(s, st, at, t0);
      if (st.args.each) at.each = st;
      note = auditWithin(st, answered);
    } else if (at.each) note = await auditEach(s, st, at);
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
    prepare: (st) => {
      Object.assign(was, {
        ...asStepBegan(s, s.fresh?.foreground),
        since: was.began,
        began: Date.now(),
        step: st,
      });
      return prepareStep(steps, s, st).catch(refused);
    },
    act: (st) => act(s, st, at).catch(refused),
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
    if (loadRecording(ctx, s.device.serial)?.state.running)
      throw new ToolError(
        'stop the recording first: a replay would be recorded in it',
        'INVALID_ARGUMENT',
      );
    const from = o.from ?? 1;
    if (from < 1 || from > flow.steps.length)
      throw new ToolError(
        `from ${from}: this flow has steps 1 to ${flow.steps.length}`,
        'INVALID_ARGUMENT',
      );
    const at = placeOf(ctx, s, flow, file, o, audits);
    validate(flow, at);
    await readerAsTheFlowSays(s, flow, at.platform);
    const asked = stepsInOrder(flow, 1, at.platform).filter((st) => st.action === 'request');
    if (asked.length > 0) at.after = await requestsFrom(s);
    at.bodies = asked.some((st) => st.args.has !== undefined);
    let values: Record<string, string>;
    try {
      const env = { ...ctx.options.env, ...o.fromFile };
      values = valuesFor(flow, o.params ?? {}, env, from, at.platform);
    } catch (e) {
      throw new ToolError(`${file}: ${(e as Error).message}`, 'INVALID_ARGUMENT');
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
      await freshen(ctx, s, flow.fresh, at.prepares);
      result = await runSteps(flow, executor(s, was, at), {
        from,
        values,
        platform: at.platform,
        hide: clean,
        onFailure: (f) => seenAsItFailed(ctx, s, f, was, o.evidence, answers),
        ...(o.onStep && { onStep: o.onStep }),
        ...(o.progress && { progress: o.progress }),
        checkpoint: (n, total, st) => {
          // a step that fails before it begins, on a value missing, named nothing on the screen
          was.step = undefined;
          throwIfCancelled('run_flow');
          reportProgress(`step ${n} of ${total}: ${st.action}`);
        },
      });
      if (at.audits.length) result.a11y = at.audits;
      return result;
    } finally {
      undo();
      // the rules its mock steps added, on a pass and on a failure alike: one a person or an agent set stays
      const left = dropRules(s, at.mocked, held);
      if (left && result) result.cleanup = [cleanupLine('take out its mock rules', clean(left))];
    }
  };

  /**
   * The flow started again in each pseudo-language its audit steps ask for, right to left or long, and its audits
   * compared one by one with the run's own: what the language's rules find there, which fails no step. A screen of one
   * run is another's by its place among the audits and by half its anchors. The app's own language is put back after.
   */
  const languages = async (
    s: Session,
    flow: Flow,
    file: string,
    o: ReplayOptions,
    mine: Audits,
  ) => {
    const steps = stepsInOrder(flow, 1, s.device.platform);
    const asked = [
      ...new Set(
        steps
          .filter((st) => st.action === 'audit')
          .flatMap((st) => String(st.args.settings ?? '').split(',')),
      ),
    ].filter((x): x is keyof typeof LOCALE_LANGUAGE => x in LOCALE_LANGUAGE);
    const out: RunAudit[] = [];
    const first = mine.audits[0];
    const by = {
      platform: s.device.platform,
      app: s.appId,
      words: sizeUnitOf(s.device).words,
      clean,
    };
    // a measure of each step, a test's progress and what a failure leaves are the run's own, not its run in another
    // language's
    const { onStep: _step, progress: _progress, evidence: _evidence, ...again } = o;
    for (const setting of asked) {
      const variant = { setting, value: LOCALE_LANGUAGE[setting] };
      const said = (outcome: Ended, why: string, back: Back = { restored: [], notRestored: [] }) =>
        first &&
        out.push({
          ...unmatched(first),
          issues: [],
          sweep: { ran: [{ ...variant, outcome, why }], ...back },
        });
      if (!steps.some((st) => st.action === 'launch')) {
        said('not-set', `the flow starts no app: a launch line would start it in ${variant.value}`);
        continue;
      }
      // the project's cleanup is handed one run's printed values
      if (steps.some((st) => st.action === 'prepare')) {
        said('not-set', 'its prepare steps would run again');
        continue;
      }
      reportProgress(`${setting} ${variant.value}: the flow again`);
      const theirs: Audits = { audits: [], swept: [], seen: new Set(), locale: variant };
      const back = await keptAsIs(s, ['locale'], s.appId);
      let failed: string | undefined;
      try {
        const r = await go(s, flow, file, again, theirs);
        if (!r.passed) failed = (r.failure?.message ?? 'it did not pass').split('\n')[0];
      } catch (e) {
        failed = (e as Error).message;
      }
      const put = await back();
      if (failed) {
        said('failed', `the flow in ${variant.value}: ${failed}`, put);
        continue;
      }
      mine.audits.forEach((a, k) => {
        const base = mine.swept[k];
        const v = theirs.swept[k];
        if (!base || !v) return;
        const same = sameScreen(anchorsOf(base.elements), anchorsOf(v.elements));
        const found = same ? variantFindings(base, { ...v, variant }, by) : [];
        out.push({
          ...unmatched(a),
          ms: theirs.audits[k]?.ms ?? 0,
          issues: found.map(runFindingOf),
          sweep: { ran: [{ ...variant, outcome: same ? 'checked' : 'screen-changed' }], ...put },
        });
      });
    }
    return out;
  };

  /**
   * A flow on the session's device, with each step's time from action to settled. A secret's value is
   * hidden from all this run shows or saves, as a screen may hold it. `onStep` is the hook a measure of
   * each step takes (the journey performance suite). Where its audit steps ask for a language, the flow runs again in it
   * after a pass.
   */
  const run = async (
    s: Session,
    flow: Flow,
    file: string,
    o: ReplayOptions = {},
  ): Promise<RunResult> => {
    const mine: Audits = { audits: [], swept: [], seen: new Set() };
    const result = await go(s, flow, file, o, mine);
    // a measured go is timed, and runs again only as its measure asks
    if (!result.passed || o.onStep) return result;
    const more = await languages(s, flow, file, o, mine);
    if (more.length) result.a11y = [...(result.a11y ?? []), ...more];
    return result;
  };

  return { run, linesOf, failureText, teardownText };
}

export type FlowRunner = ReturnType<typeof flowRunner>;
