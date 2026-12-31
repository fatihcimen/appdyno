import { join } from 'node:path';
import { HostBusy, isThisProcess } from '@appdyno/core';
import type { Flow, RunCase, RunResult } from '@appdyno/flows';
import type { ServerContext } from '../context.js';
import { hintSaid } from '../listed.js';
import { mediaRestored } from '../media.js';
import type { Session } from '../session.js';
import { redact, type Policy } from '../policy.js';
import { restoreConditions } from '../conditions-change.js';
import { journeyScenario, journeyText, measureJourney } from './journey.js';
import { cleanedUp } from './prepare.js';
import type { FlowRunner, ReplayOptions } from './runner.js';
import { cleanupLine, readFlow, readsOf, stepsOf } from './shared.js';
import { attemptOf, failureOf, leftBy, type Attempt } from './test-attempt.js';
import { withNetwork, type NetworkMode } from './test-network.js';
import { withShapes } from './test-shapes.js';
import { videosOf, type VideoMode } from './test-video.js';

/** What a test run takes of its options to run one file. */
export type FileOptions = {
  params?: Record<string, string>;
  /** An env file's values, as a replay takes them. */
  fromFile?: Record<string, string>;
  /** Each file as a performance scenario, this many times: see `measureJourney`. */
  iterations?: number;
  /** How many times at most a measured file the gate could not decide is measured again: see `remeasure`. */
  remeasure?: number;
  /** How many times a file that failed on a step runs again, whole, from its first step. */
  retries?: number;
  /**
   * A person at a terminal started this run: a `prepare` step's command, the project's own, runs with nothing asked.
   * Else each asks the person, as a tool call's does.
   */
  prepares?: boolean;
  /**
   * Each file's own steps alone, on the app as it stands, for a person who set it up by hand to debug one: no setup,
   * teardown or `fresh`, nor the project's cleanup. What appdyno itself changed on the device is put back all the same.
   */
  noSetup?: boolean;
  /** Each go at a file on video, kept where it failed or always: see `videosOf`. */
  video?: VideoMode;
  /** Each file's network recorded beside it, or replayed from there: see `withNetwork`. */
  network?: NetworkMode;
};

/** What a caller wraps a go's run in, closest to it: what the go runs with, and what came of it. */
export type Around = (
  go: ReplayOptions,
  run: (go: ReplayOptions) => Promise<RunResult>,
) => Promise<RunResult>;

/** A file as a run takes it, read where `policy` reads: under `noSetup`, its own steps alone, with no setup, teardown or fresh. */
export function flowFor(file: string, o: Pick<FileOptions, 'noSetup'>, policy: Policy): Flow {
  const flow = readFlow(file, policy);
  if (!o.noSetup) return flow;
  const { setup: _setup, teardown: _teardown, fresh: _fresh, ...own } = flow;
  return own;
}

/** What a retry does to each thing a failed attempt left, a line each: said once in a run, at its first retry. */
export const RETRY_RESETS = [
  "the failed attempt's teardown: runs",
  'mock rules, device settings and added media its steps changed: put back',
  "the project's cleanup command: runs, with the attempt's outcome and the values its prepare steps printed",
  "the app: as the file's fresh says, kept running with its data (keep), stopped (stop) or its data cleared (clear)",
  "the setup: runs again, a prepare step's command in it with APPDYNO_ATTEMPT the attempt's number, its new values in place of the old",
  'the file: runs from its first step',
  "the device, other apps and a server's data: not touched, but by what a prepare step's command does",
  'evidence: each attempt keeps its own, the later ones under attempt-<n>/',
];

/** How a retry's file starts its app, for its retry line: nothing where it cannot be read, as its next go then fails. */
const freshOf = (file: string, o: Pick<FileOptions, 'noSetup'>, policy: Policy) => {
  try {
    return ` (fresh ${flowFor(file, o, policy).fresh ?? 'keep'})`;
  } catch {
    return '';
  }
};

/**
 * What running a file gives its case in the record: the rest is the run's to say. `stops`, kept out of the record: the
 * first thing appdyno could not put back after it, from which the files after it on its device would start.
 */
export type FileRun = Pick<
  RunCase,
  | 'outcome'
  | 'ms'
  | 'attempts'
  | 'steps'
  | 'out'
  | 'teardown'
  | 'cleanup'
  | 'measured'
  | 'a11y'
  | 'drift'
  | 'fault'
> & { stops?: string };

/**
 * What a file changed on the device goes back once it has run, so that its dark mode is no other file's, and the photos
 * it added come out where the device takes them out: what could not, a line each.
 */
async function putBack(s: Session) {
  const not = (e: unknown) => ({ failed: [(e as Error).message] });
  const { failed } = await restoreConditions(s, isThisProcess).catch(not);
  const media = await mediaRestored(s.device.addedMedia, isThisProcess).catch(not);
  return [...failed, ...media.failed].map((f) => cleanupLine('put back', f));
}

/** A file of a test run, with its retries: what it logs as it goes, and how it ended. */
export function fileRunner(
  ctx: ServerContext,
  runner: FlowRunner,
  o: FileOptions,
  log: (line: string) => void,
) {
  const retries = o.retries ?? 0;
  const clean = (text: string) => redact(ctx.policy, text);
  const filmed = videosOf(o.video, log);
  let resetsSaid = false;

  /** One go at a file: its pictures in `kept`, a retry's evidence in a folder of its own. */
  const once = async (
    s: Session,
    file: string,
    kept: string,
    attempt: number,
    scenario: string | undefined,
    around: Around,
  ): Promise<Attempt> => {
    const printed: Record<string, string> = {};
    const prepares = o.prepares === true;
    const replay = {
      evidence: attempt > 1 ? join(kept, `attempt-${attempt}`) : kept,
      shots: kept,
      attempt,
      printed,
      prepares,
      ...(o.params && { params: o.params }),
      ...(o.fromFile && { fromFile: o.fromFile }),
      ...(scenario && { network: { from: scenario } }),
    };
    const film = await filmed(s, replay.evidence);
    let go: Attempt;
    try {
      go = o.iterations
        ? await measureJourney(ctx, runner, s, flowFor(file, o, readsOf(ctx, o)), file, {
            ...replay,
            iterations: o.iterations,
            ...(o.remeasure !== undefined && { remeasure: o.remeasure }),
          })
        : await withShapes(ctx, s, file, replay, log, (shaped) =>
            withNetwork(ctx, s, file, shaped, o.network, log, (net) =>
              around(net, (go) => runner.run(s, flowFor(file, o, readsOf(ctx, o)), file, go)),
            ),
          );
    } catch (e) {
      // a file that does not parse, a value missing: this file's failure, not the run's
      go = { error: e as Error };
    }
    const video = await film?.(go);
    if (video) go = { ...go, video };
    // after a measured file's iterations, not between them: each iteration starts as the one before it ended
    const unrestored = [...(go.result?.cleanup ?? []), ...(await putBack(s))];
    if (unrestored.length > 0) go = { ...go, unrestored };
    if (o.noSetup) return go;
    const outcome = go.result?.passed ? 'passed' : 'failed';
    const cleanup = await cleanedUp(
      ctx,
      s,
      file,
      { prepares, attempt, printed, outcome },
      clean,
    ).then(
      (ran) => (ran ? [] : undefined),
      (e: unknown) => (e as Error).message.split('\n'),
    );
    return cleanup ? { ...go, cleanup } : go;
  };

  /**
   * What could not be cleaned up after a file, a line each: an entry of its own in the record, so a JUnit case and a
   * reason of the verdict, beside the file's own result, which it leaves as it was. What appdyno could not put back
   * and the project's cleanup command's failures come here; none, where neither left anything after each go.
   */
  const cleanupFailure = (label: string, failed: string[]): Pick<FileRun, 'cleanup'> => {
    if (failed[0] !== undefined) log(`  CLEANUP FAILED ${label}: ${failed[0]}`);
    for (const line of failed.slice(1)) log(`       ${line}`);
    return { cleanup: { ok: failed.length === 0, failed } };
  };

  /**
   * The file on the session's device, with `evidence` for what a failure leaves, named in the record by `pathOf`: how
   * it ended, each go at it, and what its teardown left. With no session, `openError` is what kept the device from one,
   * and the file's failure. `scenario`: a file of rules each go sets before its first step. `around`: what each go's
   * run is wrapped in.
   */
  return async (
    s: Session | undefined,
    openError: Error | undefined,
    file: string,
    label: string,
    evidence: string,
    pathOf: (file: string) => string,
    scenario?: string,
    around: Around = (go, run) => run(go),
  ): Promise<FileRun> => {
    const t0 = Date.now();
    const attempts: FileRun['attempts'] = [];
    let began = t0;
    const cleaned: string[][] = [];
    let stops: string | undefined;
    const went = (go: Attempt) => {
      attempts.push(attemptOf(runner, file, go, attempts.length + 1, Date.now() - began, pathOf));
      if (go.unrestored || go.cleanup)
        cleaned.push([...(go.unrestored ?? []), ...(go.cleanup ?? [])]);
      stops ??= go.unrestored?.[0];
      began = Date.now();
      return go;
    };
    let go: Attempt = went(
      s
        ? await once(s, file, evidence, 1, scenario, around)
        : { ...(openError && { error: openError }) },
    );
    // a run that ended on a step may end otherwise; what kept a file from running would again, and a device not put
    // back would start the retry from what the last go left
    while (s && go.result?.failure && attempts.length <= retries && !stops) {
      const failed = failureOf(runner, file, go);
      log(
        `  retry ${label}${freshOf(file, o, readsOf(ctx, o))}, attempt ${attempts.length} of ${retries + 1}: ${failed.message}`,
      );
      for (const line of leftBy(file, go)) log(`       ${line}`);
      if (!resetsSaid)
        for (const line of [
          'between two attempts of a file:',
          ...RETRY_RESETS.map((r) => `  ${r}`),
        ])
          log(`       ${line}`);
      resetsSaid = true;
      go = went(await once(s, file, evidence, attempts.length + 1, scenario, around));
    }
    const { result, journey } = go;
    // a measured file a busy host kept from running: the gate could not decide it, and the file did not fail
    const busy =
      go.error instanceof HostBusy ? go.error.message.replace(/^inconclusive: /, '') : '';
    const ms = Date.now() - t0;
    const said = attempts.length > 1 && `passed on attempt ${attempts.length} of ${retries + 1}`;
    const steps = journey ? journeyText(journey) : result && runner.linesOf(result).join('\n');
    const out = [...(result?.passed && said ? [`flaky: ${said}`] : []), steps]
      .filter(Boolean)
      .join('\n');
    for (const line of journey ? journeyText(journey).split('\n') : []) log(`       ${line}`);
    if (result?.passed)
      log(
        said
          ? `  FLAKY ${label}: ${said} (${stepsOf(result.steps.length)}, ${ms} ms)`
          : `  ok   ${label} (${stepsOf(result.steps.length)}, ${ms} ms)`,
      );
    else if (busy) log(`  INCONCLUSIVE ${label}: ${busy}; the file was not run`);
    else {
      // what kept the device from opening is no failure of the file: it never ran
      log(`  ${s ? 'FAIL' : 'NOT RUN'} ${label}: ${failureOf(runner, file, go).message}`);
      // what to do next, as an agent is told it
      const hint = result?.failure?.hint ?? (go.error as { hint?: string } | undefined)?.hint;
      if (hint) log(`       hint: ${hintSaid(hint)}`);
      for (const x of [...(result?.failure?.saved ?? []), ...(go.video ? [go.video] : [])])
        log(`       ${x}`);
    }
    const left = leftBy(file, go);
    if (left[0] !== undefined) log(`  TEARDOWN FAILED ${label}: ${left[0]}`);
    const cleanup = cleaned.length > 0 ? cleanupFailure(label, cleaned.flat()) : {};
    return {
      outcome: !s || busy ? 'not_run' : !result?.passed ? 'failed' : said ? 'flaky' : 'passed',
      ms,
      attempts,
      ...(result && {
        steps: result.steps.map((r) => ({
          n: r.n,
          line: r.line,
          step: r.step,
          ms: r.ms,
          ...(r.settledMs !== undefined && { settledMs: r.settledMs }),
          ...(r.id && { id: r.id }),
        })),
      }),
      ...(out && { out }),
      ...(result?.a11y?.length && { a11y: result.a11y }),
      ...(go.drift && { drift: go.drift }),
      ...(result?.teardown && { teardown: { ok: left.length === 0, failed: left } }),
      ...cleanup,
      ...(busy && {
        measured: { scenario: journeyScenario(file), outcome: 'inconclusive', reasons: [busy] },
      }),
      ...(journey && {
        measured: {
          scenario: journey.scenario,
          outcome: journey.outcome,
          ...(journey.reasons.length > 0 && { reasons: journey.reasons }),
          ...(journey.goes && { goes: journey.goes }),
          ...(journey.remeasured && { remeasured: journey.remeasured }),
        },
      }),
      ...(stops && { stops }),
    };
  };
}
