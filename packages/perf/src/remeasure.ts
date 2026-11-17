import {
  MIN_BASELINE_RUNS,
  MIN_SAMPLES,
  runsIn,
  type Baseline,
  type BudgetRule,
  type Comparison,
} from './compare.js';
import { judged, outcomeOf, reasonsOf, unjudged } from './outcome.js';
import { loud, type PerfRecord } from './record.js';
import { reportKey, type KeyReport } from './report.js';
import type { RunKey } from './store.js';

/** Measured again once unless asked, 3 times at most, and no go begun 10 minutes after the first was judged. */
export const REMEASURE = { times: 1, most: 3, withinMs: 10 * 60_000 } as const;

/**
 * What more of the run's own samples can decide: a change under noise, or too few samples on the run's side. Not a
 * number the run lacks altogether, which another go of the same steps lacks again.
 */
const cures = (c: Comparison) =>
  c.verdict === 'noisy' ||
  (c.verdict === 'few-samples' &&
    c.n.current > 0 &&
    c.n.current < MIN_SAMPLES &&
    c.n.baseline >= MIN_SAMPLES);

/**
 * Whether measuring the same again can decide a key: the gate could not, and one of its reasons is one samples cure.
 * A regression is never measured again, nor a key whose every reason is one no sample cures: no baseline, a baseline
 * short of runs or samples, a build unlike the baseline's.
 */
export const curable = (r: KeyReport, baseline: Baseline | undefined) =>
  outcomeOf(r) === 'inconclusive' &&
  !unjudged(r) &&
  runsIn(baseline) >= MIN_BASELINE_RUNS &&
  judged(r).some(cures);

/**
 * The goes pooled, as `--last` pools runs, but for a number measured under load where another go has it quiet: a
 * baseline leaves such a number out, and pooled its noise would mark every later go.
 */
export const pooled = (goes: PerfRecord[][]) => {
  const quiet = new Set(goes.flat().flatMap((r) => (loud(r.noise).length ? [] : [r.kind])));
  return goes
    .map((run) => run.filter((r) => loud(r.noise).length === 0 || !quiet.has(r.kind)))
    .filter((run) => run.length > 0);
};

export type Remeasured = {
  /** The last judgement, of every go pooled. */
  report: KeyReport;
  /** How many goes were measured, the first included. */
  goes: number;
  /** What measuring again did, for the answer's line after the gate's reason; none where it was not measured again. */
  says?: string;
};

const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * A key's run judged, and while it is `curable`, measured again and judged on every go pooled, newest first: at most
 * `times` more goes (`REMEASURE`), and none begun past `withinMs` from the start. `measure` is the caller's: it waits
 * for a quiet Mac and a cool device, measures the same again, keeps the run, and gives back its records.
 */
export async function remeasure(o: {
  key: RunKey;
  run: PerfRecord[];
  baseline: Baseline | undefined;
  rules: BudgetRule[];
  measure: () => Promise<PerfRecord[]>;
  times?: number;
  withinMs?: number;
  now?: () => number;
}): Promise<Remeasured> {
  const now = o.now ?? Date.now;
  const times = Math.min(Math.max(o.times ?? REMEASURE.times, 0), REMEASURE.most);
  const withinMs = o.withinMs ?? REMEASURE.withinMs;
  const start = now();
  const goes = [o.run];
  const judge = () => reportKey(o.key, pooled(goes), o.baseline, o.rules);
  let report = judge();
  const late = () => now() - start >= withinMs;
  while (goes.length <= times && curable(report, o.baseline) && !late()) {
    goes.unshift(await o.measure());
    report = judge();
  }
  const again = goes.length - 1;
  if (again === 0) return { report, goes: 1 };
  const outcome = outcomeOf(report);
  const end =
    outcome === 'inconclusive'
      ? `still ${String(reasonsOf([report])[0])}`
      : `${outcome}, on ${goes.length} goes pooled`;
  const minutes = Math.round(withinMs / 60_000);
  const stopped =
    again < times && curable(report, o.baseline)
      ? `; not again: ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} passed`
      : '';
  return {
    report,
    goes: goes.length,
    says: `measured again ${timesWord(again)} in ${Math.round((now() - start) / 1000)} s: ${end}${stopped}`,
  };
}
