import { describe, expect, it } from 'vitest';
import {
  addToBaseline,
  exitCode,
  isSampleCount,
  outcomeLine,
  outcomeOf,
  reasonsOf,
  remeasure,
  reportKey,
  toJson,
  toJUnit,
  toText,
  type Baseline,
  type BudgetRule,
  type Noise,
  type PerfRecord,
} from '../src/index.js';

const KEY = { app: 'a', scenario: 'launch-cold', deviceClass: 'android-virtual-Pixel-36' };
const run = (id: string, samples: number[], noise: Noise[] = [], kind = 'launch.ttid_ms') =>
  [
    {
      ...KEY,
      schema: 1,
      kind,
      unit: 'ms',
      better: 'lower',
      samples,
      value: samples.toSorted((a, b) => a - b)[Math.floor(samples.length / 2)] ?? 0,
      run: id,
      at: id,
      build: 'debug',
      noise,
    } as unknown as PerfRecord,
  ] satisfies PerfRecord[];

/** Three runs of five cold starts about 1,000 ms, as the review's own table had them. */
const baseline = (noise: Noise[] = []) =>
  ['b1', 'b2', 'b3'].reduce<Baseline | undefined>(
    (b, id) => addToBaseline(KEY, b, run(id, [996, 998, 1000, 1002, 1004], noise)),
    undefined,
  );
const FIVE = [1096, 1098, 1100, 1102, 1104];
const judge = (
  current: PerfRecord[],
  {
    least,
    base = baseline(),
    rules = [],
  }: { least?: number; base?: Baseline; rules?: BudgetRule[] },
) => reportKey(KEY, [current], base, rules, least);

describe('a gate that asks a pass for samples and a quiet machine', () => {
  it('passes one start under the floor where it is not asked, with a note', () => {
    const r = judge(run('r', [1100], ['high-host-load']), {});
    expect(outcomeOf(r)).toBe('pass');
    expect(r.comparisons[0]?.note).toContain('too few to rule a larger change out');
  });

  it('decides nothing by fewer samples than asked, and says how many it takes', () => {
    const r = judge(run('r', [1100]), { least: 5 });
    expect(outcomeOf(r)).toBe('inconclusive');
    expect(exitCode([r])).toBe(3);
    expect(outcomeLine([r])).toBe(
      'INCONCLUSIVE: few-samples launch.ttid_ms in a launch-cold: under the floor, with 1 sample against 15, where a pass is to have 5 on each side',
    );
    expect(outcomeOf(judge(run('r', FIVE), { least: 5 }))).toBe('pass');
    expect(outcomeOf(judge(run('r', FIVE), { least: 6 }))).toBe('inconclusive');
  });

  it('decides nothing by a run or a baseline measured under load', () => {
    const r = judge(run('r', FIVE, ['high-host-load']), { least: 1 });
    expect(reasonsOf([r])).toEqual([
      'noisy launch.ttid_ms in a launch-cold: under the floor, measured with high-host-load, where a pass is to have a quiet machine',
    ]);
    const loud = judge(run('r', FIVE), { least: 1, base: baseline(['hot-device']) });
    expect(reasonsOf([loud])[0]).toContain('measured with hot-device');
  });

  it('says both what a run lacks at once, as one start on a busy Mac', () => {
    expect(reasonsOf([judge(run('r', [1100], ['high-host-load']), { least: 5 })])).toEqual([
      'noisy launch.ttid_ms in a launch-cold: under the floor, measured with high-host-load, with 1 sample against 15, where a pass is to have 5 on each side and a quiet machine',
    ]);
  });

  it('leaves a regression one, an undecided change as it was, and a step new to the baseline a pass', () => {
    const slow = [1300, 1301, 1302, 1303, 1304];
    expect(outcomeOf(judge(run('r', slow), { least: 5 }))).toBe('regression');
    const loud = run('r', slow, ['high-host-load']);
    expect(reasonsOf([judge(loud, { least: 5 })])).toEqual(reasonsOf([judge(loud, {})]));
    const added = [...run('r', FIVE), ...run('r', [40], [], 'journey.step_new_ms')];
    expect(outcomeOf(judge(added, { least: 5 }))).toBe('pass');
  });

  it('passes no run that lacks a number its baseline has, however few runs the baseline is of', () => {
    const both = (id: string) => [
      ...run(id, FIVE),
      ...run(id, [300, 301, 302, 303, 304], [], 'launch.ttfd_ms'),
    ];
    const base = addToBaseline(KEY, addToBaseline(KEY, undefined, both('b1')), both('b2'));
    expect(outcomeOf(judge(both('r'), { least: 5, base }))).toBe('pass');
    const lacking = judge(run('r', FIVE), { least: 5, base });
    expect(reasonsOf([lacking])).toEqual([
      'few-samples launch.ttfd_ms in a launch-cold: every run of the baseline has it, and this one does not',
    ]);
    // a daily look goes by three runs, as a kind may come and go
    expect(outcomeOf(judge(run('r', FIVE), { base }))).toBe('pass');
  });

  it("asks no samples of a run's longest start, which has all its starts behind it, and a quiet machine all the same", () => {
    const worst = (noise: Noise[] = []) => run('w', [1010], noise, 'launch.worst_cold_ms');
    const base = ['b1', 'b2', 'b3'].reduce<Baseline | undefined>(
      (b, id) =>
        addToBaseline(KEY, b, [...run(id, FIVE), ...run(id, [1012], [], 'launch.worst_cold_ms')]),
      undefined,
    );
    const rules = [{ kind: 'launch.worst_cold_ms', max: 5000 }];
    const quiet = judge([...run('r', FIVE), ...worst()], { least: 5, base, rules });
    expect(reasonsOf([quiet])).toEqual([]);
    const loud = judge([...run('r', FIVE), ...worst(['high-host-load'])], {
      least: 5,
      base,
      rules,
    });
    expect(reasonsOf([loud]).map((r) => r.split(' in ')[0])).toEqual([
      'noisy launch.worst_cold_ms',
      'noisy budget launch.worst_cold_ms',
    ]);
  });

  it('passes over no limit set for this scenario by its name whose number the run lacks', () => {
    const named = { kind: 'launch.worst_cold_ms', max: 3000, scenario: 'launch-cold' };
    const without = judge(run('r', FIVE), { rules: [named] });
    expect(outcomeOf(without)).toBe('pass');
    const asked = judge(run('r', FIVE), { least: 5, rules: [named] });
    expect(exitCode([asked])).toBe(3);
    expect(toText([asked])).toContain(
      'few-samples budget launch.worst_cold_ms: ? (max 3000), not measured, where a pass is to have it',
    );
    // one for every scenario, or for another, is no word of what this one measures
    for (const scenario of [undefined, 'scroll'])
      expect(
        judge(run('r', FIVE), {
          least: 5,
          rules: [{ kind: 'launch.worst_cold_ms', max: 3000, ...(scenario && { scenario }) }],
        }).budgets,
      ).toEqual([]);
  });

  it('holds a budget kept to the same, and one broken to nothing more', () => {
    const rules = [{ kind: 'launch.ttid_ms', max: 2000 }];
    const one = { ...judge(run('r', [1100]), { least: 5, rules }), comparisons: [] };
    expect(outcomeOf(one)).toBe('inconclusive');
    expect(reasonsOf([one])).toEqual([
      'few-samples budget launch.ttid_ms in a launch-cold: 1100 (max 2000), with 1 sample, where a pass is to have 5',
    ]);
    expect(toText([one])).toContain('few-samples budget launch.ttid_ms: 1100 (max 2000)');
    expect(toJUnit([one])).toContain(
      '<skipped message="inconclusive: 1100 (max 2000), with 1 sample',
    );
    expect(JSON.parse(toJson([one]))).toMatchObject({ failed: true, outcome: 'inconclusive' });
    const broken = [{ kind: 'launch.ttid_ms', max: 900 }];
    expect(outcomeOf(judge(run('r', [1100]), { least: 5, rules: broken }))).toBe('regression');
  });

  it('takes a whole number of samples, and refuses a slip rather than leave the gate open', () => {
    expect(['1', '5', '12'].every(isSampleCount)).toBe(true);
    expect(['', '0', '-1', '2.5', 'five', '--app'].filter(isSampleCount)).toEqual([]);
  });

  it('measures again what more samples or a quiet machine would let pass, and no more', async () => {
    const again = (first: PerfRecord[], base = baseline()) =>
      remeasure({
        key: KEY,
        run: first,
        baseline: base,
        rules: [],
        minSamples: 5,
        measure: () => Promise.resolve(run('second', FIVE)),
      });
    const few = await again(run('first', [1100]));
    expect([outcomeOf(few.report), few.goes]).toEqual(['pass', 2]);
    const loud = await again(run('first', FIVE, ['high-host-load']));
    expect([outcomeOf(loud.report), loud.goes]).toEqual(['pass', 2]);
    // a baseline taken under load is cured by no go of this run
    const old = await again(run('first', FIVE), baseline(['hot-device']));
    expect([outcomeOf(old.report), old.goes]).toEqual(['inconclusive', 1]);
  });
});
