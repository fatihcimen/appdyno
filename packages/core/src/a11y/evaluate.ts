import type {
  A11yFinding,
  A11yScan,
  ActOutcome,
  AuditIssue,
  AuditResult,
  NotMeasuredWhy,
  Origin,
  RuleCount,
  Standard,
  SweepVariant,
} from '@appdyno/protocol';
import { familyOf, type Rect, type UiElement } from '../screen/elements.js';
import { compareScans, verdictKey, type LastScan } from './compare.js';
import type { Words } from './contrast.js';
import { fixOf } from './fix.js';
import { anchorsOf, elementKeyOf, findingIds } from './ids.js';
import { inSentence } from './inline.js';
import type { Judged } from './judged.js';
import { drawnOf, originOf, toolkitsOf, type OriginEvidence } from './origin.js';
import { A11Y_RULES, a11yRuleOf, type A11yRule } from './rules.js';
import { countedCriteria, DEFAULT_STANDARD, isAAA } from './standards.js';
import type { SizeUnit } from './targets.js';

export type EvaluateContext = {
  platform: A11yScan['platform'];
  device: A11yScan['device'];
  /** pt or dp: the unit sizes are judged in. */
  unit: SizeUnit;
  /** Tap units in one pt or dp: Android's density over 160, 1 on iOS, whose taps are in points. */
  scale: number;
  /** The words the platform says an element draws, where they are not its text: none for a control's value. */
  words?: Words;
  /** The screen the audit was of, as `elementsOf` reads it: its elements anchor the findings and count the targets. */
  elements: readonly UiElement[];
  standard?: Standard;
  app?: A11yScan['app'];
  /** The kinds asked for; absent: every kind. */
  types?: readonly string[];
  settings?: Record<string, string>;
  /** ISO time; now where not given. */
  at?: string;
  /** The setting the screen was under, for the sweep. */
  variant?: SweepVariant;
  /** The app's last scan on this device, to compare with. */
  last?: LastScan;
  /** What may show of words the screen holds: a secret's are hidden. */
  clean?: (s: string) => string;
  /** What the device told of whose views they are beyond its read, as `originEvidence` gives it. */
  origin?: Omit<OriginEvidence, 'screen'>;
};

/**
 * The unit a device's sizes are judged in, its tap units in one (Android's taps are pixels, iOS's points), and the
 * words its elements draw where the platform says.
 */
export function sizeUnitOf(d: {
  platformScreen: { sizeUnit: SizeUnit; wordsDrawn?: Words };
  hello?: { screen: { density: number } } | undefined;
}) {
  const { sizeUnit: unit, wordsDrawn } = d.platformScreen;
  return {
    unit,
    scale: unit === 'dp' ? (d.hello?.screen.density ?? 160) / 160 : 1,
    ...(wordsDrawn && { words: wordsDrawn }),
  };
}

/** A scan, and what to keep of it for the next one to compare with. */
export type Evaluated = { scan: A11yScan; record: LastScan };

const rectOf = ([l, t, r, b]: readonly number[]): Rect => ({
  x: l ?? 0,
  y: t ?? 0,
  width: (r ?? 0) - (l ?? 0),
  height: (b ?? 0) - (t ?? 0),
});
const near = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) <= 1 &&
  Math.abs(a.y - b.y) <= 1 &&
  Math.abs(a.width - b.width) <= 1 &&
  Math.abs(a.height - b.height) <= 1;
const shown = (e: UiElement): e is UiElement & { rect: Rect } =>
  e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;

/**
 * The element an issue is of: the one at its rect, of its kind where two are, and of its words where those are alike, as
 * a browser's view around a footnote's link is. None where the issue gives no place or no element is there: a finding is
 * never put on a container that only holds its place.
 */
export function elementFor(issue: AuditIssue, els: readonly UiElement[]): number | undefined {
  if (!issue.b) return undefined;
  const r = rectOf(issue.b);
  const at = els.flatMap((e, i) => (e.rect && near(e.rect, r) ? [i] : []));
  const { c, t, d } = issue.element ?? {};
  const alike = at.filter((i) => els[i]?.type === c);
  const says = (i: number) => (t ? els[i]?.text === t : !!d && els[i]?.label === d);
  return alike.find(says) ?? alike[0] ?? at[0];
}

/**
 * Where a judgement stands under the standard: the criteria it counts, and the AAA ones it does not as advice. A WCAG
 * finding with no criterion the standard counts is the platform's where the rule names its guidance, else none.
 */
export function placed(out: Judged, rule: A11yRule, S: ReadonlySet<string>) {
  const named = [...new Set([...(out.criteria ?? rule.criteria), ...(out.advisory ?? [])])];
  const criteria = named.filter((sc) => S.has(sc));
  const advisory = named.filter((sc) => !S.has(sc) && isAAA(sc));
  const cls = out.class ?? rule.class;
  const guidance = out.guidance ?? rule.guidance;
  if (criteria.length) return { class: 'wcag' as const, criteria, advisory, guidance };
  if (cls === 'wcag' && !guidance) return undefined;
  return { class: cls === 'wcag' ? ('platform' as const) : cls, criteria, advisory, guidance };
}

/** The order a person reads them in: failed before for a person, certain before likely, WCAG before the rest. */
const RANK = { wcag: 0, platform: 1, bestPractice: 2 } as const;
const SURE = { certain: 0, likely: 1, 'needs-human': 2 } as const;
const rank = (f: A11yFinding) =>
  RANK[f.class] * 10 + (f.outcome === 'failed' ? 0 : 5) + SURE[f.confidence];
/** Findings in the order a person reads them. */
export const byRank = (a: A11yFinding, b: A11yFinding) => rank(a) - rank(b);

/** A finding, and the anchor it is kept by. */
export type Made = { finding: A11yFinding; anchor: string };

/**
 * A rule's judgement as a finding of its element, placed under the standard `S`: none where the standard counts none of
 * its criteria and the rule names no guidance. Its id is given after, with the scan's others.
 */
export function findingOf(
  rule: A11yRule,
  out: Judged,
  o: {
    S: ReadonlySet<string>;
    anchor: string;
    element?: UiElement | undefined;
    /** The issue it was made of; one a sweep's rule made itself has its place and element, and the rule's kind. */
    issue?: Pick<AuditIssue, 'b' | 'element'> & { type?: AuditIssue['type'] };
    rect?: Rect | undefined;
    variant?: SweepVariant | undefined;
    clean: (s: string) => string;
    /** Whose API the element is set through; where that is not known, the platform's two toolkits are the fix's. */
    origin: Origin;
    platform: A11yScan['platform'];
  },
): Made | undefined {
  const where = placed(out, rule, o.S);
  if (!where) return undefined;
  const { issue, element: e, clean } = o;
  const named = issue?.element?.d ?? issue?.element?.t;
  const key = e && elementKeyOf(e, o.anchor, clean);
  const fix = fixOf(rule.id, o.origin, key, toolkitsOf(o.platform, e?.identifier));
  const finding: A11yFinding = {
    type: issue?.type ?? rule.type,
    rule: rule.id,
    message: clean(
      issue && !issue.b && !issue.element ? `${out.message}, no element` : out.message,
    ),
    ...(named && { label: clean(named) }),
    ...(o.rect && { rect: o.rect }),
    ...(issue?.element && { element: cleanElement(issue.element, clean) }),
    id: '',
    outcome: out.outcome,
    confidence: out.outcome === 'cantTell' ? 'needs-human' : out.confidence,
    class: where.class,
    criteria: where.criteria,
    ...(where.advisory.length && { advisory: where.advisory }),
    ...(where.class !== 'wcag' && where.guidance && { guidance: where.guidance }),
    ...(key && { key }),
    ...(out.measured && { measured: out.measured }),
    ...(out.readings && { readings: out.readings }),
    ...(out.exceptions && { exceptions: out.exceptions }),
    origin: o.origin,
    ...(fix && { fix }),
    source: rule.source,
    ...(o.variant && { variant: o.variant }),
  };
  return { finding, anchor: o.anchor };
}

/** Each issue as its rule judges it, with the anchor it is kept by. */
function judgeAll(r: AuditResult, ctx: EvaluateContext, S: ReadonlySet<string>): Made[] {
  const els = ctx.elements;
  const anchors = anchorsOf(els);
  const { ancestors, descendants } = familyOf(els);
  const clean = ctx.clean ?? ((s: string) => s);
  const drawn = drawnOf(els, ctx.platform, ctx.origin);
  const inUnit = (t: Rect): Rect => ({
    x: t.x / ctx.scale,
    y: t.y / ctx.scale,
    width: t.width / ctx.scale,
    height: t.height / ctx.scale,
  });
  const others = (i: number | undefined) => () => {
    const family = new Set(i === undefined ? [] : [i, ...ancestors(i), ...descendants(i)]);
    const own = i === undefined ? undefined : els[i]?.rect;
    return els.flatMap((e, k) =>
      shown(e) && e.clickable && !family.has(k) && !(own && near(own, e.rect))
        ? [inUnit(e.rect)]
        : [],
    );
  };
  return r.issues.flatMap((issue): Made[] => {
    const rule = a11yRuleOf(issue);
    // a kind not asked for is no finding, as its rule says it did not run
    if (!rule?.judge || rule.waits || (ctx.types && !ctx.types.includes(rule.type))) return [];
    const i = elementFor(issue, els);
    const e = i === undefined ? undefined : els[i];
    const tap = issue.b ? rectOf(issue.b) : e?.rect;
    const out = rule.judge({
      issue,
      ...(e && { element: e }),
      ...(tap && { rect: inUnit(tap) }),
      unit: ctx.unit,
      others: others(i),
      inSentence: () => i !== undefined && inSentence(els, i),
      slack: 1 / ctx.scale,
    });
    if (out === 'passed') return [];
    const anchor = i === undefined ? `none:${rule.id}` : (anchors[i] ?? '');
    const m = findingOf(rule, out, {
      S,
      anchor,
      element: e,
      issue,
      rect: tap,
      variant: ctx.variant,
      clean,
      origin: originOf(els, i, ancestors, ctx.platform, drawn),
      platform: ctx.platform,
    });
    return m ? [m] : [];
  });
}

const cleanElement = (el: NonNullable<AuditIssue['element']>, clean: (s: string) => string) => ({
  ...el,
  ...(el.d !== undefined && { d: clean(el.d) }),
  ...(el.t !== undefined && { t: clean(el.t) }),
});

/** How many of a rule's targets the checks counted as not measured. */
const unmeasured = (r: AuditResult, rule: string) =>
  (r.notMeasured ?? []).filter((n) => n.rule === rule).reduce((sum, n) => sum + n.count, 0);

/** What the checks of the rules that ran could not measure, by why: an element two rules skip counts for each. */
function notMeasuredOf(r: AuditResult, rules: readonly RuleCount[]) {
  const by = new Map<NotMeasuredWhy, number>();
  for (const n of r.notMeasured ?? [])
    if (rules.some((x) => x.ran && x.rule === n.rule))
      by.set(n.why, (by.get(n.why) ?? 0) + n.count);
  return [...by].map(([why, count]) => ({ why, count }));
}

/** What each rule of the engine that ran did, and each of the host's beside it: run or not and why, and its counts. */
function ruleCounts(
  r: AuditResult,
  ctx: EvaluateContext,
  findings: readonly A11yFinding[],
): RuleCount[] {
  const source = r.engine === 'platform' ? 'apple-audit' : 'appdyno';
  const asked = (type: string) => !ctx.types || ctx.types.includes(type);
  const of = (rule: A11yRule) =>
    rule.source === source || !!rule.waits || !!r.alsoRan?.includes(rule.id);
  return A11Y_RULES.filter(of).map((rule) => {
    const ran = !rule.waits && !!rule.judge && asked(rule.type);
    const mine = findings.filter((f) => f.rule === rule.id);
    const failed = mine.filter((f) => f.outcome === 'failed').length;
    const cantTell = mine.length - failed;
    const by = { scale: ctx.scale, words: ctx.words };
    const count = (applies?: (e: UiElement, c: typeof by) => boolean) =>
      ran && applies ? ctx.elements.filter((e) => shown(e) && applies(e, by)).length : 0;
    const targets = count(rule.targets);
    // an audit the device stopped at its limit dropped observations: what it did not name is not known to pass
    const rest = Math.max(0, targets - failed - cantTell);
    const unseen = Math.min(rest, unmeasured(r, rule.id));
    return {
      rule: rule.id,
      version: rule.version,
      ran,
      ...(!ran && { why: rule.waits ?? 'not asked for' }),
      targets,
      failed,
      cantTell,
      passed: r.truncated ? 0 : rest - unseen,
      inapplicable: count(rule.inapplicable),
      notMeasured: r.truncated ? rest : unseen,
    };
  });
}

/**
 * Each criterion the standard counts, by ACT's outcomes: failed where a WCAG finding failed it, cantTell where one is a
 * person's, passed where a rule for it ran on elements it applies to (no failure found; more testing is needed), but
 * cantTell where the audit stopped at its limit before naming them all, inapplicable where its rules ran on none, else
 * untested.
 */
export function criteriaOf(
  sc: readonly string[],
  rules: readonly RuleCount[],
  findings: readonly A11yFinding[],
) {
  return sc.map((c): { sc: string; outcome: ActOutcome } => {
    const fs = findings.filter((f) => f.class === 'wcag' && f.criteria.includes(c));
    if (fs.some((f) => f.outcome === 'failed')) return { sc: c, outcome: 'failed' };
    if (fs.length) return { sc: c, outcome: 'cantTell' };
    const ran = rules.filter(
      (r) => r.ran && A11Y_RULES.find((x) => x.id === r.rule)?.criteria.includes(c),
    );
    if (!ran.length) return { sc: c, outcome: 'untested' };
    if (!ran.some((r) => r.targets > 0)) return { sc: c, outcome: 'inapplicable' };
    return { sc: c, outcome: ran.some((r) => r.notMeasured > 0) ? 'cantTell' : 'passed' };
  });
}

/**
 * One scan from an audit's observations: each judged by its rule, placed under the standard, given its id and compared
 * with the app's last scan; with every criterion's outcome and what was not tested. Pure: nothing is read or written.
 */
export function evaluate(r: AuditResult, ctx: EvaluateContext): Evaluated {
  const standard = ctx.standard ?? DEFAULT_STANDARD;
  const sc = countedCriteria(standard).map((c) => c.sc);
  const made = judgeAll(r, ctx, new Set(sc));
  const ids = findingIds(
    made.map((m) => `${ctx.platform}|${ctx.app?.id ?? ''}|${m.finding.rule}|${m.anchor}`),
  );
  made.forEach((m, k) => (m.finding.id = ids[k] ?? ''));
  const rules = ruleCounts(
    r,
    ctx,
    made.map((m) => m.finding),
  );
  const at = ctx.at ?? new Date().toISOString();
  const variant = ctx.variant && `${ctx.variant.setting}=${ctx.variant.value}`;
  const record: LastScan = {
    at,
    standard,
    rules: Object.fromEntries(rules.filter((x) => x.ran).map((x) => [x.rule, x.version])),
    anchors: anchorsOf(ctx.elements),
    variants: variant ? [variant] : [],
    findings: made.map(({ finding: f, anchor }) => ({
      id: f.id,
      rule: f.rule,
      anchor,
      outcome: f.outcome,
      ...(variant && { variant }),
    })),
  };
  const against = compareScans(record, ctx.last);
  for (const { finding: f, anchor } of made) {
    const v = against?.verdicts.get(
      verdictKey({ id: f.id, rule: f.rule, anchor, ...(variant && { variant }) }),
    );
    if (v) f.verdict = v;
  }
  const issues = made.map((m) => m.finding).sort(byRank);
  const criteria = criteriaOf(sc, rules, issues);
  return {
    scan: {
      standard,
      platform: ctx.platform,
      device: ctx.device,
      ...(ctx.app && { app: ctx.app }),
      at,
      settings: ctx.settings ?? {},
      issues,
      rules,
      criteria,
      tested: criteria.filter((c) => c.outcome !== 'untested').map((c) => c.sc),
      untested: criteria.filter((c) => c.outcome === 'untested').map((c) => c.sc),
      notMeasured: notMeasuredOf(r, rules),
      ...(against && { compared: against.compared }),
      truncated: r.truncated,
      elapsedMs: r.elapsedMs,
    },
    record,
  };
}
