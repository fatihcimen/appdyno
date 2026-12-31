import {
  checkSteps,
  compareMetric,
  JOURNEY_TOTAL,
  latestRuns,
  loud,
  MIN_SAMPLES,
  runKeys,
  type BaselineMetric,
  type Comparison,
  type Noise,
  type PerfRecord,
  type RunKey,
  type StepKey,
} from '@appdyno/perf';

/** Said of a number measured on a simulator or an emulator, which measures this Mac. */
export const VIRTUAL_CAUTION = 'virtual device: compare only with its kind';

/** A kept run, as a window's Results says it. */
export type PastMeasure = {
  ok: true;
  title: string;
  value: string;
  detail: string;
  /** When it was measured, in ms: the window says how long ago as it draws, so that it moves on while the pane stays. */
  at: number;
  /** What to keep in mind of the number, where there is something. */
  why?: string;
  /** A person should look: what was found, or that it could not be judged. */
  flagged: boolean;
  /** What the runs before it make of it: slower, faster, or too little or too loud to call. */
  verdict?: 'regression' | 'improvement' | 'inconclusive';
};

/** What may stand behind a number, as the dashboard marks it. */
export const NOISE: Record<string, string> = {
  mirrored: 'stream running',
  'high-host-load': 'loaded Mac',
  'high-device-load': 'loaded device',
  'hot-device': 'hot device',
  'debuggable-build': 'debug build',
  'device-state-unread': 'device state unread',
  'host-load-unread': 'Mac load unread',
};

/** How many samples a number is of, and what on the line of its own could make it another: a mark that is no alarm stays off it. */
export const readWith = (runs: string, noise: Noise[]) =>
  [runs, ...loud(noise).map((n) => NOISE[n] ?? n)].join(', ');

/** The rounds a list was scrolled, of those asked for. */
export const roundsOf = (ran: number, asked = ran) =>
  ran < asked ? `${ran} of ${asked} rounds` : `${ran} round${ran === 1 ? '' : 's'}`;

const RUNS_READ = 30;
const SHOWN = 20;

/** The number a run is for: the rest of its records say why, on the dashboard. */
export type Main = { measure: 'launch' | 'scroll' | 'flow'; kind: RegExp };

/** The same by its scenario, as a device's own Results shows it. */
const MAINS = [
  {
    // a goal's launch is kept under its own scenario, `launch`
    measure: 'launch' as const,
    scenario: /^launch(-cold)?$/,
    title: 'Cold launch',
    kind: /^launch\.(ttid|first_frame|until)_ms$/,
    value: (v: number) => `${Math.round(v)} ms`,
    runs: (n: number) => `median of ${n}`,
  },
  {
    measure: 'scroll' as const,
    scenario: /^scroll-/,
    title: 'Scroll',
    kind: /^frames\.jank_percent$/,
    value: (v: number) => `${Math.round(v)}% jank`,
    runs: (n: number) => roundsOf(n),
  },
];

/** A flow measured is kept under its own name, by the time it took whole. */
const FLOW: Main = { measure: 'flow', kind: new RegExp(`^${JOURNEY_TOTAL.replace('.', '\\.')}$`) };

/** What a run of this scenario is for: a launch, a scroll, or a flow by its own name. */
export const mainOf = (scenario: string): Main =>
  // a goal's scroll is kept under its own scenario too, `scroll`
  MAINS.find((m) => m.scenario.test(scenario) || m.measure === scenario) ?? FLOW;

const signed = (c: Comparison) => {
  const by = Math.round(c.shift ?? 0);
  return `${by > 0 ? '+' : ''}${by} ${c.unit === 'percent' ? '%' : c.unit}`;
};

/** What a comparison comes to in words; none where the number is all there is to say. */
function judged(
  c: Comparison,
  noise: Noise[],
): Pick<PastMeasure, 'flagged' | 'verdict'> & { words?: string } {
  switch (c.verdict) {
    case 'regression':
      return { flagged: true, verdict: 'regression', words: `Regression ${signed(c)}` };
    case 'improvement':
      return { flagged: false, verdict: 'improvement', words: `Improvement ${signed(c)}` };
    case 'few-samples':
      return {
        flagged: true,
        verdict: 'inconclusive',
        words:
          c.n.current < MIN_SAMPLES
            ? `Could not judge: ${c.n.current} of ${MIN_SAMPLES} samples`
            : 'Could not judge: too few runs before it',
      };
    case 'noisy':
      return {
        flagged: true,
        verdict: 'inconclusive',
        words: loud(noise).every((n) => n === 'mirrored')
          ? 'Could not judge: measured with a mirror running'
          : 'Could not judge: measured under load',
      };
    default:
      return { flagged: false };
  }
}

const lineOf = (main: PerfRecord, shape: (typeof MAINS)[number], c: Comparison): PastMeasure => {
  const { words, ...verdict } = judged(c, main.noise);
  const { title } = shape;
  const value = shape.value(main.value);
  const read = readWith(shape.runs(main.samples.length), main.noise);
  return {
    ok: true,
    title: words ?? title,
    value: words ? '' : value,
    detail: words ? `${title} ${value}, ${read}` : read,
    at: Date.parse(main.at),
    // the caution the measure's own line gave, kept where this line takes its place
    ...(main.device.virtual && { why: VIRTUAL_CAUTION }),
    ...verdict,
  };
};

/**
 * A key's newest runs, oldest first, each by its main number and, as `judge` is called, judged by the gate's method
 * against what the gate would hold as a reference for it: the clean runs before it, of its own kind of build and, for a
 * flow, of its own steps.
 */
export async function judgedRuns(dir: string, key: RunKey, { kind }: Main) {
  const out: { main: PerfRecord; judge: () => Comparison }[] = [];
  const before: (BaselineMetric['runs'][number] & { steps: StepKey[] | undefined })[] = [];
  for (const records of (await latestRuns(dir, key, RUNS_READ)).reverse()) {
    const main = records.find((r) => kind.test(r.kind));
    if (!main) continue;
    const { samples, build, compile, noise, at, unit, better, steps } = main;
    const alike = before.filter(
      (r) =>
        r.build === build && r.compile === compile && checkSteps(r.steps, steps)?.same !== false,
    );
    const base = alike.length ? { unit, better, runs: alike } : undefined;
    const now = { samples, build, compile, noise };
    out.push({ main, judge: () => compareMetric(main.kind, now, base, unit, better) });
    if (loud(noise).length === 0)
      before.push({ at, samples, build, ...(compile && { compile }), noise, steps });
  }
  return out;
}

/**
 * What was measured on this device, for this app, newest first, each judged against the runs before it. It reads files
 * only: nothing is asked of a device, so a phone is not touched for it.
 */
export async function measureHistory(dir: string, app: string, serial: string) {
  const lines: { at: string; line: PastMeasure }[] = [];
  for (const key of await runKeys(dir, { app })) {
    const shape = MAINS.find((m) => m.scenario.test(key.scenario));
    if (!shape) continue;
    for (const { main, judge } of await judgedRuns(dir, key, shape))
      if (main.device.serial === serial)
        lines.push({ at: main.at, line: lineOf(main, shape, judge()) });
  }
  return lines
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, SHOWN)
    .map((l) => l.line);
}
