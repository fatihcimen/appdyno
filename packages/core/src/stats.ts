/** Pure numbers of a measurement: the same answer every time for the same samples. */
import { must } from './must.js';

export const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  const i = (s.length - 1) * q;
  const low = Math.floor(i);
  const at = (k: number) => must(s[k], 'a sample');
  return at(low) + (at(Math.min(low + 1, s.length - 1)) - at(low)) * (i - low);
};

/** The middle sample, or the mean of the two in the middle; NaN for no samples. */
export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  const m = Math.floor(s.length / 2);
  const at = (k: number) => must(s[k], 'a sample');
  return s.length % 2 ? at(m) : (at(m - 1) + at(m)) / 2;
};

export const round1 = (x: number) => Math.round(x * 10) / 10;

export type Stats = {
  n: number;
  failed: number;
  p50: number;
  p90: number;
  p95: number;
  max: number;
  mean: number;
};

/** What a run of timed samples comes to, each in whole milliseconds; NaN where there are no samples. */
export function stats(ms: number[], failed: number): Stats {
  const at = (q: number) => Math.round(quantile(ms, q));
  return {
    n: ms.length,
    failed,
    p50: at(0.5),
    p90: at(0.9),
    p95: at(0.95),
    max: at(1),
    mean: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : Number.NaN,
  };
}

/** A series' last third against its first: what a long run's memory or times came to, by `of` each third. */
export type Drift = { early: number; late: number; by: number; pct: number };

/** Under this many samples a third, one slow call or one collection is the whole answer. */
export const DRIFT_MIN_THIRD = 5;

/**
 * The last third of a series against the first, in the order it was taken: undefined where a third holds under
 * DRIFT_MIN_THIRD samples, which is no answer and never a pass.
 */
export function drift(xs: number[], of: (xs: number[]) => number = median): Drift | undefined {
  const n = Math.floor(xs.length / 3);
  if (n < DRIFT_MIN_THIRD) return undefined;
  const early = of(xs.slice(0, n));
  const late = of(xs.slice(-n));
  // from nothing to something is past any share, as a process where there was none
  const pct = early > 0 ? ((late - early) / early) * 100 : late > early ? Infinity : 0;
  return { early, late, by: late - early, pct };
}

/** Whether a drift is past a budget: past both its share and its floor, as a share of a small number is noise. */
export const pastBudget = (d: Drift, budget: { pct: number; by: number }) =>
  d.pct > budget.pct && d.by > budget.by;
