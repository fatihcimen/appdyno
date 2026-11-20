import { describe, expect, it } from 'vitest';
import {
  addToBaseline,
  cannotJoin,
  compareMetric,
  curable,
  exitCode,
  outcomeOf,
  recordsOf,
  reportKey,
  statusOf,
  toJUnit,
  toText,
  type Baseline,
  type Metric,
  type PerfRecord,
  type RunContext,
  type StepKey,
} from '../src/index.js';

const KEY = { app: 'dev.x', scenario: 'journey-x', deviceClass: 'android-physical-Pixel_9-15' };

/** A step as a journey keeps it: a launch is timed whole. */
const step = (key: string, action = 'tap', line = `${action} id=${key}`): StepKey => ({
  key,
  action,
  whole: action === 'launch',
  line,
});

const around = (centre: number) => [0, 3, 1, 4, 2].map((d) => centre + d);

/** A journey's run of five iterations, each step about `ms[key]` or 200 ms, its steps on each record. */
const journey = (
  steps: StepKey[],
  at: string,
  ms: Record<string, number> = {},
  more: Partial<RunContext> = {},
  kind = (s: StepKey) => `journey.${s.key}.ms` as const,
): PerfRecord[] => {
  const each = steps.map((s) => ms[s.key] ?? 200);
  const metrics: Metric[] = [
    { kind: 'journey.total_ms', unit: 'ms', samples: around(each.reduce((a, b) => a + b, 0)) },
    ...steps.map((s, i) => ({ kind: kind(s), unit: 'ms' as const, samples: around(each[i] ?? 0) })),
  ];
  return recordsOf(
    {
      run: `run-${at}`,
      app: KEY.app,
      scenario: KEY.scenario,
      source: 'flow measure',
      raw: '',
      device: { serial: 'A', platform: 'android', model: 'Pixel 9', os: '15', virtual: false },
      build: 'release',
      load: { host: [1, 1, 1], hostCpus: 10 },
      thermal: 0,
      tool: 't',
      at,
      steps,
      ...more,
    },
    metrics,
  );
};

const baselineOf = (runs: PerfRecord[][]) =>
  runs.reduce<Baseline | undefined>((b, r) => addToBaseline(KEY, b, r), undefined);

const LAUNCH = step('01_launch', 'launch', 'launch');
const DONE = step('03_assert_text_Done', 'assert');
const OLD = [LAUNCH, step('pay'), DONE];
/** The pay step become a launch. */
const PAY_LAUNCHES = [LAUNCH, step('pay', 'launch'), DONE];
const base = baselineOf(['a', 'b', 'c'].map((at) => journey(OLD, at)));
const verdicts = (r: ReturnType<typeof reportKey>) =>
  Object.fromEntries(r.comparisons.map((c) => [c.kind, c.verdict]));

describe("a run's steps against its baseline's", () => {
  it('keeps a named step its history wherever it moves, and a journey of other steps is a new whole', () => {
    const named = [step('open', 'launch', 'launch'), step('pay'), step('done', 'assert')];
    const before = baselineOf(['a', 'b', 'c'].map((at) => journey(named, at)));
    const moved = [
      step('open', 'launch', 'launch'),
      step('extra'),
      step('pay'),
      step('done', 'assert'),
    ];
    const r = reportKey(KEY, [journey(moved, 'd')], before, []);
    expect(verdicts(r)).toEqual({
      'journey.total_ms': 'new',
      'journey.open.ms': 'ok',
      'journey.extra.ms': 'new',
      'journey.pay.ms': 'ok',
      'journey.done.ms': 'ok',
    });
    expect(r.comparisons[0]?.note).toMatch(/the flow's steps changed since its baseline/);
    expect(r.stepsChanged).toBeUndefined();
    expect(exitCode([r])).toBe(0);
    // the same steps in the same order: the whole is the same journey's, and judged
    expect(verdicts(reportKey(KEY, [journey(named, 'd')], before, []))['journey.total_ms']).toBe(
      'ok',
    );
  });

  it('refuses a named step whose action changed, naming both', () => {
    const r = reportKey(KEY, [journey(PAY_LAUNCHES, 'd')], base, []);
    const pay = r.comparisons.find((c) => c.kind === 'journey.pay.ms');
    expect(pay?.verdict).toBe('refused');
    expect(pay?.note).toBe(
      'pay was a tap and is now a launch timed whole: its history no longer applies; compare_performance baseline with replace, or appdyno perf baseline --replace, or name the new step otherwise',
    );
    expect(outcomeOf(r)).toBe('inconclusive');
  });

  it('refuses a named step that is gone, by name, though the baseline is short of runs', () => {
    const short = baselineOf([journey(OLD, 'a')]);
    const gone = [LAUNCH, step('02_assert_text_Done', 'assert')];
    const r = reportKey(KEY, [journey(gone, 'b')], short, []);
    expect(r.comparisons.find((c) => c.kind === 'journey.pay.ms')).toMatchObject({
      verdict: 'refused',
      note: 'step pay is gone since the baseline: its history no longer applies; compare_performance baseline with replace, or appdyno perf baseline --replace',
      n: { current: 0, baseline: 5 },
    });
  });

  it('says once that the steps kept by their place moved, and judges none of them', () => {
    const now = [
      LAUNCH,
      step('02_wait_for_text_Pay', 'wait_for'),
      step('pay'),
      step('04_assert_text_Done', 'assert'),
    ];
    const r = reportKey(KEY, [journey(now, 'd')], base, []);
    expect(r.stepsChanged).toBe(
      "the flow's steps changed since its baseline (step 02 wait for text Pay inserted); unnamed steps are compared by position. Name the steps you gate on with as=, then compare_performance baseline with replace, or appdyno perf baseline --replace",
    );
    expect(r.comparisons.map((c) => c.kind)).toEqual(['journey.total_ms', 'journey.pay.ms']);
    expect(verdicts(r)['journey.pay.ms']).toBe('ok');
    expect(statusOf(r)).toBe('steps-changed');
    expect(exitCode([r])).toBe(3);
    expect(toText([r])).toMatch(
      /^INCONCLUSIVE: steps-changed in dev.x journey-x: the flow's steps/,
    );
    expect(toText([r])).toContain('  steps-changed the flow');
    expect(toJUnit([r])).toContain('name="steps"><skipped message="inconclusive: the flow');
    // no sample cures it
    expect(curable(r, base)).toBe(false);
    // a regression of a named step still wins
    expect(exitCode([reportKey(KEY, [journey(now, 'd', { pay: 900 })], base, [])])).toBe(1);
    const removed = reportKey(KEY, [journey(OLD.slice(0, 2), 'd')], base, []);
    expect(removed.stepsChanged).toMatch(/\(step 03 assert text Done removed\)/);
  });

  it('notes a named step on another line, and judges it as before', () => {
    const now = [LAUNCH, step('pay', 'tap', 'tap text="Pay" as=pay'), DONE];
    const pay = reportKey(KEY, [journey(now, 'd')], base, []).comparisons.find(
      (c) => c.kind === 'journey.pay.ms',
    );
    expect(pay).toMatchObject({
      verdict: 'ok',
      note: 'target changed since the baseline, from tap id=pay',
    });
  });

  it('checks nothing against a baseline kept before 1.4.0', () => {
    const { steps: _steps, ...old } = base ?? ({} as Baseline);
    const now = [step('01_wait_for_text_Pay', 'wait_for'), ...OLD];
    const r = reportKey(KEY, [journey(now, 'd')], old, []);
    expect(r.stepsChanged).toBeUndefined();
    expect(verdicts(r)['journey.01_wait_for_text_Pay.ms']).toBe('new');
    expect(verdicts(r)['journey.total_ms']).not.toBe('new');
  });

  it('pools only the runs of the same steps as the newest', () => {
    const now = [step('open', 'launch', 'launch'), step('pay')];
    const r = reportKey(
      KEY,
      [journey(now, 'e'), journey(OLD, 'd'), journey(now, 'c')],
      undefined,
      [],
    );
    expect(r.comparisons.find((c) => c.kind === 'journey.pay.ms')?.n.current).toBe(10);
  });

  it('refuses a span of a wrapped run that is gone, by name', () => {
    const span = (key: string): StepKey => ({ key, action: 'span', whole: false });
    const wrap = (s: StepKey) => `wrap.${s.key}.active_ms` as never;
    const spans = (keys: string[], at: string) =>
      journey(keys.map(span), at, {}, { source: 'measure', wrapped: true }, wrap);
    const before = baselineOf(['a', 'b', 'c'].map((at) => spans(['checkout.pay', 'list'], at)));
    const r = reportKey(KEY, [spans(['list'], 'd')], before, []);
    expect(r.comparisons.find((c) => c.kind === 'wrap.checkout.pay.active_ms')?.note).toMatch(
      /^span checkout.pay is gone since the baseline/,
    );
    expect(r.stepsChanged).toBeUndefined();
  });
});

describe('a wrapped run', () => {
  const wrapped = (at: string) => journey(OLD, at, {}, { source: 'measure', wrapped: true });

  it('compares only with wrapped runs, and says which side is which', () => {
    expect(base?.metrics['journey.pay.ms']?.runs[0]?.wrapped).toBeUndefined();
    const c = compareMetric(
      'journey.pay.ms',
      { samples: around(200), build: 'release', noise: [], wrapped: true },
      base?.metrics['journey.pay.ms'],
      'ms',
      'lower',
    );
    expect(c).toMatchObject({
      verdict: 'refused',
      note: 'baseline is release; this run is release, of a wrapped command',
    });
    const both = baselineOf(['a', 'b', 'c'].map(wrapped));
    expect(both?.metrics['journey.pay.ms']?.runs.every((r) => r.wrapped)).toBe(true);
    expect(verdicts(reportKey(KEY, [wrapped('d')], both, []))['journey.pay.ms']).toBe('ok');
    // the newest is wrapped: an unwrapped run before it is no sample of it
    const pooled = reportKey(KEY, [wrapped('e'), journey(OLD, 'd')], both, []);
    expect(pooled.comparisons.find((c) => c.kind === 'journey.pay.ms')?.n.current).toBe(5);
  });

  it('does not join a baseline of the other kind, nor one whose steps it would not continue', () => {
    expect(cannotJoin(base, wrapped('d'))).toBe(
      'this run is of a wrapped command and the baseline is not: keep it apart, or compare_performance baseline with replace, or appdyno perf baseline --replace',
    );
    expect(cannotJoin(baselineOf([wrapped('a')]), journey(OLD, 'd'))).toMatch(
      /^the baseline is of a wrapped command and this run is not/,
    );
    expect(cannotJoin(base, journey(PAY_LAUNCHES, 'd'))).toMatch(
      /^pay was a tap and is now a launch/,
    );
    expect(cannotJoin(base, journey([...OLD, step('04_tap_id_x')], 'd'))).toMatch(
      /^the flow's steps changed since its baseline \(step 04 tap id x inserted\)/,
    );
    expect(cannotJoin(base, journey(OLD, 'd'))).toBeUndefined();
    expect(cannotJoin(undefined, wrapped('d'))).toBeUndefined();
    // a run of a named step put in joins: the steps go on, and the whole begins again, as it is another journey's
    const named = [step('open', 'launch', 'launch'), step('pay')];
    const before = baselineOf(['a', 'b', 'c'].map((at) => journey(named, at)));
    const joined = addToBaseline(
      KEY,
      before,
      journey([step('open', 'launch', 'launch'), step('x'), step('pay')], 'd'),
    );
    expect(joined.metrics['journey.pay.ms']?.runs).toHaveLength(4);
    expect(joined.metrics['journey.total_ms']?.runs).toHaveLength(1);
    // a baseline takes the steps of the run it was made of
    expect(addToBaseline(KEY, base, journey([...OLD, step('more')], 'd')).steps).toHaveLength(4);
  });
});
