import { describe, expect, it } from 'vitest';
import { drift, pastBudget, quantile, stats } from '../src/index.js';

describe('stats', () => {
  it('reads a run of samples, in any order, in whole milliseconds', () => {
    expect(stats([40, 10, 30, 20], 1)).toEqual({
      n: 4,
      failed: 1,
      p50: 25,
      p90: 37,
      p95: 39,
      max: 40,
      mean: 25,
    });
  });

  it('has no numbers for no samples, and still counts what failed', () => {
    expect(stats([], 3)).toEqual({
      n: 0,
      failed: 3,
      p50: NaN,
      p90: NaN,
      p95: NaN,
      max: NaN,
      mean: NaN,
    });
  });
});

describe('drift', () => {
  const flat = Array.from({ length: 30 }, (_, i) => 100 + (i % 3));

  it('holds the last third of a series against the first, by their medians', () => {
    expect(drift(flat)).toEqual({ early: 101, late: 101, by: 0, pct: 0 });
    const leak = flat.map((x, i) => x + i * 2);
    expect(drift(leak)).toMatchObject({ early: 110.5, late: 149.5, by: 39 });
  });

  it('is not moved by one sample far off, and takes another measure of a third', () => {
    expect(drift(flat.map((x, i) => (i === 28 ? 900 : x)))?.by).toBeLessThanOrEqual(1);
    const p95 = (xs: number[]) => quantile(xs, 0.95);
    expect(
      drift(
        flat.map((x, i) => (i >= 20 ? x * 2 : x)),
        p95,
      )?.pct,
    ).toBeCloseTo(100, 0);
  });

  it('has no answer for a third of under 5 samples', () => {
    expect(drift(flat.slice(0, 14))).toBeUndefined();
    expect(drift(flat.slice(0, 15))).toBeDefined();
  });

  it('is past a budget only past both its share and its floor', () => {
    const d = { early: 10, late: 14, by: 4, pct: 40 };
    expect(pastBudget(d, { pct: 25, by: 3 })).toBe(true);
    expect(pastBudget(d, { pct: 25, by: 5 })).toBe(false);
    expect(pastBudget(d, { pct: 50, by: 3 })).toBe(false);
  });

  it('takes growth from nothing as past any share: a process each cycle where there was none', () => {
    const from0 = drift(flat.map((_, i) => (i < 12 ? 0 : 2)));
    expect(from0).toMatchObject({ early: 0, late: 2, pct: Infinity });
    expect(from0 && pastBudget(from0, { pct: 0, by: 0.9 })).toBe(true);
    expect(drift(flat.map(() => 0))?.pct).toBe(0);
  });
});
