import { join } from 'node:path';
import { isThisProcess } from '@appdyno/core';
import type { Flow, RunCase } from '@appdyno/flows';
import type { ServerContext } from '../context.js';
import { mediaRestored } from '../media.js';
import type { Session } from '../session.js';
import { restoreConditions } from '../settings.js';
import { journeyText, measureJourney } from './journey.js';
import type { FlowRunner } from './runner.js';
import { readFlow } from './shared.js';
import { attemptOf, failureOf, leftBy, type Attempt } from './test-attempt.js';

/** What a test run takes of its options to run one file. */
export type FileOptions = {
  params?: Record<string, string>;
  /** An env file's values, as a replay takes them. */
  fromFile?: Record<string, string>;
  /** Each file as a performance scenario, this many times: see `measureJourney`. */
  iterations?: number;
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
};

/** A file as a run takes it: under `noSetup`, its own steps alone, with no setup, teardown or fresh. */
export function flowFor(file: string, o: Pick<FileOptions, 'noSetup'>): Flow {
  const flow = readFlow(file);
  if (!o.noSetup) return flow;
  const { setup: _setup, teardown: _teardown, fresh: _fresh, ...own } = flow;
  return own;
}

/** What a retry does to each thing a failed attempt left, a line each: said once in a run, at its first retry. */
export const RETRY_RESETS = [
  "the failed attempt's teardown: runs",
  'mock rules, device settings and added media its steps changed: put back',
  "the app: as the file's fresh says, kept running with its data (keep), stopped (stop) or its data cleared (clear)",
  "the setup: runs again, a prepare step's command in it with APPDYNO_ATTEMPT the attempt's number, its new values in place of the old",
  'the file: runs from its first step',
  "the device, other apps and a server's data: not touched, but by what a prepare step's command does",
  'evidence: each attempt keeps its own, the later ones under attempt-<n>/',
];

/** How a retry's file starts its app, for its retry line: nothing where it cannot be read, as its next go then fails. */
const freshOf = (file: string, o: Pick<FileOptions, 'noSetup'>) => {
  try {
    return ` (fresh ${flowFor(file, o).fresh ?? 'keep'})`;
  } catch {
    return '';
  }
};

/** What running a file gives its case in the record: the rest is the run's to say. */
export type FileRun = Pick<RunCase, 'outcome' | 'ms' | 'attempts' | 'steps' | 'out' | 'teardown'>;

/** A file of a test run, with its retries: what it logs as it goes, and how it ended. */
export function fileRunner(
  ctx: ServerContext,
  runner: FlowRunner,
  o: FileOptions,
  log: (line: string) => void,
) {
  const retries = o.retries ?? 0;
  let resetsSaid = false;

  /**
   * What a file changed on the device goes back once it has run, so that its dark mode is no other file's, and the
   * photos it added come out where the device takes them out.
   */
  const putBack = async (s: Session, label: string) => {
    const not = (e: unknown) => ({ failed: [(e as Error).message] });
    const { failed } = await restoreConditions(s, isThisProcess).catch(not);
    const media = await mediaRestored(s.device.addedMedia, isThisProcess).catch(not);
    for (const f of [...failed, ...media.failed]) log(`  could not put back after ${label}: ${f}`);
  };

  /** One go at a file: its pictures in `kept`, a retry's evidence in a folder of its own. */
  const once = async (
    s: Session,
    file: string,
    label: string,
    kept: string,
    attempt: number,
  ): Promise<Attempt> => {
    const replay = {
      evidence: attempt > 1 ? join(kept, `attempt-${attempt}`) : kept,
      shots: kept,
      attempt,
      prepares: o.prepares === true,
      ...(o.params && { params: o.params }),
      ...(o.fromFile && { fromFile: o.fromFile }),
    };
    try {
      return o.iterations
        ? await measureJourney(ctx, runner, s, flowFor(file, o), file, {
            ...replay,
            iterations: o.iterations,
          })
        : { result: await runner.run(s, flowFor(file, o), file, replay) };
    } catch (e) {
      // a file that does not parse, a value missing: this file's failure, not the run's
      return { error: e as Error };
    } finally {
      // after a measured file's iterations, not between them: each iteration starts as the one before it ended
      await putBack(s, label);
    }
  };

  /**
   * The file on the session's device, with `evidence` for what a failure leaves, named in the record by `pathOf`: how
   * it ended, each go at it, and what its teardown left. With no session, `openError` is what kept the device from one,
   * and the file's failure.
   */
  return async (
    s: Session | undefined,
    openError: Error | undefined,
    file: string,
    label: string,
    evidence: string,
    pathOf: (file: string) => string,
  ): Promise<FileRun> => {
    const t0 = Date.now();
    const attempts: FileRun['attempts'] = [];
    let began = t0;
    const went = (go: Attempt) => {
      attempts.push(attemptOf(runner, file, go, attempts.length + 1, Date.now() - began, pathOf));
      began = Date.now();
      return go;
    };
    let go: Attempt = went(
      s ? await once(s, file, label, evidence, 1) : { ...(openError && { error: openError }) },
    );
    // a run that ended on a step may end otherwise; what kept a file from running would again
    while (s && go.result?.failure && attempts.length <= retries) {
      const failed = failureOf(runner, file, go);
      log(
        `  retry ${label}${freshOf(file, o)}, attempt ${attempts.length} of ${retries + 1}: ${failed.message}`,
      );
      for (const line of leftBy(file, go)) log(`       ${line}`);
      if (!resetsSaid)
        for (const line of [
          'between two attempts of a file:',
          ...RETRY_RESETS.map((r) => `  ${r}`),
        ])
          log(`       ${line}`);
      resetsSaid = true;
      go = went(await once(s, file, label, evidence, attempts.length + 1));
    }
    const { result, journey } = go;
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
          ? `  FLAKY ${label}: ${said} (${result.steps.length} steps, ${ms} ms)`
          : `  ok   ${label} (${result.steps.length} steps, ${ms} ms)`,
      );
    else {
      // what kept the device from opening is no failure of the file: it never ran
      log(`  ${s ? 'FAIL' : 'NOT RUN'} ${label}: ${failureOf(runner, file, go).message}`);
      for (const x of result?.failure?.saved ?? []) log(`       ${x}`);
    }
    const left = leftBy(file, go);
    if (left[0] !== undefined) log(`  TEARDOWN FAILED ${label}: ${left[0]}`);
    return {
      outcome: !s ? 'not_run' : !result?.passed ? 'failed' : said ? 'flaky' : 'passed',
      ms,
      attempts,
      ...(result && {
        steps: result.steps.map((r) => ({
          n: r.n,
          line: r.line,
          step: r.step,
          ms: r.ms,
          ...(r.settledMs !== undefined && { settledMs: r.settledMs }),
        })),
      }),
      ...(out && { out }),
      ...(result?.teardown && { teardown: { ok: left.length === 0, failed: left } }),
    };
  };
}
