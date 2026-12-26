import type { AuditIssue, FindingClass } from '@appdyno/protocol';
import type { Rect, UiElement } from '../screen/elements.js';
import { contrastKind, hintShown, textShown, type Words } from './contrast.js';
import { judgeNonTextContrast, judgeTextContrast } from './contrast-judge.js';
import type { Judged } from './judged.js';
import { judgeTarget, ofSentence, TARGET_MIN, type SizeUnit } from './targets.js';

/** What a rule is given of one observation. */
export type RuleInput = {
  issue: AuditIssue;
  element?: UiElement;
  /** The element's rect in pt or dp, where one is known. */
  rect?: Rect;
  unit: SizeUnit;
  /** The other targets on the screen, in pt or dp: not this one, nor what holds it or what it holds. */
  others: () => Rect[];
  /** Whether the tree shows it to be a link in a sentence. */
  inSentence: () => boolean;
  /** How far a size given may be from the true one, as a frame in whole points is. */
  slack: number;
};

/** What a rule's targets are read by: tap units in a pt or dp, and the words the platform says an element draws. */
export type TargetContext = { scale: number; words?: Words | undefined };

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
  targets?: (e: UiElement, c: TargetContext) => boolean;
  inapplicable?: (e: UiElement, c: TargetContext) => boolean;
  judge?: (o: RuleInput) => Judged | 'passed';
};

const IMAGE = /(Image|ImageView|ImageButton|Icon)$/;
const clickable = (e: UiElement) => !!e.clickable;
const texts = (e: UiElement) => !!e.text?.trim();
const images = (e: UiElement) => IMAGE.test(e.type);
const contrastOf = (i: AuditIssue) => (i.measured?.kind === 'contrast' ? i.measured : undefined);
// a frame given in whole points may be a point short of the text's own height
const heightOf = (o: RuleInput) => (o.rect ? o.rect.height + o.slack : undefined);
const nameCriteria = (e?: UiElement) => (e && images(e) ? ['1.1.1', '4.1.2'] : ['4.1.2']);
const off = (e: UiElement) => e.enabled === false;
/** What the contrast reader reads an element as, and as what it would were the element enabled. */
const read = (kind: 'text' | 'icon') => (e: UiElement, c: TargetContext) =>
  contrastKind(e, c) === kind;
const readOff = (kind: 'text' | 'icon') => (e: UiElement, c: TargetContext) =>
  off(e) && contrastKind({ ...e, enabled: true }, c) === kind;
const SWEEP = 'the settings sweep: check_screen settings';
/** What each rule of the sweep's text at 200 % is, beside its id and kind. */
const AT_200 = {
  version: 1,
  criteria: ['1.4.4'],
  class: 'wcag',
  source: 'appdyno',
  waits: SWEEP,
} satisfies Partial<A11yRule>;
const LOCALE = "a flow's audit settings=rtl,long";

/**
 * A target, by its rect: unrounded where the driver measured it, else the frame the issue gives, whole on iOS. A size
 * measured with no place is judged where it is 24 or over, as only a smaller one's spacing needs where it is. One with
 * neither is a person's, in the check's own words: the finding adds that it names no element, where it names none.
 */
const target = (o: RuleInput, reported: boolean) => {
  const m = o.issue.measured;
  const size = m?.kind === 'target' ? { width: m.width, height: m.height } : undefined;
  const rect = o.rect
    ? { ...o.rect, ...size }
    : size && Math.min(size.width, size.height) >= TARGET_MIN && { x: 0, y: 0, ...size };
  if (!rect)
    return { outcome: 'cantTell', confidence: 'needs-human', message: o.issue.message } as const;
  const out = judgeTarget(rect, {
    unit: o.unit,
    others: o.others(),
    slack: m ? 0 : o.slack,
    reported,
  });
  return out !== 'passed' && o.inSentence() ? ofSentence(out) : out;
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
    targets: read('text'),
    inapplicable: readOff('text'),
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
    targets: read('icon'),
    inapplicable: readOff('icon'),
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
  // the sweep's: made in core from one variant against the screen as it was
  { id: 'clipped-at-200', type: 'textClipped', ...AT_200 },
  { id: 'text-not-resized', type: 'dynamicType', ...AT_200 },
  // 1.4.4 asks for no loss of content or functionality, beyond a text cut
  { id: 'lost-at-200', type: 'dynamicType', ...AT_200 },
  { id: 'overlap-at-200', type: 'dynamicType', ...AT_200 },
  {
    id: 'orientation-locked',
    version: 1,
    type: 'orientation',
    criteria: ['1.3.4'],
    class: 'wcag',
    source: 'appdyno',
    waits: SWEEP,
  },
  // a flow's own, in another language: localisation, not WCAG
  {
    id: 'layout-not-mirrored',
    version: 1,
    type: 'setting',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'not mirrored right to left (localisation)',
    waits: LOCALE,
  },
  {
    id: 'clipped-long-text',
    version: 1,
    type: 'textClipped',
    criteria: [],
    class: 'bestPractice',
    source: 'appdyno',
    guidance: 'cut in long pseudo-text (localisation)',
    waits: LOCALE,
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
    targets: (e, c) => !!textShown(e, c.words),
    // measured by this tool too: where its own text-contrast fails it, that finding says so and this is no second one
    judge: (o) => {
      const m = contrastOf(o.issue);
      const own = m && judgeTextContrast(m, heightOf(o));
      const failed =
        own && own !== 'passed' && own.outcome === 'failed' && own.criteria?.includes('1.4.3');
      return failed ? 'passed' : apple(['1.4.3'])(o);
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
    // Apple's engine names a sentence's own texts too: one the tree gives no tap is a target only if a person says so
    judge: (o) => {
      const out = target(o, true);
      if (out === 'passed' || !o.element || clickable(o.element)) return out;
      return { ...out, outcome: 'cantTell', confidence: 'needs-human' };
    },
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
