import { describe, expect, it } from 'vitest';
import { spreadOf } from '../src/network-spread.js';

const T = Date.parse('2026-12-20T10:00:00.000Z');
const at = (ms: number) => ({ at: new Date(T + ms).toISOString() });

describe('when the requests of a capture came', () => {
  it('counts them by equal stretches of time, those that went wrong apart', () => {
    const of = [at(0), at(40), at(950), at(1_040), at(4_000)];
    const spread = spreadOf(of, (e) => e === of[2] || e === of[4]);
    expect(spread).toMatchObject({ from: T, step: 100 });
    expect(spread?.all).toHaveLength(41);
    expect([0, 9, 10, 40].map((i) => spread?.all[i])).toEqual([2, 1, 1, 1]);
    expect([0, 9, 40].map((i) => spread?.bad[i])).toEqual([0, 1, 1]);
    expect(spread?.all.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it('keeps to one clock: a stretch begins at the same time however long the capture goes on', () => {
    const early = spreadOf([at(1_234), at(3_000)], () => false);
    const later = spreadOf([at(1_234), at(3_000), at(9_000)], () => false);
    expect(early?.step).toBe(100);
    expect(later?.from).toBe(early?.from);
    const long = spreadOf([at(1_234), at(3_600_000 * 5)], () => false);
    expect(long?.all.length).toBeLessThanOrEqual(120);
    expect((long?.from ?? 0) % (long?.step ?? 1)).toBe(0);
  });

  it('holds however long it is, whatever order they come in, and with a clock that says nothing', () => {
    const year = spreadOf([at(365 * 86_400_000), at(0), {}, { at: 'soon' }], () => true);
    expect(year?.all.length).toBeLessThanOrEqual(120);
    expect(year?.all.reduce((a, b) => a + b, 0)).toBe(2);
    expect(spreadOf([{}, at(5)], () => false)).toBeUndefined();
    expect(spreadOf([at(5), at(5)], () => false)).toBeUndefined();
  });
});
