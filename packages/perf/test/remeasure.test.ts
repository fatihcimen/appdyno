import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  addToBaseline,
  curable,
  exitCode,
  loud,
  outcomeOf,
  pooled,
  reasonsOf,
  remeasure,
  reportKey,
  type Baseline,
  type PerfRecord,
} from '../src/index.js';

/**
 * Cold starts kept by `measure_performance launch` on this Mac's shared emulator and simulator on 2026-11-14, newest
 * first, as `latestRuns` gives them: an Android open-source app's on Android 15, with three runs under no load, and an
 * iOS open-source app's, with one. Only the device's serial and the raw output's path are left out.
 */
const recorded = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures/recorded-launches.json'), 'utf8'),
) as Record<string, PerfRecord[][]>;

const history = (app: string) => must(recorded[app], app);
const android = history('com.google.samples.apps.nowinandroid.demo.debug');
const ios = history('com.ranchero.NetNewsWire.iOS-DEBUG');
const keyOf = (runs: PerfRecord[][]) => {
  const r = must(runs[0]?.[0], 'a record');
  return { app: r.app, scenario: r.scenario, deviceClass: r.deviceClass };
};
const at = (runs: PerfRecord[][], i: number) => must(runs[i], `run ${i}`);

/** As `perf baseline` keeps one: oldest first, and a number measured under load left out. */
const baselineOf = (runs: PerfRecord[][]) =>
  runs.toReversed().reduce<Baseline | undefined>((b, run) => {
    const quiet = run.filter((r) => loud(r.noise).length === 0);
    return quiet.length ? addToBaseline(keyOf(runs), b, quiet) : b;
  }, undefined);

/** The same launches with a slower start put in, as the device test puts one in. */
const slower = (run: PerfRecord[], ms: number) =>
  run.map((r) => ({ ...r, samples: r.samples.map((s) => s + ms), value: r.value + ms }));

/** The three runs of the Android history measured under no load. */
const quietAndroid = [at(android, 0), at(android, 1), at(android, 6)];

/**
 * A fake `measure`: what it hands back, one go at a time, `null` for a wait that ran out, and a clock that moves 40 s a
 * go, or what was left where that is less.
 */
function goes(runs: (PerfRecord[] | null)[]) {
  const clock = { ms: 0 };
  const left: number[] = [];
  return {
    measure: (leftMs: number) => {
      clock.ms += Math.min(40_000, leftMs);
      const run = runs[left.push(leftMs) - 1];
      if (run === undefined) throw new Error('no run to measure again');
      return Promise.resolve(run ?? undefined);
    },
    now: () => clock.ms,
    get measured() {
      return left.length;
    },
    left,
  };
}

describe('deciding on recorded histories', () => {
  it('measures nothing again where only a baseline would decide', async () => {
    // the iOS app's baseline, as the gate keeps one, holds the one run measured under no load
    const base = baselineOf(ios.slice(1));
    const key = keyOf(ios);
    const run = slower(at(ios, 0), 900);
    const report = reportKey(key, [run], base, []);
    expect(outcomeOf(report)).toBe('inconclusive');
    expect(exitCode([report])).toBe(3);
    expect(reasonsOf([report])[0]).toContain('the baseline has 1 of the 3 runs needed to call it');
    expect(curable(report, base)).toBe(false);
    const g = goes([]);
    const r = await remeasure({ key, run, baseline: base, rules: [], ...g });
    expect(g.measured).toBe(0);
    expect(r).toMatchObject({ goes: 1 });
    expect(r.says).toBeUndefined();
    // and none for a run with no baseline at all
    const none = await remeasure({ key, run, baseline: undefined, rules: [], ...g });
    expect([g.measured, outcomeOf(none.report)]).toEqual([0, 'inconclusive']);
  });

  it('measures a run short of samples again, pools both goes and says what is left', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    // two of five starts read, under load, and no time to full display
    const short = at(android, 4);
    const first = reportKey(key, [short], base, []);
    expect(reasonsOf([first])).toEqual([
      expect.stringMatching(/^few-samples launch\.ttid_ms .*: 2 against 9 samples/),
      expect.stringMatching(/^few-samples launch\.worst_cold_ms .*: 1 against 3 samples/),
      expect.stringMatching(/^few-samples launch\.ttfd_ms .*: every run of the baseline has it/),
    ]);
    expect(curable(first, base)).toBe(true);
    const g = goes([at(android, 5)]);
    const r = await remeasure({ key, run: short, baseline: base, rules: [], ...g });
    expect(g.measured).toBe(1);
    expect(r.goes).toBe(2);
    // a start's worst is one sample a run: against a baseline of 3, no number of goes decides it; nor do they decide a
    // change within how far the baseline's runs move apart, which only another baseline can
    expect(reasonsOf([r.report])).toEqual([
      expect.stringMatching(
        /^noisy launch\.ttfd_ms .*: the baseline's runs disagree \(medians 6243, 4670, 4302 ms\)/,
      ),
      expect.stringMatching(/^few-samples launch\.worst_cold_ms .*: 2 against 3 samples/),
    ]);
    expect(curable(r.report, base)).toBe(false);
    expect(r.says).toMatch(
      /^measured again once in 40 s: still noisy launch\.ttfd_ms in \S+ launch-cold: the baseline's runs disagree/,
    );
  });

  it('never measures a regression again, even beside what it could not decide', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    // the five starts of the loaded run, slower, as if the Mac had been quiet
    const run = slower(at(android, 5), 1_500).map((r) => ({
      ...r,
      noise: r.noise.filter((n) => !loud([n]).length),
    }));
    const report = reportKey(key, [run], base, []);
    expect(outcomeOf(report)).toBe('regression');
    expect(reasonsOf([report]).map((r) => r.split(' ')[0])).toEqual([
      'regression',
      'noisy',
      'few-samples',
    ]);
    expect(curable(report, base)).toBe(false);
    const g = goes([run]);
    const r = await remeasure({ key, run, baseline: base, rules: [], times: 3, ...g });
    expect([g.measured, r.goes, r.says]).toEqual([0, 1, undefined]);
  });

  it('never measures again a change seen with a mirror running, which the next go would run beside too', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    const run = slower(at(android, 5), 1_500).map((r) => ({ ...r, noise: ['mirrored' as const] }));
    const report = reportKey(key, [run], base, []);
    expect(reasonsOf([report])[0]).toMatch(/^noisy .*: measured with mirrored: measure again$/);
    expect(curable(report, base)).toBe(false);
    const g = goes([run]);
    expect((await remeasure({ key, run, baseline: base, rules: [], ...g })).goes).toBe(1);
    expect(g.measured).toBe(0);
  });

  it('decides a slower start measured under load once quiet goes have the samples, and says it took three', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    // five slower starts measured with the Mac loaded: past the floor, and under noise
    const loudRun = slower(at(android, 5), 1_500);
    const first = reportKey(key, [loudRun], base, []);
    expect(reasonsOf([first])[0]).toMatch(
      /^noisy launch\.ttid_ms .*: measured with high-host-load: measure again$/,
    );
    expect(curable(first, base)).toBe(true);
    // pooled as they are, its load would mark every later go, and the change could never be called
    const quiet = [slower(at(android, 6), 1_500), slower(at(android, 1), 1_500)];
    const asItIs = reportKey(key, [...quiet, loudRun], base, []);
    expect(asItIs.comparisons.find((c) => c.kind === 'launch.ttid_ms')?.verdict).toBe('noisy');
    expect(
      pooled([...quiet, loudRun])
        .flat()
        .filter((r) => r.kind === 'launch.ttid_ms'),
    ).toHaveLength(2);

    const g = goes(quiet);
    const r = await remeasure({ key, run: loudRun, baseline: base, rules: [], times: 2, ...g });
    expect(g.measured).toBe(2);
    expect(r.report.comparisons.find((c) => c.kind === 'launch.ttid_ms')?.verdict).toBe(
      'regression',
    );
    expect(r.says).toBe('measured again twice in 80 s: regression, on 3 goes pooled');
    // once, the default, is not enough samples here: it says so, and what is still open
    const once = await remeasure({ key, run: loudRun, baseline: base, rules: [], ...goes(quiet) });
    expect(once.goes).toBe(2);
    expect(once.says).toMatch(
      /^measured again once in 40 s: still few-samples launch\.ttid_ms .*: 3 against 9/,
    );
  });

  it('measures again at most 3 times, all within its time', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    const loudRun = slower(at(android, 5), 1_500);
    const again = () => [loudRun, loudRun, loudRun, loudRun, loudRun];
    const most = goes(again());
    const r = await remeasure({ key, run: loudRun, baseline: base, rules: [], times: 9, ...most });
    expect(most.measured).toBe(3);
    expect(r.says).toMatch(/^measured again 3 times in 120 s: still noisy launch\.ttid_ms/);
    const none = goes(again());
    await remeasure({ key, run: loudRun, baseline: base, rules: [], times: 0, ...none });
    expect(none.measured).toBe(0);
    const late = goes(again());
    const timed = await remeasure({
      key,
      run: loudRun,
      baseline: base,
      rules: [],
      times: 3,
      withinMs: 60_000,
      ...late,
    });
    // each go is given what is left of the minute, so that its wait for a quiet Mac cannot outlast it
    expect(late.left).toEqual([60_000, 20_000]);
    expect(timed.says).toMatch(
      /^measured again twice in 60 s: still noisy launch\.ttid_ms .*; not again: 1 minute passed$/,
    );
    // a wait that ran out measured nothing, and says so
    const quietNever = goes([null]);
    const waited = await remeasure({ key, run: loudRun, baseline: base, rules: [], ...quietNever });
    expect([quietNever.measured, waited.goes, waited.says]).toEqual([
      1,
      1,
      'not measured again: 10 minutes passed',
    ]);
  });

  it('ends at a go that kept no number, and says so', async () => {
    const base = baselineOf(quietAndroid);
    const key = keyOf(android);
    const loudRun = slower(at(android, 5), 1_500);
    const judged = { key, run: loudRun, baseline: base, rules: [], times: 3 };
    const none = await remeasure({ ...judged, ...goes([[]]) });
    expect([none.goes, none.says]).toEqual([1, 'measured again: that go kept no number']);
    const second = goes([slower(at(android, 6), 1_500), []]);
    const r = await remeasure({ ...judged, ...second });
    expect([second.measured, r.goes]).toEqual([2, 2]);
    expect(r.says).toMatch(
      /^measured again once in 80 s: still few-samples .*; and again: that go kept no number$/,
    );
  });
});
