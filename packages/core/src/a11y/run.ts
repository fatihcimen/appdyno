import { A11yFinding, A11yScan, LOCALE_SETTINGS, Standard } from '@appdyno/protocol';
import { z } from 'zod';
import { standardName } from './standards.js';
import { NOT_CONFORMANCE } from './summary.js';

/** A finding as a tool's data lists it: what the run's record keeps of each. */
export const RunFinding = A11yFinding.pick({
  id: true,
  type: true,
  rule: true,
  message: true,
  label: true,
  outcome: true,
  confidence: true,
  class: true,
  criteria: true,
  advisory: true,
  guidance: true,
  key: true,
  fix: true,
  variant: true,
  baseline: true,
});
export type RunFinding = z.infer<typeof RunFinding>;

/** What an `audit` step's `gate=` counts: the failed WCAG findings that are certain, the likely ones too, or every finding. */
export const AuditGate = z.enum(['certain', 'likely', 'all']);
export type AuditGate = z.infer<typeof AuditGate>;

/**
 * Whether a finding counts against an audit step's `max=`: `all` every one, `certain` the failed WCAG ones that are,
 * `likely` those too; against a baseline, only one neither in it nor waived.
 */
export const passesGate = (
  gate: string,
  f: { outcome?: string; confidence?: string; class?: string; baseline?: string },
) =>
  (f.baseline ?? 'new') === 'new' &&
  (gate === 'all' ||
    (f.class === 'wcag' &&
      f.outcome === 'failed' &&
      (f.confidence === 'certain' || (gate === 'likely' && f.confidence === 'likely'))));

/** One audit of a flow's run: the step it was of, the screen, and what it found, as `check_screen`'s data has it. */
export const RunAudit = z.object({
  /** The audit step's line, and its file where a flow it runs holds it. */
  line: z.number().int(),
  file: z.string().optional(),
  /** Under an `audit each` line: the line of the step that led to this new screen. */
  after: z.number().int().optional(),
  /** The screen's layout digest: one screen audited at two steps is one screen. */
  screen: z.string(),
  ms: z.number(),
  /** The gate its step held it to, `certain` where the step names none: none for an audit that fails no step. */
  gate: AuditGate.optional(),
  standard: Standard,
  issues: z.array(RunFinding),
  sweep: A11yScan.shape.sweep,
  /** What its baseline file said of it. */
  baseline: A11yScan.shape.baseline,
});
export type RunAudit = z.infer<typeof RunAudit>;

/** A finding as a run keeps it: what the tool's data lists of it. */
export const runFindingOf = (f: A11yFinding): RunFinding => ({
  id: f.id,
  type: f.type,
  rule: f.rule,
  message: f.message,
  outcome: f.outcome,
  confidence: f.confidence,
  class: f.class,
  criteria: f.criteria,
  ...(f.label && { label: f.label }),
  ...(f.guidance && { guidance: f.guidance }),
  ...(f.key && { key: f.key }),
  ...(f.variant && { variant: f.variant }),
  ...(f.advisory && { advisory: f.advisory }),
  ...(f.fix && { fix: f.fix }),
  ...(f.baseline && { baseline: f.baseline }),
});

/** A scan as a run keeps it, at the step and screen it was of. */
export const runAuditOf = (
  scan: Pick<A11yScan, 'standard' | 'issues' | 'sweep' | 'baseline'>,
  at: Omit<RunAudit, 'standard' | 'issues' | 'sweep' | 'baseline'>,
): RunAudit => ({
  ...at,
  standard: scan.standard,
  issues: scan.issues.map(runFindingOf),
  ...(scan.sweep && { sweep: scan.sweep }),
  ...(scan.baseline && { baseline: scan.baseline }),
});

/** A finding across a run: on how many screens, and at which audit lines, as `file:line` where a file is named. */
export type RunFound = RunFinding & { screens: number; at: string[] };

/** A run's audits as `a11y.json` keeps them. */
export type RunA11y = ReturnType<typeof a11yOfRun>;

/**
 * A run's audits as `a11y.json` keeps them: every audit, each finding once by its id and setting with the screens and
 * lines it was seen at, new against a baseline where one audit found it so, what the run's baseline files said, and the
 * verdict line, which counts the WCAG findings and is never a conformance result.
 */
export function a11yOfRun(audits: readonly RunAudit[]) {
  const by = new Map<string, { f: RunFinding; screens: Set<string>; at: Set<string> }>();
  for (const a of audits)
    for (const f of a.issues) {
      const k = `${f.id} ${f.variant ? `${f.variant.setting}=${f.variant.value}` : ''}`;
      const seen = by.get(k) ?? { f, screens: new Set(), at: new Set() };
      if (f.baseline === 'new') seen.f = { ...seen.f, baseline: 'new' };
      seen.screens.add(a.screen);
      seen.at.add(a.file ? `${a.file}:${String(a.line)}` : String(a.line));
      by.set(k, seen);
    }
  const findings: RunFound[] = [...by.values()].map(({ f, screens, at }) => ({
    ...f,
    screens: screens.size,
    at: [...at],
  }));
  const wcag = findings.filter((f) => f.class === 'wcag');
  const failed = wcag.filter((f) => f.outcome === 'failed');
  const certain = failed.filter((f) => f.confidence === 'certain').length;
  const screens = new Set(audits.map((a) => a.screen)).size;
  const files = audits.flatMap((a) => (a.baseline ? [a.baseline] : []));
  const states = (s: RunFinding['baseline']) => findings.filter((f) => f.baseline === s).length;
  const baseline = files.length
    ? {
        files: [...new Set(files.map((b) => b.file))],
        new: states('new'),
        known: states('known'),
        waived: states('waived'),
        fixed: [...new Set(files.flatMap((b) => b.fixed))],
        expired: [...new Set(files.flatMap((b) => b.expired))],
      }
    : undefined;
  const standards = [...new Set(audits.map((a) => a.standard))].map(standardName).join(', ');
  // each language the flow ran in again: whether it did, else why not, as its audits all say
  const again = new Map<string, string>();
  for (const r of audits.flatMap((a) => a.sweep?.ran ?? []))
    if (
      (LOCALE_SETTINGS as readonly string[]).includes(r.setting) &&
      !again.get(r.setting)?.includes(' not ')
    )
      again.set(
        r.setting,
        `${r.setting} ${r.value} ${r.outcome === 'failed' || r.outcome === 'not-set' ? `not run again (${r.why ?? r.outcome})` : 'run again'}`,
      );
  const verdict = [
    `accessibility: ${String(failed.length)} failed (${String(certain)} certain), ${String(wcag.length - failed.length)} for a person, over ${String(screens)} screen${screens === 1 ? '' : 's'}`,
    ...(baseline
      ? [
          `against ${baseline.files.join(', ')}: new ${String(baseline.new)}, known ${String(baseline.known)}, waived ${String(baseline.waived)}`,
        ]
      : []),
    ...again.values(),
    standards,
    NOT_CONFORMANCE.toLowerCase().replace(/\.$/, ''),
  ].join('; ');
  return { verdict, screens, findings, ...(baseline && { baseline }), audits };
}
