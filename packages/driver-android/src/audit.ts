import {
  DeviceError,
  type AuditIssue,
  type Observed,
  type AuditResult,
  type AuditType,
  type Hello,
  type ResultOf,
  type TextClip,
  type Tree,
} from '@appdyno/protocol';
import { decodePng, elementsOf, familyOf, must, type Image, type UiElement } from '@appdyno/core';

/**
 * Android's accessibility checks, computed on the host from the agent's tree, a screenshot and the
 * characters each text node does not show (`a11y.read`). iOS has the platform's own audit (the runner's
 * `audit`); these checks are named after its types where they check the same thing.
 */

type Rgb = [number, number, number];
/** WCAG 2.2's relative luminance (0.04045, as its note 2 says since May 2021) and contrast ratio. */
const lum = ([r, g, b]: Rgb) => {
  const lin = (v: number) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
export const contrastRatio = (a: Rgb, b: Rgb) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const hex = (c: Rgb) =>
  `#${c
    .map((v) => Math.round(v).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;

/**
 * The colours of a rect (image pixels): the dominant one (the background, its share), the far end of
 * the others from it (the glyph or icon core; anti-aliasing blends sit between) and how many are
 * common. 5-bit bins per channel: a solid colour stays in one.
 */
function sample(img: Image, r: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.max(0, Math.round(r.x));
  const y0 = Math.max(0, Math.round(r.y));
  const x1 = Math.min(img.width, Math.round(r.x + r.w));
  const y1 = Math.min(img.height, Math.round(r.y + r.h));
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const step = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40_000)));
  const bins = new Map<number, { n: number; s: Rgb }>();
  let total = 0;
  for (let y = y0; y < y1; y += step)
    for (let x = x0; x < x1; x += step) {
      const i = (y * img.width + x) * img.channels;
      const px: Rgb = [
        must(img.data[i], 'a byte'),
        must(img.data[i + 1], 'a byte'),
        must(img.data[i + 2], 'a byte'),
      ];
      const k = ((px[0] >> 3) << 10) | ((px[1] >> 3) << 5) | (px[2] >> 3);
      const b = bins.get(k) ?? { n: 0, s: [0, 0, 0] };
      b.n++;
      b.s[0] += px[0];
      b.s[1] += px[1];
      b.s[2] += px[2];
      bins.set(k, b);
      total++;
    }
  const list = [...bins.values()]
    .map((b) => ({ share: b.n / total, rgb: b.s.map((v) => v / b.n) as Rgb }))
    .sort((a, b) => b.share - a.share);
  const bg = must(list[0], 'a colour');
  const dist = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const fg = list
    .filter((b) => b.share >= 0.005 && dist(b.rgb, bg.rgb) > 30)
    .sort((a, b) => dist(b.rgb, bg.rgb) - dist(a.rgb, bg.rgb))[0];
  return { bg, fg, colours: list.filter((b) => b.share >= 0.01).length };
}

/**
 * What is observed, for the host's rules to judge: a target under Android's own 48 dp, a text under 7:1 (WCAG 1.4.6, the
 * highest bar a rule has), an icon under 3:1 (1.4.11). No rule judges more than these.
 */
const TARGET_DP = 48;
const TEXT_UNDER = 7;
const ICON_UNDER = 3;
/** A clean sample: its background covers this share and few colours are common (no photo). */
const CLEAN_TEXT = 0.5;
const CLEAN_ICON = 0.4;
const MAX_COMMON = 8;
/** An icon is checked between these sizes (dp): larger images are pictures. */
const ICON_DP = [12, 96] as const;

const IMAGE = /(ImageView|ImageButton)$/;
type Rect = NonNullable<UiElement['rect']>;

/** The types these checks report: the rest of the audit's are the iOS platform's alone. */
const CHECKED = [
  'hitRegion',
  'sufficientElementDescription',
  'contrast',
  'imageContrast',
  'textClipped',
  'duplicateLabel',
] as const satisfies readonly AuditType[];
type Checked = (typeof CHECKED)[number];

/** A type asked for that nothing here checks is said, as iOS says its own: no issue of it found would read as none there. */
export function refuseUnchecked(types: readonly AuditType[] | undefined) {
  const lacking = types?.find((t) => !(CHECKED as readonly AuditType[]).includes(t));
  if (lacking)
    throw new DeviceError('UNSUPPORTED', `the Android accessibility checks have no ${lacking}`);
}

/**
 * The Android checks of one screen. `scale`: px per dp (density dpi / 160). `clips`: `a11y.read`'s
 * hidden characters per tree node. Elements cut by the window or by a scrolling container's edge are not
 * measured (a list item scrolled half away is not small, its text not clipped).
 */
export function auditAndroid(
  tree: Tree,
  img: Image | null,
  o: {
    scale: number;
    clips?: TextClip[];
    types?: AuditType[];
    maxIssues?: number;
    startedAt?: number;
  },
): AuditResult {
  refuseUnchecked(o.types);
  const els = elementsOf(tree);
  const byRef = new Map(els.map((e, i) => [e.ref, i] as const));
  const { ancestors, descendants } = familyOf(els);
  const win = els.find((e) => e.parent === undefined && e.rect?.x === 0 && e.rect.y === 0)?.rect;
  const el = (i: number) => must(els[i], 'an element');
  const shown = (e: UiElement): e is UiElement & { rect: Rect } =>
    e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;
  const own = (e: UiElement) => (e.label || e.text || '').trim();
  const spoken = (i: number) =>
    [own(el(i)), ...descendants(i).map((d) => own(el(d)))].filter(Boolean).join(' ');
  const touches = (r: Rect, a: Rect) =>
    Math.abs(r.x - a.x) <= 1 ||
    Math.abs(r.y - a.y) <= 1 ||
    Math.abs(r.x + r.width - a.x - a.width) <= 1 ||
    Math.abs(r.y + r.height - a.y - a.height) <= 1;
  /** At the window's edge or a scrolling container's: possibly cut there. */
  const cut = (i: number) => {
    const r = must(el(i).rect, 'a rect');
    return (
      (!!win && touches(r, win)) ||
      ancestors(i).some((a) => {
        const { scrollable, rect } = el(a);
        return scrollable && rect && touches(r, rect);
      })
    );
  };
  const dp = (px: number) => px / o.scale;

  const issues: AuditIssue[] = [];
  const add = (i: number, type: Checked, rule: string, message: string, measured?: Observed) => {
    const e = el(i);
    const r = must(e.rect, 'a rect');
    // a field with no label of its own is named by its hint, as a read names it
    const named = e.label || (e.editable ? e.placeholder : undefined);
    issues.push({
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
    });
  };

  const clickable = (e: UiElement) => !!e.clickable;
  els.forEach((e, i) => {
    if (!shown(e) || e.notImportant) return;
    const r = e.rect;
    const parent = e.parent !== undefined ? els[e.parent] : undefined;
    const twin =
      !!parent &&
      clickable(parent) &&
      parent.rect?.x === r.x &&
      parent.rect.y === r.y &&
      parent.rect.width === r.width &&
      parent.rect.height === r.height;
    const image = IMAGE.test(e.type);

    // touch target
    if (clickable(e) && !twin && Math.min(dp(r.width), dp(r.height)) < TARGET_DP && !cut(i))
      add(i, 'hitRegion', 'target-size', 'touch target', {
        kind: 'target',
        width: dp(r.width),
        height: dp(r.height),
        unit: 'dp',
        hit: 'view-bounds',
      });

    // a name a screen reader can say
    const actionable = clickable(e) || e.editable || (image && e.focusable);
    if (actionable && !twin && !spoken(i) && !(e.editable && e.placeholder))
      add(
        i,
        'sufficientElementDescription',
        e.editable ? 'field-label' : 'name',
        e.editable
          ? 'text field without a label or hint'
          : image
            ? 'image control without a content description'
            : 'clickable element without any text or content description',
      );

    if (!img) return;
    /** The rect less `fx`/`fy` of its size on each side: a button's transparent inset is no colour of it. */
    const inner = (fx: number, fy: number) => ({
      x: r.x + fx * r.width,
      y: r.y + fy * r.height,
      w: (1 - 2 * fx) * r.width,
      h: (1 - 2 * fy) * r.height,
    });
    // text against its background: the middle half of its height (the lines), 6 dp in from the sides
    if (e.text?.trim() && dp(r.width) >= 16 && dp(r.height) >= 8) {
      const s = sample(img, inner((6 * o.scale) / r.width, 0.25));
      if (s?.fg && s.bg.share >= CLEAN_TEXT && s.colours <= MAX_COMMON) {
        const ratio = contrastRatio(s.fg.rgb, s.bg.rgb);
        if (ratio < TEXT_UNDER)
          add(i, 'contrast', 'text-contrast', 'text contrast', {
            kind: 'contrast',
            ratio,
            fg: hex(s.fg.rgb),
            bg: hex(s.bg.rgb),
            colours: 'pixels',
          });
      }
    }
    // an icon that is not decoration (it is tapped or named) against what is around it
    const [lo, hi] = ICON_DP;
    if (
      image &&
      (clickable(e) || own(e)) &&
      Math.min(dp(r.width), dp(r.height)) >= lo &&
      Math.max(dp(r.width), dp(r.height)) <= hi
    ) {
      const s = sample(img, inner(0.15, 0.15));
      if (s?.fg && s.bg.share >= CLEAN_ICON && s.colours <= MAX_COMMON) {
        const ratio = contrastRatio(s.fg.rgb, s.bg.rgb);
        if (ratio < ICON_UNDER)
          add(i, 'imageContrast', 'nontext-contrast', 'icon contrast', {
            kind: 'contrast',
            ratio,
            fg: hex(s.fg.rgb),
            bg: hex(s.bg.rgb),
            colours: 'pixels',
          });
      }
    }
  });

  // text the screen does not show whole (cut by its frame or ellipsized)
  for (const c of o.clips ?? []) {
    const i = byRef.get(`n${c.n}`);
    if (i === undefined || c.hidden === 0 || !shown(el(i)) || cut(i)) continue;
    add(i, 'textClipped', 'text-clipped', `${c.hidden} of ${c.chars} characters are not shown`, {
      kind: 'clip',
      chars: c.chars,
      hidden: c.hidden,
    });
  }

  // controls a screen reader announces alike (the outermost of nested clickables)
  const groups = new Map<string, number[]>();
  els.forEach((e, i) => {
    if (!shown(e) || !clickable(e) || e.notImportant || ancestors(i).some((a) => clickable(el(a))))
      return;
    const name = spoken(i).toLocaleLowerCase();
    if (name) groups.set(name, [...(groups.get(name) ?? []), i]);
  });
  for (const [name, list] of groups)
    if (list.length > 1)
      add(
        must(list[0], 'a control'),
        'duplicateLabel',
        'duplicate-name',
        `${list.length} controls are read as "${name}"`,
      );

  const { types } = o;
  const asked = types ? issues.filter((i) => types.includes(i.type)) : issues;
  const max = o.maxIssues ?? 50;
  return {
    engine: 'rules',
    issues: asked.slice(0, max),
    truncated: asked.length > max,
    elapsedMs: o.startedAt === undefined ? 0 : Date.now() - o.startedAt,
  };
}

/** What an audit reads of the device, in this order: its hello, the agent's `a11y.read` and a PNG screenshot. */
export type AuditReads = {
  open(): Promise<Hello>;
  read(): Promise<ResultOf<'a11y.read'>>;
  screenshot(): Promise<{ data: Buffer }>;
};

/**
 * The screen's accessibility issues (docs/reference/protocol.md "Accessibility audit"): the host's checks of a
 * tree read, a PNG screenshot and the characters each text does not show.
 */
export async function auditScreen(
  device: AuditReads,
  opts: { types?: AuditType[]; maxIssues?: number },
): Promise<AuditResult> {
  refuseUnchecked(opts.types);
  const startedAt = Date.now();
  const hello = await device.open();
  const { tree, clips, traversal } = await device.read();
  const shot = await device.screenshot();
  const img = decodePng(shot.data);
  // contrast is read from the picture: none to read is no contrast found
  if (!img && (!opts.types || opts.types.some((t) => t === 'contrast' || t === 'imageContrast')))
    throw new DeviceError(
      'INTERNAL',
      'the screenshot could not be decoded, so contrast could not be checked',
      'audit again, or name the types without contrast and imageContrast',
    );
  const r = auditAndroid(tree, img, {
    scale: hello.screen.density / 160,
    clips,
    ...(opts.types && { types: opts.types }),
    ...(opts.maxIssues && { maxIssues: opts.maxIssues }),
    startedAt,
  });
  return { ...r, read: { tree, traversal } };
}
