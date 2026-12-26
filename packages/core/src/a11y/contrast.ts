import type {
  AuditIssue,
  AuditResult,
  AuditType,
  NotMeasuredWhy,
  Observed,
} from '@appdyno/protocol';
import { must } from '../must.js';
import type { UiElement } from '../screen/elements.js';
import { readContrast, type Declared, type Picture } from './contrast-read.js';

/** A screen's contrast, element by element, by `readContrast`: what is read of each, and what is counted unread. */

type Seen = Extract<Observed, { kind: 'contrast' }>;

/** The words a platform's element draws, where they are not what `textShown` takes: none for a control's value. */
export type Words = (e: UiElement) => string | undefined;

/**
 * The words an element draws, where they are text to read: the platform's `words` where it gives them, else its own
 * text, a static text's label, or a field's hint.
 */
export const textShown = (e: UiElement, words?: Words) =>
  words
    ? words(e)
    : e.text?.trim() ||
      (e.type === 'StaticText' ? e.label?.trim() : undefined) ||
      (e.editable ? e.placeholder?.trim() : undefined) ||
      undefined;
/** A field that shows its hint: no words of its own. */
export const hintShown = (e: UiElement) =>
  !!e.editable && !e.text?.trim() && !!e.placeholder?.trim();

/** What a text and an icon are observed under: 1.4.6's 7:1, the highest a rule judges by, and 1.4.11's 3:1. */
const TEXT_UNDER = 7;
const ICON_UNDER = 3;
/** The least a text is read at (dp or pt), and the sizes an icon is: a larger image is a picture. */
const TEXT_LEAST = { width: 16, height: 8 };
const ICON_SIZE = [12, 96] as const;
const ICON = /(ImageView|ImageButton)$/;

/** An issue of an element, as the checks give one: its box in tap units and what names it. */
export function issueOf(
  e: UiElement,
  type: AuditType,
  rule: string,
  message: string,
  measured?: Observed,
): AuditIssue {
  const r = must(e.rect, 'a rect');
  // a field with no label of its own is named by its hint, as a read names it
  const named = e.label || (e.editable ? e.placeholder : undefined);
  return {
    type,
    rule,
    message,
    source: 'appdyno',
    ...(measured && { measured }),
    b: [r.x, r.y, r.x + r.width, r.y + r.height],
    element: {
      c: e.type,
      ...(e.identifier && { id: e.identifier }),
      ...(named && { d: named }),
      ...(e.text && { t: e.text }),
    },
  };
}

/** What was not measured, by rule and why. */
export type NotMeasured = NonNullable<AuditResult['notMeasured']>;

/** How a screen's contrast is read: its picture's pixels to a tap unit, and tap units to a pt or dp. */
export type ScreenContrast = {
  px: number;
  scale: number;
  words?: Words;
  /** Why the tree says an element is not measured: cut by an edge, covered by what is drawn over it. */
  skip?: (i: number) => NotMeasuredWhy | undefined;
  declared?: (i: number) => Declared | undefined;
  /** Icons too, against 1.4.11. */
  icons?: boolean;
};

const lowest = (m: Seen) =>
  Math.min(m.ratio, m.bgRange?.[0] ?? m.ratio, m.pixels?.ratio ?? m.ratio);

/**
 * What the reader reads an element as: a text, an icon that is tapped or named, 12 to 96 pt or dp, or nothing where it
 * is neither, hidden, skipped by a screen reader, or disabled (its rule counts it inapplicable). The contrast rules
 * count their targets by this, so that what is not read is never a pass.
 */
export function contrastKind(
  e: UiElement,
  o: { scale: number; words?: Words | undefined },
): 'text' | 'icon' | undefined {
  const r = e.rect;
  if (!r || r.width <= 0 || r.height <= 0 || e.visible === false || e.notImportant)
    return undefined;
  if (e.enabled === false) return undefined;
  if (textShown(e, o.words)) return 'text';
  const size = (n: number) => n / o.scale;
  return ICON.test(e.type) &&
    (!!e.clickable || !!(e.label || e.text)?.trim()) &&
    Math.min(size(r.width), size(r.height)) >= ICON_SIZE[0] &&
    Math.max(size(r.width), size(r.height)) <= ICON_SIZE[1]
    ? 'icon'
    : undefined;
}

/**
 * One element's contrast, as a screen's is read (`contrastKind`): a text from the middle half of its height, 6 pt or
 * dp in from its sides (a button's transparent inset is no colour of it); an icon from its inner 70 %. Why, where it
 * could not be read.
 */
export function elementContrast(
  e: UiElement,
  i: number,
  pic: Picture,
  o: ScreenContrast,
): { text: boolean; m: Seen | NotMeasuredWhy } | undefined {
  const kind = contrastKind(e, o);
  const r = e.rect;
  if (!r || !kind || (kind === 'icon' && !o.icons)) return undefined;
  const text = kind === 'text';
  const size = (n: number) => n / o.scale;
  const frame = { x: r.x * o.px, y: r.y * o.px, w: r.width * o.px, h: r.height * o.px };
  const { width, height } = pic.img;
  const why =
    o.skip?.(i) ??
    (frame.x >= width || frame.y >= height || frame.x + frame.w <= 0 || frame.y + frame.h <= 0
      ? 'off-screen'
      : text && (size(r.width) < TEXT_LEAST.width || size(r.height) < TEXT_LEAST.height)
        ? 'too-small'
        : undefined);
  if (why) return { text, m: why };
  const inset = text ? (6 * o.scale * o.px) / frame.w : 0.15;
  const region = {
    x: frame.x + inset * frame.w,
    y: frame.y + (text ? 0.25 : 0.15) * frame.h,
    w: (1 - 2 * inset) * frame.w,
    h: (text ? 0.5 : 0.7) * frame.h,
  };
  const declared = o.declared?.(i);
  return {
    text,
    m: readContrast(pic, region, frame, { icon: !text, ...(declared && { declared }) }),
  };
}

/**
 * Each text's and icon's contrast on a screen (`elementContrast`), observed where it is under the highest bar a rule
 * judges by, with what was not measured counted by rule and why: each element the rules count is one or the other, or
 * a pass.
 */
export function screenContrast(
  els: readonly UiElement[],
  pic: Picture,
  o: ScreenContrast,
): { issues: AuditIssue[]; notMeasured: NotMeasured } {
  const issues: AuditIssue[] = [];
  const counts = new Map<string, NotMeasured[number]>();
  els.forEach((e, i) => {
    const read = elementContrast(e, i, pic, o);
    if (!read) return;
    const [type, rule] = read.text
      ? (['contrast', 'text-contrast'] as const)
      : (['imageContrast', 'nontext-contrast'] as const);
    const { m } = read;
    if (typeof m === 'string') {
      const c = counts.get(`${rule} ${m}`) ?? { rule, why: m, count: 0 };
      c.count++;
      counts.set(`${rule} ${m}`, c);
    } else if (lowest(m) < (read.text ? TEXT_UNDER : ICON_UNDER))
      issues.push(issueOf(e, type, rule, read.text ? 'text contrast' : 'icon contrast', m));
  });
  return { issues, notMeasured: [...counts.values()] };
}

/**
 * Where a frame would bound a text's size, the device's text set under its default makes it draw smaller than it was
 * delivered: then no frame bounds it. `smaller` is read only where an observation could take the bound.
 */
export async function boundText(issues: readonly AuditIssue[], smaller: () => Promise<boolean>) {
  const open = issues.flatMap((i) =>
    i.type === 'contrast' && i.measured?.kind === 'contrast' && i.measured.textPt === undefined
      ? [i.measured]
      : [],
  );
  if (open.length && (await smaller())) for (const m of open) m.textSize = 'unknown';
}
