import type { AuditIssue, FindingClass } from '@appdyno/protocol';
import type { Rect, UiElement } from '../screen/elements.js';
import { hintShown, textShown } from './contrast.js';
import { judgeNonTextContrast, judgeTextContrast } from './contrast-judge.js';
import type { Judged } from './judged.js';
import { judgeTarget, type Unit } from './targets.js';

/** What a rule is given of one observation. */
export type RuleInput = {
  issue: AuditIssue;
  element?: UiElement;
  /** The element's rect in pt or dp, where one is known. */
  rect?: Rect;
  unit: Unit;
  /** The other targets on the screen, in pt or dp: not this one, nor what holds it or what it holds. */
  others: () => Rect[];
  /** How far a size given may be from the true one, as a frame in whole points is. */
  slack: number;
};

/**
 * One rule: what it decides and of what. `type`: the kind `types` asks it by, and its findings' kind. `criteria`: every
 * criterion it can decide, which it counts as tested when it ran. `source`: whose observations it reads. `waits`: why a
 * scan of the screen as it is does not run it. `targets`: the elements it applies to, counted for its passes;
 * `inapplicable`: those it is said not to apply to, as a disabled control is 1.4.3's inactive part.
 */
export type A11yRule = {
  id: string;
  version: number;
  type: string;
  criteria: readonly string[];
  class: FindingClass;
  source: 'appdyno' | 'apple-audit';
  guidance?: string;
  waits?: string;
  targets?: (e: UiElement) => boolean;
  inapplicable?: (e: UiElement) => boolean;
  judge?: (o: RuleInput) => Judged | 'passed';
};

const IMAGE = /(Image|ImageView|ImageButton|Icon)$/;
const clickable = (e: UiElement) => !!e.clickable;
const texts = (e: UiElement) => !!e.text?.trim();
const images = (e: UiElement) => IMAGE.test(e.type);
const contrastOf = (i: AuditIssue) => (i.measured?.kind === 'contrast' ? i.measured : undefined);
const heightOf = (o: RuleInput) => o.rect?.height;
const nameCriteria = (e?: UiElement) => (e && images(e) ? ['1.1.1', '4.1.2'] : ['4.1.2']);
const off = (e: UiElement) => e.enabled === false;
/** What the contrast reader measures: words it draws, of a control a person can use. */
const measuredText = (e: UiElement) => !!textShown(e) && !off(e);
const SWEEP = 'the settings sweep: check_screen settings';

/** A target, by its rect: unrounded where the driver measured it, else the frame the issue gives, whole on iOS. */
const target = (o: RuleInput, reported: boolean) => {
  const m = o.issue.measured;
  const rect =
    m?.kind === 'target' && o.rect ? { ...o.rect, width: m.width, height: m.height } : o.rect;
  if (!rect)
    return { outcome: 'cantTell', confidence: 'needs-human', message: 'no element' } as const;
  return judgeTarget(rect, { unit: o.unit, others: o.others(), slack: m ? 0 : o.slack, reported });
};

/** Apple's audit says of an element: a person decides, as its engine says no more. */
const apple =
  (criteria: string[]) =>
  (o: RuleInput): Judged => ({
    outcome: 'cantTell',
    confidence: 'needs-human',
    criteria,
    message: o.issue.message,
  });

/** The rules of this release, by the standards map's ids: the shipped checks', and those of the sweep, which waits. */
export const A11Y_RULES: readonly A11yRule[] = [
  {
    id: 'target-size',
    version: 1,
    type: 'hitRegion',
    criteria: ['2.5.8', '2.5.5'],
    class: 'wcag',
    source: 'appdyno',
    targets: clickable,
    judge: (o) => target(o, false),
  },
  {
    id: 'name',
    version: 1,
    type: 'sufficientElementDescription',
    criteria: ['1.1.1', '4.1.2'],
    class: 'wcag',
    source: 'appdyno',
    targets: (e) => clickable(e) || (images(e) && !!e.focusable),
    judge: (o) => ({
      outcome: 'failed',
      confidence: 'certain',
      criteria: nameCriteria(o.element),
      message: o.element && images(o.element) ? 'image control, no name' : 'control, no name',
    }),
  },
  {
    id: 'field-label',
    version: 1,
    type: 'sufficientElementDescription',
    criteria: ['1.3.1', '3.3.2', '4.1.2'],
    class: 'wcag',
    source: 'appdyno',
    targets: (e) => !!e.editable,
    judge: () => ({
      outcome: 'failed',
      confidence: 'certain',
      criteria: ['3.3.2', '4.1.2'],
      message: 'text field, no label or hint',
    }),
  },
  {
    id: 'text-contrast',
    version: 1,
    type: 'contrast',
    criteria: ['1.4.3', '1.4.6'],
    class: 'wcag',
    source: 'appdyno',
    targets: measuredText,
    inapplicable: (e) => !!textShown(e) && off(e),
    judge: (o) =>
      judgeTextContrast(contrastOf(o.issue), heightOf(o), !!o.element && hintShown(o.element)),
  },
  {
    id: 'nontext-contrast',
    version: 1,
    type: 'imageContrast',
    criteria: ['1.4.11'],
    class: 'wcag',
    source: 'appdyno',
    targets: (e) => images(e) && !off(e),
    inapplicable: (e) => images(e) && off(e),
    judge: (o) => judgeNonTextContrast(contrastOf(o.issue)),
  },
  {
    id: 'duplicate-name',
    version: 1,
    type: 'duplicateLabel',
    criteria: ['2.4.6'],
    class: 'wcag',
    source: 'appdyno',
    targets: clickable,
    judge: (o) => ({ outcome: 'cantTell', confidence: 'needs-human', message: o.issue.message }),
  },
  {
    id: 'text-clipped',
    version: 1,
    type: 'textClipped',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'cut at the default size',
    targets: texts,
    judge: (o) => ({ outcome: 'failed', confidence: 'certain', message: o.issue.message }),
  },
  // the sweep's (lane C): made in core from one variant against the screen as it was
  {
    id: 'clipped-at-200',
    version: 1,
    type: 'textClipped',
    criteria: ['1.4.4'],
    class: 'wcag',
    source: 'appdyno',
    waits: SWEEP,
  },
  {
    id: 'text-not-resized',
    version: 1,
    type: 'dynamicType',
    criteria: ['1.4.4'],
    class: 'wcag',
    source: 'appdyno',
    waits: SWEEP,
  },
  {
    id: 'orientation-locked',
    version: 1,
    type: 'orientation',
    criteria: ['1.3.4'],
    class: 'wcag',
    source: 'appdyno',
    waits: SWEEP,
  },
  // what only EN 301 549 11.7 and Section 508 503.2 cite: no WCAG criterion, and so no standard this release counts
  {
    id: 'contrast-pref-ignored',
    version: 1,
    type: 'setting',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'Increase Contrast changed nothing',
    waits: SWEEP,
  },
  {
    id: 'bold-pref-ignored',
    version: 1,
    type: 'setting',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'Bold Text changed nothing',
    waits: SWEEP,
  },
  {
    id: 'dark-unchanged',
    version: 1,
    type: 'setting',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'dark mode changed nothing',
    waits: SWEEP,
  },
  // Apple's audit: a platform engine's words, measured by this tool where it can
  {
    id: 'apple:contrast',
    version: 1,
    type: 'contrast',
    criteria: ['1.4.3'],
    class: 'wcag',
    source: 'apple-audit',
    targets: (e) => !!textShown(e),
    // measured by this tool too: where its own text-contrast decides, that finding says so and this is no second one
    judge: (o) => {
      const m = contrastOf(o.issue);
      const own = m && judgeTextContrast(m, heightOf(o));
      return own && (own === 'passed' || own.outcome === 'failed') ? 'passed' : apple(['1.4.3'])(o);
    },
  },
  {
    id: 'apple:hitRegion',
    version: 1,
    type: 'hitRegion',
    criteria: ['2.5.8'],
    class: 'wcag',
    source: 'apple-audit',
    targets: clickable,
    judge: (o) => target(o, true),
  },
  {
    id: 'apple:sufficientElementDescription',
    version: 1,
    type: 'sufficientElementDescription',
    criteria: ['1.1.1', '4.1.2'],
    class: 'wcag',
    source: 'apple-audit',
    targets: (e) => clickable(e) || images(e),
    // an empty label in the element's own snapshot confirms it; Apple's engine also flags labels a person may find fine
    judge: (o) =>
      o.issue.element && !o.issue.element.d
        ? {
            outcome: 'failed',
            confidence: 'likely',
            criteria: nameCriteria(o.element),
            message: o.issue.message,
          }
        : apple(nameCriteria(o.element))(o),
  },
  {
    id: 'apple:elementDetection',
    version: 1,
    type: 'elementDetection',
    criteria: ['1.3.1'],
    class: 'wcag',
    source: 'apple-audit',
    targets: () => true,
    judge: apple(['1.3.1']),
  },
  {
    id: 'apple:trait',
    version: 1,
    type: 'trait',
    criteria: ['4.1.2'],
    class: 'wcag',
    source: 'apple-audit',
    targets: clickable,
    judge: apple(['4.1.2']),
  },
  {
    id: 'apple:dynamicType',
    version: 1,
    type: 'dynamicType',
    criteria: ['1.4.4'],
    class: 'wcag',
    source: 'apple-audit',
    targets: texts,
    judge: apple(['1.4.4']),
  },
  // at the default size a cut text is no 1.4.4 failure: the sweep's text variant makes it one
  {
    id: 'apple:textClipped',
    version: 1,
    type: 'textClipped',
    criteria: [],
    class: 'bestPractice',
    source: 'apple-audit',
    guidance: 'cut at the default size',
    targets: texts,
    judge: (o) => ({ outcome: 'cantTell', confidence: 'needs-human', message: o.issue.message }),
  },
];

const byId = new Map(A11Y_RULES.map((r) => [r.id, r]));

/** A rule by its id. */
export const a11yRule = (id: string) => byId.get(id);

/**
 * The rule an observation is for: its own `rule` where that is a rule's id, else Apple's by its type, as a runner of
 * before 1.5 names it `XCUIAccessibilityAuditType.contrast`.
 */
export function a11yRuleOf(issue: AuditIssue): A11yRule | undefined {
  return (
    byId.get(issue.rule) ??
    (issue.source === 'appdyno' ? undefined : byId.get(`apple:${issue.type}`))
  );
}
