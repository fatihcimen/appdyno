import type { NotMeasuredWhy, Observed } from '@appdyno/protocol';
import { must } from '../must.js';
import { decodePng, type Image, type PixelRect } from '../png.js';
import {
  argbOf,
  hexOf,
  linear,
  luminance,
  profileOf,
  ratioOf,
  toSrgb,
  type ColourProfile,
  type Rgb,
} from './colour.js';

/**
 * The contrast an element is drawn with, read from a screenshot (a11y-core §3.2): only measured here, never judged, as
 * `contrast-judge.ts` judges what this gives.
 */

type Seen = Extract<Observed, { kind: 'contrast' }>;

/** A picture to read colours from: its pixels and the profile its chunks give. */
export type Picture = { img: Image; profile: ColourProfile };

/** A PNG as a picture to read contrast from; null where `decodePng` reads none. */
export function pictureOf(png: Buffer): Picture | null {
  const img = decodePng(png);
  return img && { img, profile: profileOf(img.colour) };
}

/** One pixel read: linear sRGB, its luminance, its stored bytes (the bins and the distance guard), its place. */
type Px = { rgb: Rgb; y: number; bytes: [number, number, number]; at?: [number, number] };
type Read = (x: number, y: number) => Px;

const BYTE = Float64Array.from({ length: 256 }, (_, v) => linear(v / 255));

/** Each pixel as linear sRGB: a 16-bit sample whole, a Display P3 one through the matrix. */
function readerOf({ img, profile }: Picture): Read {
  const { data, wide, width, channels } = img;
  const deep = (v: number | undefined) => linear((v ?? 0) / 65535);
  return (x, y) => {
    const i = (y * width + x) * channels;
    const bytes: Px['bytes'] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    const lin: Rgb = wide
      ? [deep(wide[i]), deep(wide[i + 1]), deep(wide[i + 2])]
      : [BYTE[bytes[0]] ?? 0, BYTE[bytes[1]] ?? 0, BYTE[bytes[2]] ?? 0];
    const rgb = toSrgb(profile, lin);
    return { rgb, y: luminance(rgb), bytes, at: [x, y] };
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
function regionOf(img: Image, r: PixelRect, read: Read): Px[] | undefined {
  const { x0, y0, x1, y1 } = bounds(img, r);
  if (x1 - x0 < 4 || y1 - y0 < 4) return undefined;
  const step = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40_000)));
  const out: Px[] = [];
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) out.push(read(x, y));
  return out;
}

/** The band 2 pixels deep just inside the element's whole frame. */
function ringOf(img: Image, r: PixelRect, read: Read): Px[] {
  const { x0, y0, x1, y1 } = bounds(img, r);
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
const percentile = (v: number[], q: number) =>
  must(v.sort((a, b) => a - b)[Math.floor(q * (v.length - 1))], 'a value');

/** The text pixels' share kept as the core, the core's least, and how near the extreme a plateau's pixels stand. */
const CORE = 0.1;
const LEAST = 3;
const PLATEAU = { share: 0.05, within: 0.05 };
/** Under this share of the background's own pixels within 2 % of its luminance (and 0.05), it is of more than one. */
const UNIFORM = 0.8;
const NEAR = 0.02;
/** The region's most common colour, where the ring's is another, is the element's own fill from this share. */
const FILL = 0.5;
/** An icon's background, at least this share of its inner part: under it, it is a picture. */
const ICON_BACKGROUND = 0.4;
/** A shade beside the main ink is ink of its own where this share of its pixels stands apart from any farther. */
const ALONE = 0.5;

/** A text's or an icon's pixels against the background: the colour its core is, whether it reaches it, the ratio. */
type Ink = { fg: Px; ratio: number; plateau: boolean; low: number };

/**
 * The core of ink against its background: the tenth of its pixels farthest from the background in luminance, three at
 * least, its colour their median channel by channel. Antialiasing blends a glyph's edge toward the background, so the
 * mean of all would understate the contrast; the core does not. A plateau: a twentieth of the pixels within 5 % of the
 * farthest, which a stroke too thin to reach its colour has not. `low`: how far the core's nearest pixel stands.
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
    low: away(must(core.at(-1), 'a pixel')),
  };
}

/** How far apart two colours' directions from the background are, as a cosine: a blend toward it keeps its colour's. */
const ONE_HUE = 0.9;
const toward = (rgb: Rgb, bg: Px) => {
  const d = rgb.map((v, k) => v - (bg.rgb[k] ?? 0));
  const n = Math.hypot(...d) || 1;
  return d.map((v) => v / n);
};

const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
/** Within 2 % of the darker's luminance and 0.05: a background's own pixels, whatever its luminance. */
const near = (a: Px, b: Px) => Math.abs(a.y - b.y) <= NEAR * (Math.min(a.y, b.y) + 0.05);
const alike = (a: Px, b: Px) => near(a, b) && apart(a.bytes, b.bytes) <= 30;

/**
 * Ink beside the main one, each a tenth of all ink at least: another hue (a link, an emoji, a caret), another shade
 * whose pixels stand apart from any farther one (a second colour of text, which a blend of the main one never is), and
 * one colour on the other side of the background (white text beside a black icon).
 */
function secondsOf(ink: Px[], across: Px[], main: Ink, bg: Px, read: Read, img: Image) {
  const out: Ink[] = [];
  const enough = Math.max(LEAST, CORE * (ink.length + across.length));
  const hue = toward(main.fg.rgb, bg);
  const turned = (p: Px) =>
    toward(p.rgb, bg).reduce((s, v, k) => s + v * (hue[k] ?? 0), 0) < ONE_HUE;
  const other = ink.filter(turned);
  if (other.length >= enough) out.push(coreOf(other, bg));
  const away = (p: Px) => Math.abs(p.y - bg.y);
  const tolerance = PLATEAU.within * away(must(ink[0], 'a pixel'));
  // no pixel within 2 of it farther from the background: a blend always has its stroke beside it
  const alone = (p: Px) => {
    const [x, y] = p.at ?? [0, 0];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= img.width || ny >= img.height) continue;
        if (away(read(nx, ny)) > away(p) + tolerance) return false;
      }
    return true;
  };
  const shades = binned(ink.filter((p) => !turned(p) && away(p) < main.low * (1 - PLATEAU.within)));
  const shade = shades.find(
    (b) => b.length >= enough && b.filter(alone).length >= ALONE * b.length,
  );
  if (shade) {
    const fg = meanOf(shade);
    out.push({ fg, ratio: ratioOf(fg.y, bg.y), plateau: true, low: away(fg) });
  }
  if (across.length) out.push(coreOf(across, bg));
  return out;
}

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
 * The contrast of a text's or an icon's region against its background (steps 1 to 7). The background is the ring's most
 * common colour (2 px inside the frame), or the region's where the two agree or where the region's fills half of it, as
 * a button's inside its transparent inset. The ink is what stands at least a quarter as far from it as the farthest
 * pixel on that side, and over 30 apart in the stored bytes; one colour on the other side is ink too. Where under 80 %
 * of the rest, in the region and the ring, is that background, `bgRange` has the ratios against its 5th and 95th
 * percentile of luminance, and no second ink is looked for; else the lowest of the inks is the ratio, with the main
 * one's in `other`. Declared colours give the ratio, with what the pixels gave beside them. Why, where none is read.
 */
export function readContrast(
  pic: Picture,
  region: PixelRect,
  frame: PixelRect,
  o: { icon?: boolean; declared?: Declared } = {},
): Seen | NotMeasuredWhy {
  if (pic.profile === 'unknown') return 'colours-unknown';
  const read = readerOf(pic);
  const px = regionOf(pic.img, region, read);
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
    return 'unread';
  const ring = ringOf(pic.img, frame, read);
  const own = meanOf(modal);
  const outer = ring.length ? meanOf(must(binned(ring)[0], 'a colour')) : own;
  const fill = !alike(own, outer) && modal.length >= FILL * px.length;
  const bg = fill || alike(own, outer) ? own : outer;
  const farOn = (s: number) => px.reduce((m, p) => Math.max(m, (p.y - bg.y) * s), 0);
  const side = farOn(1) >= farOn(-1) ? 1 : -1;
  const onSide =
    (s: number, far = farOn(s)) =>
    (p: Px) =>
      far > 0 && (p.y - bg.y) * s >= 0.25 * far && apart(p.bytes, bg.bytes) > 30;
  const isInk = onSide(side);
  const ink = px.filter(isInk);
  const opposite = px.filter(onSide(-side));
  // the other side's pixels are ink where they are one colour, else the background's own shades
  const across =
    opposite.length &&
    (binned(opposite)[0]?.length ?? 0) >= Math.max(LEAST, CORE * (ink.length + opposite.length))
      ? opposite
      : [];
  const main = ink.length >= LEAST ? coreOf(ink, bg) : undefined;
  const d = o.declared;
  if (d?.colours && d.text !== undefined && d.bg !== undefined) {
    const [fg, back] = [argbOf(d.text).rgb, argbOf(d.bg).rgb];
    const seen = main && worstOf(main, ink, across, bg, read, pic.img);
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
  if (!main) return 'unread';
  const seen = {
    kind: 'contrast',
    bg: hexOf(bg.rgb),
    colours: 'pixels',
    profile: pic.profile,
  } as const;
  const size = d?.textPt !== undefined ? { textPt: d.textPt } : {};
  const inSet = new Set([...ink, ...across]);
  const plain = [
    ...px.filter((p) => !inSet.has(p)),
    ...(fill ? [] : ring.filter((p) => !isInk(p))),
  ];
  const uniform =
    !plain.length || plain.filter((p) => near(p, bg)).length >= UNIFORM * plain.length;
  if (!uniform) {
    // every pixel nearer the background than the ink's core: its own shades, and blends with it, which only widen
    const nearer = (p: Px) => Math.abs(p.y - bg.y) < main.low * (1 - PLATEAU.within);
    const ys = [...px, ...(fill ? [] : ring)].filter(nearer).map((p) => p.y);
    const ends = ys.length ? [percentile(ys, 0.05), percentile(ys, 0.95), bg.y] : [bg.y];
    const ratios = ends.map((y) => ratioOf(main.fg.y, y));
    return {
      ...seen,
      ratio: main.ratio,
      fg: hexOf(main.fg.rgb),
      bgRange: [Math.min(...ratios), Math.max(...ratios)],
      ...(!main.plateau && { lowerBound: true }),
      ...size,
    };
  }
  const worst = worstOf(main, ink, across, bg, read, pic.img);
  return {
    ...seen,
    ratio: worst.ratio,
    fg: hexOf(worst.fg.rgb),
    ...(worst !== main && { other: { ratio: main.ratio, fg: hexOf(main.fg.rgb) } }),
    ...(!worst.plateau && { lowerBound: true }),
    ...size,
  };
}

/** The lowest of the main ink and those beside it. */
const worstOf = (main: Ink, ink: Px[], across: Px[], bg: Px, read: Read, img: Image) =>
  secondsOf(ink, across, main, bg, read, img).reduce((a, s) => (s.ratio < a.ratio ? s : a), main);
