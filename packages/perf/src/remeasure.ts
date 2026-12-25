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
 * number the run lacks altogether, which another go of the same steps lacks again, nor a change within how far the
 * baseline's runs move apart (the one `noisy` under its floor), which only another baseline decides.
 */
const cures = (c: Comparison) =>
  !!c.cured ||
  (c.verdict === 'noisy' && Math.abs(c.shift ?? 0) > (c.floor ?? 0)) ||
  (c.verdict === 'few-samples' &&
    c.n.current > 0 &&
    c.n.current < MIN_SAMPLES &&
    c.n.baseline >= MIN_SAMPLES);

/**
 * Whether measuring the same again can decide a key: the gate could not, and one of its reasons is one samples cure.
 * A regression is never measured again, nor a key with a reason no sample cures: no baseline, steps that changed since
 * it, a baseline short of runs or samples, a build unlike the baseline's, or a mirror running, which a wait does not
 * see go and which marks the next go too: pooled, such goes could only ever clear a change, never call it.
 */
export const curable = (r: KeyReport, baseline: Baseline | undefined) =>
  outcomeOf(r) === 'inconclusive' &&
  !unjudged(r) &&
  !r.stepsChanged &&
  !r.noise.includes('mirrored') &&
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

/** What is said of a go whose every start or step was timed as something else. */
const NO_NUMBER = 'that go kept no number';

const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/**
 * A key's run judged, and while it is `curable`, measured again and judged on every go pooled, newest first: at most
 * `times` more goes (`REMEASURE`), all within `withinMs`. `measure` is the caller's: within the time it is given, it
 * waits for a quiet Mac and a cool device, measures the same again, keeps the run and gives back its records, an
 * empty list where it kept no number, or nothing where its wait ran out.
 */
export async function remeasure(o: {
  key: RunKey;
  run: PerfRecord[];
  baseline: Baseline | undefined;
  rules: BudgetRule[];
  /** What a release's gate asks a pass for: see `reportKey`. */
  minSamples?: number | undefined;
  measure: (leftMs: number) => Promise<PerfRecord[] | undefined>;
  times?: number;
  withinMs?: number;
  now?: () => number;
}): Promise<Remeasured> {
  const now = o.now ?? Date.now;
  const times = Math.min(Math.max(o.times ?? REMEASURE.times, 0), REMEASURE.most);
  const withinMs = o.withinMs ?? REMEASURE.withinMs;
  const start = now();
  const goes = [o.run];
  const judge = () => reportKey(o.key, pooled(goes), o.baseline, o.rules, o.minSamples);
  let report = judge();
  let late = false;
  let empty = false;
  while (goes.length <= times && curable(report, o.baseline)) {
    const leftMs = withinMs - (now() - start);
    const run = leftMs > 0 ? await o.measure(leftMs) : undefined;
    late = !run;
    empty = run?.length === 0;
    if (!run?.length) break;
    goes.unshift(run);
    report = judge();
  }
  const again = goes.length - 1;
  const minutes = Math.round(withinMs / 60_000);
  const passed = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} passed`;
  if (again === 0)
    return {
      report,
      goes: 1,
      ...(late && { says: `not measured again: ${passed}` }),
      ...(empty && { says: `measured again: ${NO_NUMBER}` }),
    };
  const outcome = outcomeOf(report);
  const end =
    outcome === 'inconclusive'
      ? `still ${String(reasonsOf([report])[0])}`
      : `${outcome}, on ${goes.length} goes pooled`;
  return {
    report,
    goes: goes.length,
    says: `measured again ${timesWord(again)} in ${Math.round((now() - start) / 1000)} s: ${end}${late ? `; not again: ${passed}` : empty ? `; and again: ${NO_NUMBER}` : ''}`,
  };
}
