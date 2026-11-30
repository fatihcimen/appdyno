import {
  LOCALE_SETTINGS,
  SWEEP_SETTINGS,
  type A11yFinding,
  type A11yScan,
  type RuleCount,
  type SweepVariant,
} from '@appdyno/protocol';
import type { UiElement } from '../screen/elements.js';
import { compareScans, verdictKey, type LastScan } from './compare.js';
import type { Words } from './contrast.js';
import { byRank, criteriaOf, type Evaluated, type Made } from './evaluate.js';
import { findingIds } from './ids.js';
import type { OriginEvidence } from './origin.js';
import { countedCriteria } from './standards.js';
import { anchorIn, diffOf } from './sweep-rules.js';

/** What a flow's audit step takes in `settings=`: check_screen's, and the languages a flow starts its app in again. */
export const AUDIT_SETTINGS: readonly string[] = [...SWEEP_SETTINGS, ...LOCALE_SETTINGS];
/** The pseudo-language a flow is started in again for each, as `launch_app` `language` takes it. */
export const LOCALE_LANGUAGE: Record<(typeof LOCALE_SETTINGS)[number], string> = {
  rtl: 'ar-XB',
  long: 'en-XA',
};

/** A screen as a sweep read it: its scan, not yet compared with any, and the elements and window it was of. */
export type Swept = Evaluated & {
  elements: readonly UiElement[];
  /** The app's window in tap units, where the read shows it. */
  window?: { w: number; h: number } | undefined;
  /** What the device told of whose views they are beyond its read, as `evaluate` took it. */
  origin?: Omit<OriginEvidence, 'screen'> | undefined;
};

/**
 * One variant's screen: the setting it was under, and the share of the app window's pixels the setting changed, 0 to
 * 1, where two pictures of it were compared with one of the screen as it was.
 */
export type VariantSwept = Swept & { variant: SweepVariant; changed?: number | undefined };

export type SweepContext = {
  platform: A11yScan['platform'];
  app?: string | undefined;
  /** The words the platform says an element draws, as `evaluate` takes them. */
  words?: Words | undefined;
  /** The kinds asked for: a sweep rule of another kind does not run. */
  types?: readonly string[] | undefined;
  clean: (s: string) => string;
};

/** What the rules made has no id yet: one as every finding's, of its rule and anchor. */
function named(made: readonly Made[], ctx: SweepContext) {
  const fresh = made.filter((m) => m.finding.id === '');
  const ids = findingIds(
    fresh.map((m) => `${ctx.platform}|${ctx.app ?? ''}|${m.finding.rule}|${m.anchor}`),
  );
  fresh.forEach((m, k) => (m.finding.id = ids[k] ?? ''));
}

/**
 * One variant against the screen as it was, alone: the findings its own rules make and its scan's that were not there,
 * with their ids. What a flow's run in another language finds on each screen.
 */
export function variantFindings(base: Swept, v: VariantSwept, ctx: SweepContext): A11yFinding[] {
  const { made } = diffOf(
    base,
    v,
    ctx,
    new Set(countedCriteria(base.scan.standard).map((c) => c.sc)),
  );
  named(made, ctx);
  return made.map((m) => m.finding).sort(byRank);
}

/** Whether a screen is the one a scan was of: half its anchors or more still there. */
export const sameScreen = (was: readonly string[], now: readonly string[]) => {
  const here = new Set(now);
  return was.filter((a) => here.has(a)).length * 2 >= was.length;
};

/** A finding's setting as a last scan keeps it. */
const variantKey = (f: A11yFinding) => f.variant && `${f.variant.setting}=${f.variant.value}`;

/**
 * The screen as it was and each setting's, one scan: the first's findings, each setting's that were not there and those
 * its own rules made, compared once with the app's last scan; each criterion counted over all, so 1.4.4 is tested by
 * the text setting. A rule's counts are the screen's as it was, the sweep's own rules' those of their settings.
 */
export function sweepScan(
  base: Swept,
  variants: readonly VariantSwept[],
  ctx: SweepContext & { last?: LastScan | undefined },
): Evaluated {
  const standard = base.scan.standard;
  const sc = countedCriteria(standard).map((c) => c.sc);
  const S = new Set(sc);
  const diffs = variants.map((v) => diffOf(base, v, ctx, S));
  named(
    diffs.flatMap((d) => d.made),
    ctx,
  );
  const notes = new Map(diffs.flatMap((d) => [...d.notes]));
  const first: Made[] = base.scan.issues.map((f) => ({
    finding: notes.has(f.id) ? { ...f, message: `${f.message}${notes.get(f.id) ?? ''}` } : f,
    anchor: anchorIn(base, f) ?? '',
  }));
  const all = [...first, ...diffs.flatMap((d) => d.made)];
  const record: LastScan = {
    ...base.record,
    rules: Object.assign(
      {},
      base.record.rules,
      ...variants.map((v) => v.record.rules),
      Object.fromEntries(diffs.flatMap((d) => d.ran.map((r) => [r.rule.id, r.rule.version]))),
    ) as LastScan['rules'],
    variants: variants.map((v) => `${v.variant.setting}=${v.variant.value}`),
    findings: all.map(({ finding: f, anchor }) => ({
      id: f.id,
      rule: f.rule,
      anchor,
      outcome: f.outcome,
      ...(variantKey(f) && { variant: variantKey(f) }),
    })),
  };
  const against = compareScans(record, ctx.last);
  const issues = all.map(({ finding, anchor }) => {
    const { verdict: _, ...f } = finding;
    const v = against?.verdicts.get(
      verdictKey({
        id: f.id,
        rule: f.rule,
        anchor,
        ...(variantKey(f) && { variant: variantKey(f) }),
      }),
    );
    return v ? { ...f, verdict: v } : f;
  });
  issues.sort(byRank);
  const counts = new Map<string, RuleCount>();
  diffs.forEach((d) => {
    for (const { rule, targets } of d.ran) {
      const mine = d.made.filter((m) => m.finding.rule === rule.id);
      const failed = mine.filter((m) => m.finding.outcome === 'failed').length;
      const cantTell = mine.length - failed;
      const was = counts.get(rule.id);
      counts.set(rule.id, {
        rule: rule.id,
        version: rule.version,
        ran: true,
        targets: (was?.targets ?? 0) + targets,
        failed: (was?.failed ?? 0) + failed,
        cantTell: (was?.cantTell ?? 0) + cantTell,
        passed: (was?.passed ?? 0) + Math.max(0, targets - failed - cantTell),
        inapplicable: 0,
        notMeasured: 0,
      });
    }
  });
  const rules = base.scan.rules.map((r) => counts.get(r.rule) ?? r);
  const criteria = criteriaOf(sc, rules, issues);
  return {
    scan: {
      ...base.scan,
      issues,
      rules,
      criteria,
      tested: criteria.filter((c) => c.outcome !== 'untested').map((c) => c.sc),
      untested: criteria.filter((c) => c.outcome === 'untested').map((c) => c.sc),
      ...(against && { compared: against.compared }),
      truncated: base.scan.truncated || variants.some((v) => v.scan.truncated),
    },
    record,
  };
}
