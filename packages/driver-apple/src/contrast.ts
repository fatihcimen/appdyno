import {
  boundText,
  elementContrast,
  elementsOf,
  must,
  pictureOf,
  screenContrast,
  type UiElement,
} from '@appdyno/core';
import type { AuditResult, AuditType, ResultOf, Tree } from '@appdyno/protocol';
import { TEXT_SIZES } from './manage.js';

/** What the audit reads of an iOS device: Apple's own audit, then the tree and a PNG of one moment. */
export type AuditReads = {
  tree(): Promise<Tree>;
  screenshot(): Promise<{ data: Buffer }>;
  /** The screen in points, as the hello gives it upright. */
  screen(): { w: number; h: number };
  setting(name: 'text_size' | 'color_filter'): Promise<string>;
  /** A simulator: its screenshot shows a colour filter, which an iPhone's does not. */
  virtual: boolean;
  /** The runner's audit. */
  platform(): Promise<ResultOf<'audit'>>;
};

/** What the keyboard covers over more than this share of it is not measured. */
const COVERED = 0.1;

const overlap = (a: NonNullable<UiElement['rect']>, b: NonNullable<UiElement['rect']>) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * Apple's audit, with this host's text contrast beside it (a11y-core §3.2): the runner's tree and a PNG read after it,
 * so that a device with no audit refuses before anything is read (Apple's leaves the text size as it found it).
 * Apple's contrast issue carries this host's measure of the element it names, which the rules decide by where they
 * can; each text under 7:1 is this host's own observation. A text the keyboard covers, or every one under a
 * simulator's colour filter, is counted as not measured; a picture that cannot be read leaves Apple's audit as it was.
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
  const { w, h } = device.screen();
  // the picture's pixels to a point, whichever way the screen is turned
  const px = Math.max(pic.img.width, pic.img.height) / Math.max(w, h);
  const keys = els.flatMap((e) => (e.type === 'Keyboard' && e.rect ? [e.rect] : []));
  const read = (name: 'text_size' | 'color_filter') => device.setting(name).catch(() => '');
  const filtered = device.virtual && !['none', ''].includes(await read('color_filter'));
  const o = {
    px,
    scale: 1,
    skip: (i: number) => {
      const box = must(els[i]?.rect, 'a rect');
      const under = keys.some((k) => overlap(box, k) > COVERED * box.width * box.height);
      return filtered ? ('colours-altered' as const) : under ? ('covered' as const) : undefined;
    },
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
  await boundText(
    all,
    async () => TEXT_SIZES.indexOf(await read('text_size')) < TEXT_SIZES.indexOf('large'),
  );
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
