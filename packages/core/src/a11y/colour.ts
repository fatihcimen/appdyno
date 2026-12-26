import type { PngColour } from '../png.js';

/** Linear RGB, each 0 to 1 in its gamut: a colour converted from a wider one may stand outside, under 0 or over 1. */
export type Rgb = [number, number, number];

/**
 * What a picture's colours are, by its chunks: a profile this tool reads, `untagged` (taken as sRGB, as WCAG 2.2's
 * relative luminance, note 3, says to), or `unknown`, one it does not read, whose pixels give no ratio.
 */
export type ColourProfile = 'sRGB' | 'Display P3' | 'untagged' | 'unknown';

/** WCAG 2.2's sRGB transfer, with 0.04045 as its note 2 has it since May 2021: Display P3 has the same. */
export const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);

/** WCAG's relative luminance of linear sRGB, by its own coefficients: an sRGB picture meets no matrix on the way. */
export const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The relative luminance of a colour written `#RRGGBB`, in sRGB. */
export const luminanceOfHex = (hex: string) =>
  luminance([1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255)) as Rgb);

/** WCAG's contrast ratio of two luminances, the whole double. */
export const ratioOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Linear Display P3 to linear sRGB: M_sRGB⁻¹ · M_P3 of the published primaries, both of D65, so nothing is adapted.
 * Not the profile's own colorants, whose Y is of D50.
 */
export const P3_TO_SRGB = [
  [1.2249401762805598, -0.2249401762805598, 0],
  [-0.04205695470968816, 1.0420569547096883, 0],
  [-0.019637554590334436, -0.07863604555063179, 1.0982736001409663],
] as const;

/** A linear colour of the picture's profile as linear sRGB, never clipped: one out of sRGB's gamut stays out. */
export function toSrgb(profile: ColourProfile, c: Rgb): Rgb {
  if (profile !== 'Display P3') return c;
  const [r, g, b] = c;
  return P3_TO_SRGB.map(([x, y, z]) => x * r + y * g + z * b) as Rgb;
}

/** `#RRGGBB` of a linear sRGB colour, clamped to the gamut for a person to read, never for a ratio. */
export const hexOf = (c: Rgb) =>
  `#${c
    .map((l) =>
      Math.round(255 * encoded(Math.min(1, Math.max(0, l))))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;

/** A colour int as an app declares it, `0xAARRGGBB`: its colour as linear sRGB, and its alpha, 0 to 255. */
export const argbOf = (c: number) => ({
  rgb: [16, 8, 0].map((s) => linear(((c >>> s) & 255) / 255)) as Rgb,
  alpha: c >>> 24,
});

type Curve = { para: number[] } | { table: number[] };
/** A matrix/TRC profile: its colorants, red, green and blue, each XYZ adapted to D50, and its three curves. */
export type IccMatrix = { colorants: Rgb[]; curves: Curve[] };

const s15 = (b: Buffer, at: number) => b.readInt32BE(at) / 65536;

const xyzOf = (t: Buffer | undefined) =>
  t && t.length >= 20 && t.toString('latin1', 0, 4) === 'XYZ '
    ? ([8, 12, 16].map((at) => s15(t, at)) as Rgb)
    : undefined;

/** A `para` curve's numbers, by its function type's count, or a `curv` table, 0 to 1. */
function curveOf(t: Buffer | undefined): Curve | undefined {
  if (!t || t.length < 12) return undefined;
  const type = t.toString('latin1', 0, 4);
  if (type === 'para') {
    const count = [1, 3, 4, 5, 7][t.readUInt16BE(8)];
    if (count === undefined || t.length < 12 + 4 * count) return undefined;
    return { para: Array.from({ length: count }, (_, k) => s15(t, 12 + 4 * k)) };
  }
  if (type !== 'curv') return undefined;
  const count = t.readUInt32BE(8);
  if (t.length < 12 + 2 * count) return undefined;
  return { table: Array.from({ length: count }, (_, k) => t.readUInt16BE(12 + 2 * k) / 65535) };
}

/** The colorants and curves of an RGB matrix/TRC ICC profile; none for any other, a LUT profile among them. */
export function readIcc(icc: Buffer): IccMatrix | undefined {
  if (icc.length < 132 || icc.toString('latin1', 16, 20) !== 'RGB ') return undefined;
  const tags = new Map<string, Buffer>();
  const n = icc.readUInt32BE(128);
  for (let k = 0; k < n && 144 + 12 * k <= icc.length; k++) {
    const at = 132 + 12 * k;
    const [off, size] = [icc.readUInt32BE(at + 4), icc.readUInt32BE(at + 8)];
    if (off + size <= icc.length)
      tags.set(icc.toString('latin1', at, at + 4), icc.subarray(off, off + size));
  }
  // a colour engine takes a LUT over the matrix: what that gives is not read here
  if (tags.has('A2B0') || tags.has('B2A0')) return undefined;
  const colorants = ['rXYZ', 'gXYZ', 'bXYZ'].flatMap((sig) => {
    const x = xyzOf(tags.get(sig));
    return x ? [x] : [];
  });
  const curves = ['rTRC', 'gTRC', 'bTRC'].flatMap((sig) => {
    const c = curveOf(tags.get(sig));
    return c ? [c] : [];
  });
  return colorants.length === 3 && curves.length === 3 ? { colorants, curves } : undefined;
}

/** The sRGB curve as parametric type 3 has it: g, a, b, c, d. */
const SRGB_PARA = [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045];
const isSrgbCurve = (c: Curve) =>
  'para' in c
    ? c.para.length === 5 && c.para.every((v, k) => Math.abs(v - (SRGB_PARA[k] ?? NaN)) <= 1e-3)
    : c.table.length >= 2 &&
      c.table.every((v, k) => Math.abs(v - linear(k / (c.table.length - 1))) <= 1 / 1024);

/** Each profile's colorants, adapted to D50: sRGB's as the system's sRGB profile has them, Display P3's an iPhone's. */
const COLORANTS: [ColourProfile, number[][]][] = [
  [
    'sRGB',
    [
      [0.436066, 0.222488, 0.013916],
      [0.385147, 0.716873, 0.097076],
      [0.143066, 0.060608, 0.714096],
    ],
  ],
  [
    'Display P3',
    [
      [0.51512, 0.2412, -0.00105],
      [0.29198, 0.69225, 0.04189],
      [0.1571, 0.06657, 0.78407],
    ],
  ],
];

/** An ICC profile as one this tool reads: its colorants within 0.002 of one's, and its curves sRGB's. */
function iccProfile(icc: Buffer): ColourProfile {
  const m = readIcc(icc);
  if (!m?.curves.every(isSrgbCurve)) return 'unknown';
  const { colorants } = m;
  const near = (set: number[][]) =>
    set.every((xyz, k) => xyz.every((v, j) => Math.abs(v - (colorants[k]?.[j] ?? NaN)) <= 0.002));
  return COLORANTS.find(([, set]) => near(set))?.[0] ?? 'unknown';
}

/** sRGB's white point and primaries as cHRM writes them, and its gamma as gAMA does (1 / 2.2), each times 100,000. */
const SRGB_CHRM = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
const SRGB_GAMA = 45455;

/**
 * The profile a PNG's chunks give, the first that says: cICP (sRGB's or Display P3's primaries, with sRGB's transfer at
 * full range), iCCP, then sRGB. With none, untagged, unless gAMA or cHRM says the colours are some other than sRGB's.
 */
export function profileOf(c: PngColour | undefined): ColourProfile {
  if (c?.cicp) {
    const [primaries, transfer, matrix, full] = c.cicp;
    if (transfer !== 13 || matrix !== 0 || full !== 1) return 'unknown';
    return primaries === 1 ? 'sRGB' : primaries === 12 ? 'Display P3' : 'unknown';
  }
  if (c?.icc) return iccProfile(c.icc);
  if (c?.srgb) return 'sRGB';
  const gamma = c?.gama === undefined || Math.abs(c.gama - SRGB_GAMA) <= 100;
  const primaries = !c?.chrm || c.chrm.every((v, k) => Math.abs(v - (SRGB_CHRM[k] ?? NaN)) <= 100);
  return gamma && primaries ? 'untagged' : 'unknown';
}
