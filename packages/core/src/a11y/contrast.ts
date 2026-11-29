import type {
  AuditIssue,
  AuditResult,
  AuditType,
  NotMeasuredWhy,
  Observed,
} from '@appdyno/protocol';
import { must } from '../must.js';
import { decodePng, type Image, type PixelRect } from '../png.js';
import type { UiElement } from '../screen/elements.js';
import {
  argbOf,
  hexOf,
  linear,
  luminance,
  profileOf,
  ratioOf,
  toSrgb,
  type Profile,
  type Rgb,
} from './colour.js';

/**
 * The contrast an element is drawn with, read from a screenshot (a11y-core §3.2): only measured here, never judged, as
 * `contrast-judge.ts` judges what this gives.
 */

type Seen = Extract<Observed, { kind: 'contrast' }>;

/** A picture to read colours from: its pixels and the profile its chunks give. */
export type Picture = { img: Image; profile: Profile };

/** A PNG as a picture to read contrast from; null where `decodePng` reads none. */
export function pictureOf(png: Buffer): Picture | null {
  const img = decodePng(png);
  return img && { img, profile: profileOf(img.colour) };
}

/** One pixel read: linear sRGB, its luminance, and its stored bytes, which the bins and the distance guard take. */
type Px = { rgb: Rgb; y: number; bytes: [number, number, number] };

const BYTE = Float64Array.from({ length: 256 }, (_, v) => linear(v / 255));

/** Each pixel as linear sRGB: a 16-bit sample whole, a Display P3 one through the matrix. */
function readerOf({ img, profile }: Picture) {
  const { data, wide, width, channels } = img;
  const deep = (v: number | undefined) => linear((v ?? 0) / 65535);
  return (x: number, y: number): Px => {
    const i = (y * width + x) * channels;
    const bytes: Px['bytes'] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    const lin: Rgb = wide
      ? [deep(wide[i]), deep(wide[i + 1]), deep(wide[i + 2])]
      : [BYTE[bytes[0]] ?? 0, BYTE[bytes[1]] ?? 0, BYTE[bytes[2]] ?? 0];
    const rgb = toSrgb(profile, lin);
    return { rgb, y: luminance(rgb), bytes };
  };
}

/** The rect cut to the picture, in whole pixels. */
const bounds = (img: Image, r: PixelRect) => ({
  x0: Math.max(0, Math.round(r.x)),
  y0: Math.max(0, Math.round(r.y)),
  x1: Math.min(img.width, Math.round(r.x + r.w)),
  y1: Math.min(img.height, Math.round(r.y + r.h)),
});

/** A rect's pixels, about 40,000 at most; none where it is under 4 pixels a side in the picture. */
function regionOf(pic: Picture, r: PixelRect): Px[] | undefined {
  const { x0, y0, x1, y1 } = bounds(pic.img, r);
  if (x1 - x0 < 4 || y1 - y0 < 4) return undefined;
  const step = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40_000)));
  const read = readerOf(pic);
  const out: Px[] = [];
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) out.push(read(x, y));
  return out;
}

/** The band 2 pixels deep just inside the element's whole frame. */
function ringOf(pic: Picture, r: PixelRect): Px[] {
  const { x0, y0, x1, y1 } = bounds(pic.img, r);
  const read = readerOf(pic);
  const out: Px[] = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (x < x0 + 2 || x >= x1 - 2 || y < y0 + 2 || y >= y1 - 2) out.push(read(x, y));
  return out;
}

/** Pixels by colour, 5 bits a channel: a solid colour stays in one bin. */
function binned(px: readonly Px[]) {
  const bins = new Map<number, Px[]>();
  for (const p of px) {
    const [r, g, b] = p.bytes;
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const list = bins.get(k);
    if (list) list.push(p);
    else bins.set(k, [p]);
  }
  return [...bins.values()].sort((a, b) => b.length - a.length);
}

const meanOf = (px: readonly Px[]): Px => {
  const n = px.length || 1;
  const sum = (at: (p: Px) => number) => px.reduce((s, p) => s + at(p), 0) / n;
  const rgb: Rgb = [sum((p) => p.rgb[0]), sum((p) => p.rgb[1]), sum((p) => p.rgb[2])];
  return {
    rgb,
    y: luminance(rgb),
    bytes: [sum((p) => p.bytes[0]), sum((p) => p.bytes[1]), sum((p) => p.bytes[2])],
  };
};

const median = (v: number[]) => must(v.sort((a, b) => a - b)[v.length >> 1], 'a value');

/** The text pixels' share kept as the core, the core's least, and how near the extreme a plateau's pixels stand. */
const CORE = 0.1;
const LEAST = 3;
const PLATEAU = { share: 0.05, within: 0.05 };
/** Under this share of the background's own pixels within 0.02 of its luminance, it is of more than one colour. */
const UNIFORM = 0.8;
const NEAR = 0.02;
/** A background colour of the ring, where it is of more than one: at least this share of it. */
const BACKGROUND_SHARE = 0.1;
/** An icon's background, at least this share of its inner part: under it, it is a picture. */
const ICON_BACKGROUND = 0.4;

/** A text's or an icon's pixels against the background: the colour its core is, whether it reaches it, the ratio. */
type Ink = { fg: Px; ratio: number; plateau: boolean };

/**
 * The core of ink against its background: the tenth of its pixels farthest from the background in luminance, three at
 * least, its colour their median channel by channel. Antialiasing blends a glyph's edge toward the background, so the
 * mean of all would understate the contrast; the core does not. A plateau: a twentieth of the pixels within 5 % of the
 * farthest, which a stroke too thin to reach its colour has not.
 */
function coreOf(ink: Px[], bg: Px): Ink {
  const away = (p: Px) => Math.abs(p.y - bg.y);
  ink.sort((a, b) => away(b) - away(a));
  const core = ink.slice(0, Math.max(LEAST, Math.ceil(CORE * ink.length)));
  const rgb = [0, 1, 2].map((k) => median(core.map((p) => p.rgb[k] ?? 0))) as Rgb;
  const extreme = away(must(ink[0], 'a pixel'));
  const top = ink.filter((p) => away(p) >= extreme * (1 - PLATEAU.within)).length;
  const fg = { rgb, y: luminance(rgb), bytes: must(core[0], 'a pixel').bytes };
  return {
    fg,
    ratio: ratioOf(fg.y, bg.y),
    plateau: top >= Math.max(LEAST, PLATEAU.share * ink.length),
  };
}

/** How far apart two colours' directions from the background are, as a cosine: a blend toward it keeps its colour's. */
const ONE_HUE = 0.9;
const toward = (rgb: Rgb, bg: Px) => {
  const d = rgb.map((v, k) => v - (bg.rgb[k] ?? 0));
  const n = Math.hypot(...d) || 1;
  return d.map((v) => v / n);
};

/**
 * The ink's contrast: its core's, or where a tenth of it is of another hue, as a link in a sentence or an emoji, that
 * part's too, and the lower of the two. A blend of the core's colour toward the background keeps the core's hue.
 */
function inkOf(ink: Px[], bg: Px): Ink | undefined {
  if (ink.length < LEAST) return undefined;
  const main = coreOf(ink, bg);
  const hue = toward(main.fg.rgb, bg);
  const other = ink.filter(
    (p) => toward(p.rgb, bg).reduce((s, v, k) => s + v * (hue[k] ?? 0), 0) < ONE_HUE,
  );
  if (other.length < Math.max(LEAST, CORE * ink.length)) return main;
  const second = coreOf(other, bg);
  return second.ratio < main.ratio ? second : main;
}

const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

/** What the app declared of an element's colours, as colour ints `0xAARRGGBB`, and its size in pt or dp. */
export type Declared = {
  textPt?: number;
  text?: number;
  bg?: number;
  /** `declared`: the element's own background; `declared-text`: an ancestor's, with nothing drawn between. */
  colours?: 'declared' | 'declared-text';
};

/** A shade of pure black over the whole region: a secure window's picture, which shows nothing of it. */
const black = (px: readonly Px[]) => px.every((p) => p.bytes[0] + p.bytes[1] + p.bytes[2] === 0);

/**
 * The contrast of a text's or an icon's region against its background (steps 1 to 7): the background is the region's
 * most common colour, the ink the pixels on the farthest's side of it, at least a quarter as far in luminance and over
 * 30 apart in the stored bytes. Where under 80 % of the rest is that background, it is of more than one colour, and
 * `bgRange` has the ratios against the darkest and the lightest of the ring's colours of 10 % or more. Declared colours
 * give the ratio, with what the pixels gave beside them. None where no ink is seen; why, where it could not be read.
 */
export function readContrast(
  pic: Picture,
  region: PixelRect,
  frame: PixelRect,
  o: { icon?: boolean; declared?: Declared } = {},
): Seen | NotMeasuredWhy | undefined {
  const px = regionOf(pic, region);
  if (!px) return 'too-small';
  if (black(px)) return 'secure';
  const bins = binned(px);
  const modal = must(bins[0], 'a colour');
  // a photo is no icon: too many colours of note, or none that is most of it
  if (
    o.icon &&
    (modal.length < ICON_BACKGROUND * px.length ||
      bins.filter((b) => b.length >= px.length * 0.01).length > 8)
  )
    return undefined;
  const bg = meanOf(modal);
  // the ink is on the side of the background its farthest pixel is: the other side's are the background's own shades
  const extreme = px.reduce((a, p) => (Math.abs(p.y - bg.y) > Math.abs(a.y - bg.y) ? p : a), bg);
  const side = Math.sign(extreme.y - bg.y);
  const far = Math.abs(extreme.y - bg.y);
  const isInk = (p: Px) => (p.y - bg.y) * side >= 0.25 * far && apart(p.bytes, bg.bytes) > 30;
  const ink = px.filter(isInk);
  const seen = far > 0 ? inkOf(ink, bg) : undefined;
  const d = o.declared;
  if (d?.colours && d.text !== undefined && d.bg !== undefined) {
    const [fg, back] = [argbOf(d.text).rgb, argbOf(d.bg).rgb];
    return {
      kind: 'contrast',
      ratio: ratioOf(luminance(fg), luminance(back)),
      fg: hexOf(fg),
      bg: hexOf(back),
      colours: d.colours,
      profile: pic.profile,
      ...(seen && { pixels: { ratio: seen.ratio, bg: hexOf(bg.rgb) } }),
      ...(d.textPt !== undefined && { textPt: d.textPt }),
    };
  }
  if (!seen) return undefined;
  const rest = px.length - ink.length;
  const plain = px.filter((p) => !isInk(p) && Math.abs(p.y - bg.y) <= NEAR).length;
  const range = rest > 0 && plain / rest < UNIFORM ? rangeOf(pic, frame, bg, seen) : undefined;
  return {
    kind: 'contrast',
    ratio: seen.ratio,
    fg: hexOf(seen.fg.rgb),
    bg: hexOf(bg.rgb),
    colours: 'pixels',
    profile: pic.profile,
    ...(range && { bgRange: range }),
    ...(!seen.plateau && { lowerBound: true }),
    ...(d?.textPt !== undefined && { textPt: d.textPt }),
  };
}

/** The ink's ratios against the darkest and the lightest of the background's colours: the ring's, and the region's. */
function rangeOf(pic: Picture, frame: PixelRect, bg: Px, seen: Ink): [number, number] {
  const ring = ringOf(pic, frame);
  const ys = [
    bg.y,
    ...binned(ring)
      .filter((b) => b.length >= BACKGROUND_SHARE * ring.length)
      .map((b) => meanOf(b).y),
  ];
  const ratios = ys.map((y) => ratioOf(seen.fg.y, y));
  return [Math.min(...ratios), Math.max(...ratios)];
}

/** The words an element draws, where they are text to read: its own text, a static text's label, or a field's hint. */
export const textShown = (e: UiElement) =>
  e.text?.trim() ||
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
  /** Why the tree says an element is not measured: cut by an edge, covered by what is drawn over it. */
  skip?: (i: number) => NotMeasuredWhy | undefined;
  declared?: (i: number) => Declared | undefined;
  /** Icons too, against 1.4.11. */
  icons?: boolean;
};

const lowest = (m: Seen) =>
  Math.min(m.ratio, m.bgRange?.[0] ?? m.ratio, m.pixels?.ratio ?? m.ratio);

/**
 * One element's contrast, as a screen's is read: a text from the middle half of its height, 6 pt or dp in from its
 * sides (a button's transparent inset is no colour of it); an icon that is tapped or named, 12 to 96 pt or dp, from
 * its inner 70 %. None where it is neither, or disabled (its rule counts it inapplicable) or hidden; why, where it
 * could not be read.
 */
export function elementContrast(
  e: UiElement,
  i: number,
  pic: Picture,
  o: ScreenContrast,
): { text: boolean; m: Seen | NotMeasuredWhy | undefined } | undefined {
  const r = e.rect;
  if (
    !r ||
    r.width <= 0 ||
    r.height <= 0 ||
    e.visible === false ||
    e.notImportant ||
    e.enabled === false
  )
    return undefined;
  const size = (n: number) => n / o.scale;
  const text = !!textShown(e);
  const icon =
    !text &&
    !!o.icons &&
    ICON.test(e.type) &&
    (!!e.clickable || !!(e.label || e.text)?.trim()) &&
    Math.min(size(r.width), size(r.height)) >= ICON_SIZE[0] &&
    Math.max(size(r.width), size(r.height)) <= ICON_SIZE[1];
  if (!text && !icon) return undefined;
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
  return { text, m: readContrast(pic, region, frame, { icon, ...(declared && { declared }) }) };
}

/**
 * Each text's and icon's contrast on a screen (`elementContrast`), observed where it is under the highest bar a rule
 * judges by, with what was not measured counted by rule and why.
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
    } else if (m && lowest(m) < (read.text ? TEXT_UNDER : ICON_UNDER))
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
