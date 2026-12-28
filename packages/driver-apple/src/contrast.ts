import {
  boundText,
  elementContrast,
  elementsOf,
  familyOf,
  must,
  pictureOf,
  screenContrast,
  type UiElement,
} from '@appdyno/core';
import type { AuditResult, AuditType, NotMeasuredWhy, ResultOf, Tree } from '@appdyno/protocol';
import { TEXT_SIZES } from './manage.js';
import { iosScreen } from './platform-screen.js';

/** What the audit reads of an iOS device: Apple's own audit, then the tree and a PNG of one moment. */
export type AuditReads = {
  tree(): Promise<Tree>;
  screenshot(): Promise<{ data: Buffer }>;
  /** The screen in points, upright, by what `tree` gave of it. */
  screen(read: Tree): { w: number; h: number };
  setting(name: 'text_size' | 'color_filter'): Promise<string>;
  /** A simulator: its screenshot shows a colour filter, which an iPhone's does not. */
  virtual: boolean;
  /** The runner's audit. */
  platform(): Promise<ResultOf<'audit'>>;
};

/** What the keyboard or a bar covers over more than this share of it is not measured. */
const COVERED = 0.1;
/** What is drawn over the app's own screen: bars over its edges, an alert or a sheet over a scrim over all of it. */
const BARS = /^(NavigationBar|TabBar|Toolbar)$/;
const SCRIMS = /^(Alert|Sheet)$/;

const overlap = (a: NonNullable<UiElement['rect']>, b: NonNullable<UiElement['rect']>) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * Apple's audit, with this host's text contrast beside it (a11y-core §3.2): the runner's tree and a PNG read after it,
 * so that a device with no audit refuses before anything is read (Apple's leaves the text size as it found it).
 * Apple's contrast issue carries this host's measure of the element it names, which the rules decide by where they
 * can; each text under 7:1 is this host's own observation. A text the keyboard or a bar covers, one behind an alert's
 * or a sheet's scrim, or every one under a simulator's colour filter or one it could not read, is counted as not
 * measured; a picture that cannot be read leaves Apple's audit as it was.
 */
export async function auditWithContrast(
  device: AuditReads,
  opts: { types?: AuditType[]; maxIssues?: number },
): Promise<AuditResult> {
  const r: AuditResult = { engine: 'platform', ...(await device.platform()) };
  if (opts.types && !opts.types.includes('contrast')) return r;
  const tree = await device.tree();
  const pic = pictureOf((await device.screenshot()).data);
  if (!pic) return r;
  const els = elementsOf(tree);
  const { w, h } = device.screen(tree);
  // the picture's pixels to a point, whichever way the screen is turned
  const px = Math.max(pic.img.width, pic.img.height) / Math.max(w, h);
  // a simulator's screenshot shows its colour filter, and one not read leaves its colours unknown
  const filter = device.virtual
    ? await device.setting('color_filter').catch(() => undefined)
    : 'none';
  const o = {
    px,
    scale: 1,
    words: iosScreen.wordsDrawn,
    skip: coverOf(els, filterWhy(filter), w * h),
  };
  const own = screenContrast(els, pic, o);
  // Apple's contrast issue with this host's measure of the element at its place
  const issues = r.issues.map((i) => {
    if (i.type !== 'contrast' || !i.b || i.measured) return i;
    const [l, t, right, b] = i.b;
    const at = els.findIndex(
      ({ rect: e }) =>
        !!e &&
        Math.abs(e.x - l) <= 1 &&
        Math.abs(e.y - t) <= 1 &&
        Math.abs(e.x + e.width - right) <= 1 &&
        Math.abs(e.y + e.height - b) <= 1,
    );
    const m = at < 0 ? undefined : elementContrast(must(els[at], 'an element'), at, pic, o)?.m;
    return m && typeof m !== 'string' ? { ...i, measured: m } : i;
  });
  const all = [...issues, ...own.issues];
  // a size the device does not say takes no bound either
  const size = () => device.setting('text_size').catch(() => '');
  await boundText(all, async () => TEXT_SIZES.indexOf(await size()) < TEXT_SIZES.indexOf('large'));
  const max = opts.maxIssues ?? 50;
  return {
    ...r,
    issues: all.slice(0, max),
    truncated: r.truncated || all.length > max,
    ...(own.notMeasured.length && { notMeasured: own.notMeasured }),
    alsoRan: ['text-contrast'],
    read: { tree, traversal: [] },
  };
}

/** A colour filter as a reason no colour is measured: none where it is off. */
const filterWhy = (v: string | undefined): NotMeasuredWhy | undefined =>
  v === 'none' ? undefined : v ? 'colours-altered' : 'colours-unknown';

/**
 * Why an element is not measured, by what is over it: the keyboard or a bar over more than a tenth of it, neither
 * holding it nor held by it (the keyboard's own keys are the system's), or the scrim of an alert or a sheet it is no
 * part of. A toolbar the size of the screen, `area`, holds a page and covers nothing.
 */
function coverOf(els: UiElement[], filter: NotMeasuredWhy | undefined, area: number) {
  const { ancestors, descendants } = familyOf(els);
  const keys = new Set(iosScreen.keyboardParts?.(els) ?? []);
  const bar = (e: UiElement) =>
    BARS.test(e.type) && !!e.rect && e.rect.width * e.rect.height < area;
  const covers = els.flatMap((e, i) => ((keys.has(i) && e.rect) || bar(e) ? [i] : []));
  const scrims = els.flatMap((e, i) => (SCRIMS.test(e.type) && e.visible !== false ? [i] : []));
  return (i: number): NotMeasuredWhy | undefined => {
    if (filter) return filter;
    const box = must(els[i]?.rect, 'a rect');
    const family = new Set([i, ...ancestors(i), ...descendants(i)]);
    const over = (c: number) =>
      !family.has(c) &&
      overlap(box, must(els[c]?.rect, 'a rect')) > COVERED * box.width * box.height;
    return keys.has(i) || covers.some(over) || scrims.some((c) => !family.has(c))
      ? 'covered'
      : undefined;
  };
}
