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
  type BaselineRun,
  type Comparison,
  type Installed,
  type PerfRecord,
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

/**
 * A build as an answer names it, by what its device said of it: its version with its number, when the file it was
 * installed from was made, in ms, and how many of its runs the answer is of.
 */
export type BuildMeasured = { version?: string; made?: number; runs: number };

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
  /** The two builds, the new one once it is measured. */
  builds: { before: BuildMeasured; now?: BuildMeasured };
  /** When the newest run was, in ms. */
  at: number;
};

/** By how much in whole percent, whichever way; none where the number before was nothing. */
export const percentOf = (c: Comparison) =>
  c.percent === undefined ? {} : { percent: Math.round(Math.abs(c.percent)) };

/** A change past its floor that the samples do tell is one the load kept from being called; else they overlap. */
const noisyWhy = (c: Comparison | undefined): Why =>
  c?.p !== undefined && c.p < ALPHA && Math.abs(c.shift ?? 0) > (c.floor ?? 0) ? 'busy' : 'varies';

const named = (is: Installed | undefined, runs: number): BuildMeasured => ({
  ...(is?.version && { version: is.version }),
  ...(is?.made && { made: Date.parse(is.made) }),
  runs,
});

/**
 * The runs of the new build, newest first: the newest, and those just before it that are of the same install, no more
 * than the old build has and none the old one was measured by. Two builds may have one version, so what is not known to
 * be of one install is not taken together.
 */
async function newRuns(dir: string, key: RunKey, since: string) {
  const runs = await latestRuns(dir, key, MIN_BASELINE_RUNS);
  const mark = runs[0]?.[0]?.installed?.mark;
  const other = runs.findIndex(
    ([r], i) => i > 0 && (!mark || r?.installed?.mark !== mark || r.at <= since),
  );
  return other < 0 ? runs : runs.slice(0, other);
}

/** What the gate says of the newest build's runs against the baseline, by the key's main number; none of it is newer. */
export async function judgedBy(dir: string, key: RunKey, baseline: Baseline) {
  const old = newestIn(baseline);
  const [runs, builds] = [
    await newRuns(dir, key, old.at),
    { before: named(old.installed, runsIn(baseline)) },
  ];
  const newest = runs[0]?.[0];
  if (!newest || newest.at <= old.at) return { builds };
  return {
    builds: { ...builds, now: named(newest.installed, runs.length) },
    judged: judgedRuns(key, runs, baseline),
  };
}

function judgedRuns(key: RunKey, runs: PerfRecord[][], baseline: Baseline) {
  // as `perf compare` judges it, but for a project's budgets: a limit is no answer to whether it got slower
  const report = reportKey(key, runs, baseline, []);
  const { kind } = mainOf(key.scenario);
  const lead = report.comparisons.find((c) => kind.test(c.kind));
  const status = statusOf(report);
  const numbers = lead && {
    before: lead.baseline,
    now: lead.current,
    unit: lead.unit,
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

/** The key's newest baseline run: when it was, and which build it was of. */
const newestIn = (b: Baseline): Pick<BaselineRun, 'at' | 'installed'> =>
  Object.values(b.metrics)
    .flatMap((m) => m.runs)
    .sort((x, y) => (x.at < y.at ? -1 : 1))
    .at(-1) ?? { at: '' };

/** The baselines an app's measures are held to: the goal's open on the device, which another process may keep elsewhere. */
function perfFor(o: Places, serial: string, key: Pick<RunKey, 'app' | 'scenario'>) {
  const open = pathOn(serial);
  const its =
    open?.path === 'check_slowdown' && open.app === key.app && scenarioOf(open) === key.scenario;
  return (its && open.perf) || o.perf;
}

/** What the old build left to hold a new one to, where enough runs of it are kept. */
export async function baselineFor(o: Places, serial: string, key: RunKey) {
  const perf = perfFor(o, serial, key);
  const baseline = perf ? await loadBaseline(perf, key) : undefined;
  return runsIn(baseline) >= MIN_BASELINE_RUNS ? baseline : undefined;
}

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
  for (const key of await runKeys(o.measurements, { app, scenario })) {
    const [newest] = await latestRuns(o.measurements, key);
    if (!newest?.[0] || newest[0].device.serial !== ask.device) continue;
    const baseline = await baselineFor(o, ask.device, key);
    if (!baseline) continue;
    const { builds, judged } = await judgedBy(o.measurements, key, baseline);
    const head = { app, measure, builds, at: Date.parse(newest[0].at) };
    return judged ? { ...head, stands: 'compared', ...judged } : { ...head, stands: 'measured' };
  }
  return undefined;
}
