import type { Build, Installed, Noise, PerfRecord, StepKey, Unit } from './record.js';
import { keepAnew } from './outcome.js';
import { median, rankTest, shift } from './stats.js';
import { checkSteps, wholeOf } from './steps-check.js';

/** One run's readings of a metric in a baseline. */
export type BaselineRun = {
  at: string;
  samples: number[];
  build: Build;
  /** Which build it was of: a baseline is the project's, and how one Mac installed it is none of its. */
  installed?: Omit<Installed, 'mark'>;
  compile?: string;
  noise: Noise[];
  wrapped?: true;
};

export type BaselineMetric = {
  unit: Unit;
  better: 'lower' | 'higher';
  runs: BaselineRun[];
};

/** A committed reference: keyed by app, scenario and device class. */
export type Baseline = {
  schema: 1;
  app: string;
  scenario: string;
  deviceClass: string;
  metrics: Record<string, BaselineMetric>;
  /** Its newest run's steps: none in a baseline kept before 1.4.0, whose steps are not checked. */
  steps?: StepKey[];
};

export type Verdict =
  /** No change beyond the method's limits. */
  | 'ok'
  | 'regression'
  | 'improvement'
  /** A change was seen but too few samples to call it: not an alarm. */
  | 'few-samples'
  /** A change was seen under high load or a hot device: measure again. */
  | 'noisy'
  /** The two sides are not the same thing (build type, compile state). */
  | 'refused'
  /** Nothing to compare against. */
  | 'new';

export type Comparison = {
  kind: string;
  unit: Unit;
  verdict: Verdict;
  current: number;
  baseline?: number;
  /** The shift from baseline to current (Hodges-Lehmann). */
  shift?: number;
  percent?: number;
  /** The change this metric must exceed to count. */
  floor?: number;
  p?: number;
  n: { current: number; baseline: number };
  note?: string;
  /** An estimate from a model: stays marked wherever the number goes. */
  modelled?: boolean;
  /** Timed on this Mac and not on the device: stays marked wherever the number goes. */
  throughHost?: boolean;
  /** A pass a release's gate leaves open, which measuring the run again could give: see `heldToRelease`. */
  cured?: true;
};

/** Under this a rank test cannot reach ALPHA: 5 against 5 is at best p = 0.0079, 4 against 4 is 0.029. */
export const MIN_SAMPLES = 5;
export const ALPHA = 0.01;
/**
 * From ALPHA to this, a worse shift past the floor is one the gate can neither call nor rule out, and stops it as `noisy`:
 * a simulator's start 600 ms slower read p 0.033 against slow launches of the baseline's own, and passed as `ok`. Past
 * it, the samples say nothing moved. scripts/perf-floor-sim.mjs has what each costs.
 */
const SUSPECT = 0.05;
/** Fewer baseline runs say nothing of how far a run moves by itself. */
export const MIN_BASELINE_RUNS = 3;
/**
 * How many standard deviations of the baseline's run medians a change must exceed. In simulation (runs moving
 * 6 % by themselves, 3 to 8 baseline runs) the range of the medians gave 1.5-3 % false alarms, 4 sd under 1 %.
 */
export const RUN_SDS = 4;

/**
 * The least change worth reporting, whatever the baseline's runs say: a difference of medians over 10 % alone
 * alarmed on 25 of 72 pairs of unchanged runs on a loaded simulator (docs/reference/perf-evidence.md). A count's is under 1, as a move of
 * one is the smallest there is: at 1 a rise from none was `ok` on 400 of 400 simulated runs, and a crash on every run
 * passed (scripts/perf-floor-sim.mjs).
 */
export const FLOOR: Record<Unit, { percent: number; absolute: number }> = {
  ms: { percent: 15, absolute: 10 },
  percent: { percent: 25, absolute: 3 },
  kb: { percent: 10, absolute: 2048 },
  bytes: { percent: 10, absolute: 1 << 20 },
  count: { percent: 25, absolute: 0.5 },
  mah: { percent: 25, absolute: 0.1 },
  mj: { percent: 25, absolute: 1 },
  ratio: { percent: 25, absolute: 0.05 },
};

/** What a side of a comparison is, for a refusal that names both. */
const sideOf = (x: { build: Build; compile?: string; wrapped?: boolean }) =>
  `${x.build}${x.compile ? `, compile ${x.compile}` : ''}${x.wrapped ? ', of a wrapped command' : ''}`;

const BLOCKING: Noise[] = ['high-host-load', 'high-device-load', 'hot-device', 'mirrored'];
/** The load and the heat a change is not called under. */
export const blocks = (noise: Noise[]) => noise.filter((n) => BLOCKING.includes(n));
const percentChange = (d: number, base: number) =>
  base === 0 ? undefined : Math.round((d / Math.abs(base)) * 1000) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * What a small change passed on, where that is little: it is `ok` by its size alone, and one sample or a loaded machine
 * read the same as five on a quiet one.
 */
function doubtOf(n: Comparison['n'], noise: Noise[], base: BaselineMetric) {
  const loud = [...new Set([...blocks(noise), ...base.runs.flatMap((r) => blocks(r.noise))])];
  const few = n.current < MIN_SAMPLES || n.baseline < MIN_SAMPLES;
  if (!few && !loud.length) return {};
  const said = [
    ...(loud.length ? [`measured with ${loud.join(', ')}`] : []),
    ...(few
      ? [
          `with ${n.current} ${n.current === 1 ? 'sample' : 'samples'} against ${n.baseline}: too few to rule a larger change out`,
        ]
      : []),
  ];
  return { note: `under the floor, ${said.join(', ')}` };
}

/**
 * A change counts when it passes all of three: a rank test (p < ALPHA, current run against every baseline
 * sample), a practical floor by unit, and the baseline's own run-to-run movement. The last is what a rank
 * test on samples cannot see: samples of one run share its load and heat, so two runs of an unchanged app
 * differ "significantly" (docs/reference/perf-evidence.md has the rates with and without it). A worse shift past both floors
 * with p from ALPHA to SUSPECT is no pass either: it is `noisy`, as the gate can neither call it nor rule it out. Nor is a
 * worse shift past the unit's floor and within the runs' movement, with p under SUSPECT: it is `noisy`, as the runs
 * disagree by more than it moved.
 */
export function compareMetric(
  kind: string,
  current: {
    samples: number[];
    build: Build;
    compile?: string;
    noise: Noise[];
    modelled?: boolean;
    throughHost?: boolean;
    /** What a pool of runs was built as: more than one, and its median is of no build. */
    builds?: string[];
    wrapped?: boolean;
  },
  base: BaselineMetric | undefined,
  unit: Unit,
  better: 'lower' | 'higher',
): Comparison {
  const value = median(current.samples);
  const marks = {
    ...(current.modelled && { modelled: true }),
    ...(current.throughHost && { throughHost: true }),
  };
  if (current.builds && current.builds.length > 1)
    return {
      kind,
      unit,
      verdict: 'refused',
      current: value,
      n: { current: current.samples.length, baseline: 0 },
      note: `these runs are of more than one build, ${current.builds.join(' and ')}`,
      ...marks,
    };
  if (!base?.runs.length)
    return {
      kind,
      unit,
      verdict: 'new',
      current: value,
      n: { current: current.samples.length, baseline: 0 },
      ...marks,
    };
  const samples = base.runs.flatMap((r) => r.samples);
  const reference = median(samples);
  const n = { current: current.samples.length, baseline: samples.length };
  const head = { kind, unit, current: value, baseline: reference, n, ...marks };
  const unlike = base.runs.find(
    (r) =>
      r.build !== current.build ||
      (r.compile ?? '') !== (current.compile ?? '') ||
      !!r.wrapped !== !!current.wrapped,
  );
  if (unlike)
    return {
      ...head,
      verdict: 'refused',
      note: `baseline is ${sideOf(unlike)}; this run is ${sideOf(current)}`,
    };
  const moved = shift(samples, current.samples);
  const medians = base.runs.map((r) => median(r.samples));
  const mean = medians.reduce((a, b) => a + b, 0) / medians.length;
  const runToRun =
    medians.length < 2
      ? 0
      : RUN_SDS *
        Math.sqrt(medians.reduce((a, b) => a + (b - mean) ** 2, 0) / (medians.length - 1));
  const limits = FLOOR[unit];
  const least = Math.max((Math.abs(reference) * limits.percent) / 100, limits.absolute);
  const floor = Math.max(least, runToRun);
  const percent = percentChange(moved, reference);
  const stats = {
    ...head,
    shift: r3(moved),
    ...(percent !== undefined && { percent }),
    floor: r3(floor),
  };
  const worse = better === 'lower' ? moved > 0 : moved < 0;
  // a worse change past the unit's floor and under the runs' alone is judged on: how far the runs move apart hides a
  // change as well as it allows one (an iPhone's launch medians of 533, 1,600 and 1,071 ms let +467 ms through as ok)
  const withinRuns = worse && Math.abs(moved) > least;
  if (Math.abs(moved) <= floor && !withinRuns)
    return { ...stats, verdict: 'ok', ...doubtOf(n, current.noise, base) };
  if (base.runs.length < MIN_BASELINE_RUNS)
    return {
      ...stats,
      verdict: 'few-samples',
      note: `the baseline has ${base.runs.length} of the ${MIN_BASELINE_RUNS} runs needed to call it: run-to-run movement is unknown`,
    };
  if (n.current < MIN_SAMPLES || n.baseline < MIN_SAMPLES)
    return {
      ...stats,
      verdict: 'few-samples',
      note: `${n.current} against ${n.baseline} samples: at least ${MIN_SAMPLES} each are needed to call it`,
    };
  const p = rankTest(samples, current.samples);
  const tested = { ...stats, p: Math.round(p * 1e5) / 1e5 };
  if (!worse) return { ...tested, verdict: p < ALPHA ? 'improvement' : 'ok' };
  if (p >= SUSPECT) return { ...tested, verdict: 'ok' };
  if (Math.abs(moved) <= floor)
    return {
      ...tested,
      verdict: 'noisy',
      note: `the baseline's runs disagree (medians ${medians.map(r3).join(', ')} ${unit}) by more than this change: take a baseline of runs that agree, ${keepAnew()}`,
    };
  // past the floor, which the runs' medians set, while the samples overlap: a few slow launches in the baseline hide a
  // real shift from the rank test, so this is a change the gate cannot call either way, not a pass
  if (p >= ALPHA)
    return {
      ...tested,
      verdict: 'noisy',
      note: `past the floor, but the samples overlap too much to call it (p ${tested.p}, under ${ALPHA} needed): measure again, with more repeats`,
    };
  const loud = [...blocks(current.noise), ...base.runs.flatMap((r) => blocks(r.noise))];
  if (loud.length)
    return {
      ...tested,
      verdict: 'noisy',
      note: `measured with ${[...new Set(loud)].join(', ')}: measure again`,
    };
  return { ...tested, verdict: 'regression' };
}

/**
 * Two conditions measured in turns: a run's own drift falls on both, so what is left to call is the floor and
 * the rank test, and no term for how runs move apart.
 */
export function pairedChange(before: number[], after: number[], unit: Unit) {
  const reference = median(before);
  const moved = shift(before, after);
  const limits = FLOOR[unit];
  const floor = Math.max((Math.abs(reference) * limits.percent) / 100, limits.absolute);
  const enough = before.length >= MIN_SAMPLES && after.length >= MIN_SAMPLES;
  const p = enough ? rankTest(before, after) : 1;
  return {
    before: reference,
    after: median(after),
    moved,
    floor,
    p,
    called: Math.abs(moved) > floor && p < ALPHA,
  };
}

/**
 * A baseline's metrics with one more run added (or, `replace`, this run only). A run already there is not added
 * again: it would meet the count of runs with no movement between them, which that count is there to measure.
 */
export function addToBaseline(
  key: { app: string; scenario: string; deviceClass: string },
  previous: Baseline | undefined,
  records: PerfRecord[],
  replace = false,
): Baseline {
  const now = records.find((r) => r.steps)?.steps;
  // a journey of other steps: its whole is another journey's, and its history begins again
  const other = !replace && checkSteps(previous?.steps, now)?.same === false;
  const metrics: Record<string, BaselineMetric> = Object.fromEntries(
    Object.entries(replace ? {} : (previous?.metrics ?? {})).filter(
      ([k]) => !(other && wholeOf(k)),
    ),
  );
  for (const r of records) {
    const { mark: _, ...installed } = r.installed ?? {};
    const run: BaselineRun = {
      at: r.at,
      samples: r.samples,
      build: r.build,
      ...(Object.keys(installed).length > 0 && { installed }),
      ...(r.compile && { compile: r.compile }),
      noise: r.noise,
      ...(r.wrapped && { wrapped: true }),
    };
    const held = metrics[r.kind]?.runs ?? [];
    if (held.some((x) => x.at === r.at)) continue;
    metrics[r.kind] = { unit: r.unit, better: r.better, runs: [...held, run] };
  }
  const steps = now ?? (replace ? undefined : previous?.steps);
  return { schema: 1, ...key, metrics, ...(steps && { steps }) };
}

/** How many runs a baseline holds: of the metric that has most. */
export const runsIn = (b: Baseline | undefined) =>
  Math.max(0, ...Object.values(b?.metrics ?? {}).map((m) => m.runs.length));

/**
 * The most samples of a kind every run of a baseline has: under that a comparison can call nothing. A launch has a kind
 * of few beside its times, and that kind says so for itself.
 */
export const mostSamples = (b: Baseline | undefined) => {
  const runs = runsIn(b);
  return Math.max(
    0,
    ...Object.values(b?.metrics ?? {})
      .filter((m) => m.runs.length >= runs)
      .map((m) => m.runs.reduce((all, r) => all + r.samples.length, 0)),
  );
};

/**
 * What every run of a baseline measured and this one did not, as a judgement that never happened: a screen that stops
 * drawing keeps no frames, and a gate that looked only at what a run holds would call that clear. A kind some of its
 * runs lack comes and goes by itself, and says nothing here, nor does a baseline of fewer runs than `least`.
 */
export function unmeasured(
  baseline: Baseline | undefined,
  held: string[],
  least = MIN_BASELINE_RUNS,
): Comparison[] {
  const runs = runsIn(baseline);
  if (!baseline || runs < least) return [];
  return Object.entries(baseline.metrics).flatMap(([kind, { unit, runs: of }]) => {
    if (of.length < runs || held.includes(kind)) return [];
    const samples = of.flatMap((r) => r.samples);
    return [
      {
        kind,
        unit,
        verdict: 'few-samples' as const,
        current: Number.NaN,
        baseline: median(samples),
        n: { current: 0, baseline: samples.length },
        note: 'every run of the baseline has it, and this one does not',
      },
    ];
  });
}

/** Limits a project sets. A rule without app, scenario or device class holds for all. */
export type BudgetRule = {
  kind: string;
  max?: number;
  min?: number;
  app?: string;
  scenario?: string;
  deviceClass?: string;
};

export type BudgetResult = {
  kind: string;
  value: number;
  ok: boolean;
  limit: string;
  /** Kept to, by less than a release's gate asks a pass for. */
  open?: { status: 'few-samples' | 'noisy'; why: string };
};

/** The rules that hold for a record. */
export const rulesFor = (
  r: Pick<PerfRecord, 'kind' | 'app' | 'scenario' | 'deviceClass'>,
  rules: BudgetRule[],
) =>
  rules.filter(
    (b) =>
      b.kind === r.kind &&
      (b.app ?? r.app) === r.app &&
      (b.scenario ?? r.scenario) === r.scenario &&
      (b.deviceClass ?? r.deviceClass) === r.deviceClass,
  );

const limitOf = (b: BudgetRule) =>
  [b.max !== undefined && `max ${b.max}`, b.min !== undefined && `min ${b.min}`]
    .filter(Boolean)
    .join(', ');

export function checkBudgets(records: PerfRecord[], rules: BudgetRule[]): BudgetResult[] {
  return records.flatMap((r) =>
    rulesFor(r, rules).map((b) => ({
      kind: r.kind,
      value: r.value,
      ok: (b.max === undefined || r.value <= b.max) && (b.min === undefined || r.value >= b.min),
      limit: limitOf(b),
    })),
  );
}

/**
 * The limits a project set for this scenario by its name whose number its runs lack, for a gate of a release: nothing
 * held them, which is no pass. One for every scenario says nothing of what this one measures.
 */
export const budgetsLacking = (
  key: Pick<PerfRecord, 'app' | 'scenario' | 'deviceClass'>,
  held: string[],
  rules: BudgetRule[],
): BudgetResult[] =>
  rules
    .filter(
      (b) =>
        b.scenario === key.scenario &&
        !held.includes(b.kind) &&
        rulesFor({ ...key, kind: b.kind }, [b]).length > 0,
    )
    .map((b) => ({
      kind: b.kind,
      value: Number.NaN,
      ok: true,
      limit: limitOf(b),
      open: { status: 'few-samples', why: 'not measured, where a pass is to have it' },
    }));
