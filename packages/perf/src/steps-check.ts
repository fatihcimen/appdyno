import type { Baseline, Comparison } from './compare.js';
import { byPlace, stepName, type PerfRecord, type StepKey } from './record.js';
import { median } from './stats.js';

/** A run's steps, as each of its records keeps them; none for a run that has no steps, or was kept before 1.4.0. */
export const stepsOf = (run: PerfRecord[]) => run.find((r) => r.steps)?.steps;

/** The step a kind is of: a journey's step or a wrapped command's span; none for a journey's whole or another kind. */
const keyOf = (kind: string) => /^(?:journey|wrap)\.(.+)\.\w+$/.exec(kind)?.[1];

/** A journey's own numbers, its whole and its count of steps that never settled. */
export const wholeOf = (kind: string) => kind.startsWith('journey.') && keyOf(kind) === undefined;

/** Kept by its place: a span is always kept by its name. */
const placed = (s: StepKey) => s.action !== 'span' && byPlace(s.key);

/** What a step is, as a refusal names it. */
const what = (s: StepKey) => `${s.action}${s.whole ? ' timed whole' : ''}`;

/** A step as a person finds it in the file: a step kept by its place by its line, not its number. */
const ident = (s: StepKey) => (placed(s) ? s.key.replace(/^\d+_/, '') : s.key);

const REPLACE = 'its history no longer applies; appdyno perf baseline --replace';

/** Where two lists of steps part, in words: the first step put in, taken out or changed. */
function partWords(before: StepKey[], after: StepKey[]) {
  const i = after.findIndex((s, k) => s.key !== before[k]?.key);
  const at = i < 0 ? after.length : i;
  const same = (a: StepKey[], b: StepKey[]) => a.map(ident).join('\n') === b.map(ident).join('\n');
  const step = (s: StepKey | undefined) => `step ${stepName(s?.key ?? '?')}`;
  if (after.length > before.length && same(after.slice(at + 1), before.slice(at)))
    return `${step(after[at])} inserted`;
  if (before.length > after.length && same(before.slice(at + 1), after.slice(at)))
    return `${step(before[at])} removed`;
  return `${step(after[at] ?? before[at])} changed`;
}

export type StepsCheck = {
  /** By key, why a step's history no longer applies: its action changed, or it is gone. */
  refused: Map<string, string>;
  /** By key, a step that is the same one on another line, as a renamed button is. */
  noted: Map<string, string>;
  /** Steps kept by their place moved: those are judged no more, and the flow says why once. */
  changed?: string;
  /** The same steps in the same order: the journey's whole is the same journey's. */
  same: boolean;
};

/**
 * A run's steps against its baseline's. A named step is its own wherever it moves: its action changed, or the step
 * gone, its history no longer applies. Steps kept by their place have a history only while every one of them is where
 * it was. A baseline kept before 1.4.0, or a run with no steps, is not checked.
 */
export function checkSteps(
  before: StepKey[] | undefined,
  after: StepKey[] | undefined,
): StepsCheck | undefined {
  if (!before || !after) return undefined;
  const refused = new Map<string, string>();
  const noted = new Map<string, string>();
  const now = new Map(after.filter((s) => !placed(s)).map((s) => [s.key, s]));
  for (const was of before.filter((s) => !placed(s))) {
    const is = now.get(was.key);
    if (!is)
      refused.set(
        was.key,
        `${was.action === 'span' ? 'span' : 'step'} ${was.key} is gone since the baseline: ${REPLACE}`,
      );
    else if (is.action !== was.action || is.whole !== was.whole)
      refused.set(
        was.key,
        `${was.key} was a ${what(was)} and is now a ${what(is)}: ${REPLACE}, or name the new step otherwise`,
      );
    else if (was.line !== undefined && is.line !== undefined && was.line !== is.line)
      noted.set(was.key, `target changed since the baseline, from ${was.line}`);
  }
  const keys = (l: StepKey[]) => l.map((s) => [s.key, s.action, s.whole].join(' ')).join('\n');
  const changed =
    keys(before.filter(placed)) !== keys(after.filter(placed))
      ? `the flow's steps changed since its baseline (${partWords(before, after)}); unnamed steps are compared by position. Name the steps you gate on with as=, then appdyno perf baseline --replace`
      : undefined;
  return { refused, noted, ...(changed && { changed }), same: keys(before) === keys(after) };
}

/** A comparison that has nothing to compare against, and says why. */
const anew = (c: Comparison, note: string): Comparison => {
  const { baseline: _b, shift: _s, percent: _p, floor: _f, p: _pv, ...rest } = c;
  return { ...rest, verdict: 'new', n: { ...c.n, baseline: 0 }, note };
};

/**
 * Comparisons as a run's steps leave them against its baseline's: a step whose history no longer applies is refused
 * by name, those kept by a place that moved are left out for the flow's one reason, and a journey's whole, of other
 * steps now, is new.
 */
export function bySteps(
  comparisons: Comparison[],
  baseline: Baseline | undefined,
  steps: StepKey[] | undefined,
): { comparisons: Comparison[]; changed?: string } {
  const check = checkSteps(baseline?.steps, steps);
  if (!baseline || !check) return { comparisons };
  const held = new Set(comparisons.map((c) => c.kind));
  // a kind of a step that is gone, which not every run of the baseline need have
  const gone = Object.entries(baseline.metrics).flatMap(([kind, m]): Comparison[] => {
    const why = check.refused.get(keyOf(kind) ?? '');
    if (!why || held.has(kind)) return [];
    const samples = m.runs.flatMap((r) => r.samples);
    return [
      {
        kind,
        unit: m.unit,
        verdict: 'refused',
        current: Number.NaN,
        baseline: median(samples),
        n: { current: 0, baseline: samples.length },
        note: why,
      },
    ];
  });
  const out = [...comparisons, ...gone].flatMap((c): Comparison[] => {
    if (wholeOf(c.kind))
      return check.same
        ? [c]
        : [anew(c, `the flow's steps changed since its baseline: ${REPLACE}`)];
    const key = keyOf(c.kind);
    if (key === undefined) return [c];
    if (check.changed && c.kind.startsWith('journey.') && byPlace(key)) return [];
    const why = check.refused.get(key);
    if (why) return [{ ...c, verdict: 'refused', note: why }];
    const note = check.noted.get(key);
    return [note ? { ...c, note: c.note ? `${c.note}; ${note}` : note } : c];
  });
  return { comparisons: out, ...(check.changed && { changed: check.changed }) };
}

/**
 * Why a run cannot join a baseline's runs without `--replace`: one of a wrapped command and one not, or steps whose
 * history the run would not continue. None where it can.
 */
export function cannotJoin(baseline: Baseline | undefined, run: PerfRecord[]) {
  const held = Object.values(baseline?.metrics ?? {}).flatMap((m) => m.runs);
  const wrapped = run.some((r) => r.wrapped);
  if (held.some((r) => !!r.wrapped !== wrapped))
    return wrapped
      ? 'this run is of a wrapped command and the baseline is not: keep it apart, or appdyno perf baseline --replace'
      : 'the baseline is of a wrapped command and this run is not: keep it apart, or appdyno perf baseline --replace';
  const check = checkSteps(baseline?.steps, stepsOf(run));
  return check?.changed ?? [...(check?.refused.values() ?? [])][0];
}
