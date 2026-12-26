import { HostBusy } from '@appdyno/core';
import {
  curable,
  deviceClass,
  latestRuns,
  loadBaseline,
  loadBudgets,
  outcomeOf,
  reasonsOf,
  REMEASURE,
  remeasure,
  reportKey,
  type Remeasured,
  type RunKey,
} from '@appdyno/perf';
import type { ServerContext } from '../context.js';
import { checkApp } from '../policy.js';
import type { Session } from '../session.js';
import { deviceInfo, hostAlone, quietFor } from './keep-run.js';

/** The least time a go measured again may begin in, and the most a client's call is held for one. */
const ONE_MINUTE = 60_000;

/** What an undecided run says where measuring again would not decide it. */
const NOT_AGAIN = 'not measured again: more samples decide none of its reasons';

/**
 * The run `first` just kept under `key`, judged against its baseline and budgets as `compare_performance` would judge
 * it, and while the gate could not decide it for a reason more samples cure, measured again by `go`, as `remeasure`
 * bounds it: each time once this Mac and the device are as quiet as the last go's noise asks, and with the host to
 * itself, and none begun later than this context waits for a host, a minute at least and 10 at most, after the first
 * was judged. A go that `passed` turns down ends it, as `failed`: what it kept is not judged. One that kept no number
 * ends it too, as the newest run is then the go's before it. `last` is the go to show.
 */
export async function judgedAgain<T>(
  ctx: ServerContext,
  s: Session,
  key: RunKey,
  o: { first: T; go: () => Promise<T>; passed: (go: T) => boolean; times?: number | undefined },
) {
  const newest = async () => (await latestRuns(ctx.measurementsDir, key, 1))[0] ?? [];
  const run = await newest();
  const baseline = await loadBaseline(ctx.perfDir, key);
  const rules = await loadBudgets(ctx.perfDir);
  const { minSamples } = ctx.options;
  let last = o.first;
  let failed: T | undefined;
  let marks = run.flatMap((r) => r.noise);
  let judgedRun = run[0]?.run;
  const judged: Remeasured = o.passed(o.first)
    ? await remeasure({
        key,
        run,
        baseline,
        rules,
        minSamples,
        ...(o.times !== undefined && { times: o.times }),
        // a client's call is held a minute for a quiet one, as its wait for a host goes on over calls; a command line
        // as long as it waits for a host, 10 at most, and a run that waits none given none
        withinMs: Math.min(
          REMEASURE.withinMs,
          Math.max(ctx.options.waitMs ?? ctx.options.defaultWaitMs ?? 0, ONE_MINUTE),
        ),
        measure: async (leftMs) => {
          const end = Date.now() + leftMs;
          if (!(await quietFor(ctx, s, marks, leftMs))) return undefined;
          const go = await hostAlone(ctx, o.go, Math.max(0, end - Date.now())).catch(
            (e: unknown) => {
              if (e instanceof HostBusy) return undefined;
              throw e;
            },
          );
          if (go === undefined) return undefined;
          if (!o.passed(go)) {
            failed = go;
            return undefined;
          }
          const kept = await newest();
          if (kept[0]?.run === judgedRun) return [];
          judgedRun = kept[0]?.run;
          last = go;
          marks = kept.flatMap((r) => r.noise);
          return kept;
        },
      })
    : { report: reportKey(key, [run], baseline, rules, minSamples), goes: 1 };
  const { report, goes, says } = judged;
  const outcome = outcomeOf(report);
  const remeasured =
    says ?? (outcome === 'inconclusive' && !curable(report, baseline) ? NOT_AGAIN : undefined);
  return {
    last,
    failed,
    gate: {
      outcome,
      reasons: reasonsOf([report]),
      ...(goes > 1 && { goes }),
      ...(remeasured && { remeasured }),
    },
  };
}

/**
 * A person's Measure Again, after a call kept a run under `scenario` and was told not to measure it again: that run, the
 * newest kept for the session's app on its device, measured once more by `go` where more samples would decide it, and
 * judged on both goes pooled, as `judgedAgain` does within one call. `last` is null where no go was measured.
 */
export const measuredAgain = <T extends object | undefined>(
  ctx: ServerContext,
  s: Session,
  scenario: string,
  go: () => Promise<T>,
  passed: (go: T) => boolean,
) =>
  judgedAgain<T | null>(
    ctx,
    s,
    {
      app: checkApp(ctx.policy, s.appId ?? ''),
      scenario,
      deviceClass: deviceClass(deviceInfo(s)),
    },
    // the go before is kept already, and passed
    { first: null, go, passed: (g) => g === null || passed(g), times: 1 },
  );

/** What the gate said of a kept run, its first reason first, as `compare_performance` says the rest. */
export const gateLine = ({
  outcome,
  reasons: [first, ...more],
}: {
  outcome: string;
  reasons: string[];
}) =>
  outcome === 'pass'
    ? 'PASS'
    : `${outcome.toUpperCase()}: ${first ?? ''}${more.length ? `; ${more.length} more in compare_performance` : ''}`;
