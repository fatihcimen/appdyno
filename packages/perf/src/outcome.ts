import { nextStep } from '@appdyno/core';
import type { Comparison, Verdict } from './compare.js';
import type { KeyReport } from './report.js';

/**
 * What a gate comes to: no change it calls worse, one it does, or one it could not decide either way. A gate that
 * could not decide is no pass and no regression: it has an exit code of its own.
 */
export type Outcome = 'pass' | 'regression' | 'inconclusive';

export type GateStatus =
  | 'regression'
  | 'over-budget'
  | 'noisy'
  | 'refused'
  | 'steps-changed'
  | 'few-samples'
  | 'no-baseline'
  | 'clear';

/** Most severe first: a key's status is the first of these that any of its numbers says. */
export const STATUSES: GateStatus[] = [
  'regression',
  'over-budget',
  'noisy',
  'refused',
  'steps-changed',
  'few-samples',
  'no-baseline',
  'clear',
];

/** Every verdict has its place, so that one added later cannot pass by being left out. */
const STATUS_OF: Record<Verdict, GateStatus> = {
  regression: 'regression',
  noisy: 'noisy',
  refused: 'refused',
  'few-samples': 'few-samples',
  ok: 'clear',
  improvement: 'clear',
  new: 'clear',
};

export const OUTCOME_OF: Record<GateStatus, Outcome> = {
  regression: 'regression',
  'over-budget': 'regression',
  noisy: 'inconclusive',
  refused: 'inconclusive',
  'steps-changed': 'inconclusive',
  'few-samples': 'inconclusive',
  'no-baseline': 'inconclusive',
  clear: 'pass',
};

export const verdictOutcome = (v: Verdict) => OUTCOME_OF[STATUS_OF[v]];

/** 3, as `scripts/ci.sh` has it: nothing failed and something was not decided, and what was not decided is no pass. */
export const EXIT: Record<Outcome, number> = { pass: 0, regression: 1, inconclusive: 3 };

/** For a pipeline that wants two states: what a gate it could not decide exits with instead of 3. */
export const INCONCLUSIVE_AS = { fail: 1, pass: 0 } as const;

export type InconclusiveAs = keyof typeof INCONCLUSIVE_AS;

export const isInconclusiveAs = (word: string): word is InconclusiveAs =>
  Object.hasOwn(INCONCLUSIVE_AS, word);

/** A gate's exit code as a pipeline asked for it: only an undecided gate's 3 is changed. */
export const exitAs = (code: number, inconclusive?: InconclusiveAs) =>
  code === EXIT.inconclusive && inconclusive ? INCONCLUSIVE_AS[inconclusive] : code;

/** A gate a busy host kept from measuring anything: no pass, whatever a pipeline asked an undecided gate to be. */
export const unmeasuredExit = (inconclusive?: InconclusiveAs) =>
  inconclusive === 'fail' ? EXIT.regression : EXIT.inconclusive;

/**
 * What the gate goes by. A phone's gate goes by the phone: where it called its own numbers, one timed through a loaded Mac
 * is a note and stops nothing. A virtual device's numbers all share the Mac's load, and a phone with none of its own
 * called nothing.
 */
export const judged = (r: KeyReport) => {
  const called = r.comparisons.some((c) => !c.throughHost && c.verdict === 'ok');
  return r.deviceClass.includes('-physical-') && called
    ? r.comparisons.filter((c) => !(c.throughHost && c.verdict === 'noisy'))
    : r.comparisons;
};

/**
 * A key with numbers and neither a baseline nor a budget was judged by nothing: that is no pass either, nor is a check
 * of budgets that held none of them to a limit.
 */
export const unjudged = (r: KeyReport) =>
  !!r.unheld || (!r.baselined && r.budgets.length === 0 && r.comparisons.length > 0);

/** How a baseline is kept, as whoever asked does it. */
export const keepIt = () =>
  nextStep('compare_performance', { action: 'baseline' }, 'appdyno perf baseline');
/** How a new one is kept over the one there. */
export const keepAnew = () =>
  nextStep(
    'compare_performance',
    { action: 'baseline', replace: true },
    'appdyno perf baseline --replace',
  );

export const NO_BASELINE = 'no baseline and no budget, so nothing judged it';

const NO_BUDGET = 'no rule in budgets.json holds for its numbers, so nothing was checked';

/** What a key that nothing judged lacks, and how it gets it. */
export const whyUnjudged = (r: KeyReport) =>
  r.unheld
    ? `${NO_BUDGET}: set one with ${nextStep('compare_performance', { action: 'budget', kind: '<kind>', max: '<limit>' }, 'appdyno perf budget --kind <kind> --max <limit>')}`
    : `${NO_BASELINE}: keep one with ${keepIt()}`;

/** What the gate says of a key: the most severe thing any of its numbers, its budgets or its lack of both says. */
export function statusOf(r: KeyReport): GateStatus {
  const said = new Set<GateStatus>([
    ...judged(r).map((c) => STATUS_OF[c.verdict]),
    ...(r.budgets.some((b) => !b.ok) ? (['over-budget'] as const) : []),
    ...r.budgets.flatMap((b) => b.open?.status ?? []),
    ...(r.stepsChanged ? (['steps-changed'] as const) : []),
    ...(unjudged(r) ? (['no-baseline'] as const) : []),
  ]);
  return STATUSES.find((s) => said.has(s)) ?? 'clear';
}

export const outcomeOf = (r: KeyReport) => OUTCOME_OF[statusOf(r)];

/** Of many keys, the worst: a regression anywhere wins over what could not be decided elsewhere. */
export const gateOutcome = (reports: KeyReport[]): Outcome =>
  (['regression', 'inconclusive'] as const).find((o) => reports.some((r) => outcomeOf(r) === o)) ??
  'pass';

const changeOf = (c: Comparison) =>
  c.shift === undefined
    ? undefined
    : `${c.shift >= 0 ? '+' : ''}${c.shift} ${c.unit}${c.percent === undefined ? '' : ` (${c.percent}%)`}`;

/** Why the gate came to what it did: each number and budget that is no pass, a line each, the most severe first. */
export function reasonsOf(reports: KeyReport[]): string[] {
  const reasons = reports.flatMap((r) => {
    const where = `${r.app} ${r.scenario}`;
    return [
      ...judged(r)
        .filter((c) => STATUS_OF[c.verdict] !== 'clear')
        .map((c) => ({
          status: STATUS_OF[c.verdict],
          text: `${c.verdict} ${c.kind} in ${where}: ${c.note ?? changeOf(c) ?? c.current}`,
        })),
      ...r.budgets
        .filter((b) => !b.ok)
        .map((b) => ({
          status: 'over-budget' as const,
          text: `over-budget ${b.kind} in ${where}: ${b.value} (${b.limit})`,
        })),
      ...r.budgets.flatMap(({ kind, value, limit, open }) =>
        open
          ? {
              status: open.status,
              text: `${open.status} budget ${kind} in ${where}: ${value} (${limit}), ${open.why}`,
            }
          : [],
      ),
      ...(r.stepsChanged
        ? [
            {
              status: 'steps-changed' as const,
              text: `steps-changed in ${where}: ${r.stepsChanged}`,
            },
          ]
        : []),
      ...(unjudged(r)
        ? [{ status: 'no-baseline' as const, text: `${where}: ${whyUnjudged(r)}` }]
        : []),
    ];
  });
  return reasons
    .toSorted((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status))
    .map((r) => r.text);
}

/** The line a reader, a job's log and a window read first: `PASS`, `REGRESSION: ...` or `INCONCLUSIVE: ...`. */
export function outcomeLine(reports: KeyReport[]) {
  const outcome = gateOutcome(reports);
  if (outcome === 'pass') return 'PASS';
  const [first, ...more] = reasonsOf(reports);
  return `${outcome.toUpperCase()}: ${String(first)}${more.length ? `; ${more.length} more below` : ''}`;
}
