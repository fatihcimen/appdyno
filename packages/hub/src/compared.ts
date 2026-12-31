import {
  ALPHA,
  latestRuns,
  loadBaseline,
  MIN_BASELINE_RUNS,
  reasonsOf,
  reportKey,
  runKeys,
  runsIn,
  statusOf,
  type Baseline,
  type Comparison,
  type RunKey,
  type Unit,
} from '@appdyno/perf';
import { mainOf } from './history.js';
import { scenarioOf } from './path-checks.js';
import { pathOn } from './path-state.js';

/** Where the measures of this Mac and its baselines are kept. */
export type Places = { measurements?: string; perf?: string };

/** What a person asks to have compared: an app on a device, by a launch, a scroll or a flow's file. */
export type CompareAsk = { app?: string; device?: string; measure?: string };

/** Why the gate could not tell, in one word a window has a sentence for. */
type Why = 'few' | 'busy' | 'varies' | 'unlike' | 'steps';

/** Two builds measured the same way: the old one alone so far, or what the new one makes of it. */
export type Compared = {
  app: string;
  measure: string;
  stands: 'measured' | 'compared';
  /** `other`: the number it is asked by is no worse, and another of the same measure is, which `reason` names. */
  verdict?: 'slower' | 'faster' | 'same' | 'other' | 'undecided';
  why?: Why;
  reason?: string;
  percent?: number;
  before?: number;
  now?: number;
  unit?: Unit;
  samples?: { before: number; now: number };
  /** How many runs of the old build it is held to. */
  runs: number;
  /** When the newest run was, in ms. */
  at: number;
};

/** By how much in whole percent, whichever way; none where the number before was nothing. */
export const percentOf = (c: Comparison) =>
  c.percent === undefined ? {} : { percent: Math.round(Math.abs(c.percent)) };

/** A change past its floor that the samples do tell is one the load kept from being called; else they overlap. */
const noisyWhy = (c: Comparison | undefined): Why =>
  c?.p !== undefined && c.p < ALPHA && Math.abs(c.shift ?? 0) > (c.floor ?? 0) ? 'busy' : 'varies';

/** What the gate says of the key's newest run against its baseline, by its main number. */
async function judgedBy(dir: string, key: RunKey, baseline: Baseline) {
  // as `perf compare` judges it, but for a project's budgets: a limit is no answer to whether it got slower
  const report = reportKey(key, await latestRuns(dir, key), baseline, []);
  const { kind } = mainOf(key.scenario);
  const lead = report.comparisons.find((c) => kind.test(c.kind));
  const status = statusOf(report);
  const numbers = lead && {
    before: lead.baseline,
    now: lead.current,
    unit: lead.unit,
    samples: { before: lead.n.baseline, now: lead.n.current },
  };
  if (status === 'regression')
    return lead?.verdict === 'regression'
      ? { ...numbers, verdict: 'slower' as const, ...percentOf(lead) }
      : { ...numbers, verdict: 'other' as const, reason: reasonsOf([report])[0] };
  if (status === 'clear')
    return lead?.verdict === 'improvement'
      ? { ...numbers, verdict: 'faster' as const, ...percentOf(lead) }
      : { ...numbers, verdict: 'same' as const };
  const noisy = report.comparisons.find((c) => c.verdict === 'noisy');
  const why: Partial<Record<typeof status, Why>> = {
    'few-samples': 'few',
    'no-baseline': 'few',
    refused: 'unlike',
    'steps-changed': 'steps',
  };
  return { ...numbers, verdict: 'undecided' as const, why: why[status] ?? noisyWhy(noisy) };
}

/** The key's newest baseline run, by when it was. */
const newestIn = (b: Baseline) =>
  Object.values(b.metrics)
    .flatMap((m) => m.runs.map((r) => r.at))
    .sort()
    .at(-1) ?? '';

/**
 * How far a comparison of two builds is, from what is kept: nothing where the old one was not measured yet. What the
 * window names none of is the goal's open on the device, whose baselines lie where the process that took it up keeps
 * them; no device is asked.
 */
export async function comparedOf(o: Places, ask: CompareAsk): Promise<Compared | undefined> {
  const open = ask.device ? pathOn(ask.device) : undefined;
  const goal = open?.path === 'check_slowdown' ? open : undefined;
  const app = ask.app ?? goal?.app;
  const measure = ask.measure ?? goal?.measure ?? 'launch';
  if (!app || !ask.device || !o.measurements) return undefined;
  const scenario = scenarioOf({ dir: '', measure });
  const same = goal?.app === app && scenarioOf(goal) === scenario;
  const perf = (same && goal.perf) || o.perf;
  if (!perf) return undefined;
  for (const key of await runKeys(o.measurements, { app, scenario })) {
    const [newest] = await latestRuns(o.measurements, key);
    if (!newest?.[0] || newest[0].device.serial !== ask.device) continue;
    const baseline = await loadBaseline(perf, key);
    if (!baseline || runsIn(baseline) < MIN_BASELINE_RUNS) continue;
    const { at } = newest[0];
    const head = { app, measure, runs: runsIn(baseline), at: Date.parse(at) };
    if (at <= newestIn(baseline)) return { ...head, stands: 'measured' };
    return {
      ...head,
      stands: 'compared',
      ...(await judgedBy(o.measurements, key, baseline)),
    };
  }
  return undefined;
}
