import { linear } from '../a11y/colour.js';

/** CIE L*a*b* of D65: lightness 0 to 100, and the two opponent axes. */
export type Lab = [number, number, number];

const HEX = /^#([0-9a-f]{6})$/i;
/** D65's white in XYZ, Y as 1. */
const WHITE = [0.95047, 1, 1.08883] as const;
const EDGE = (6 / 29) ** 3;
const f = (t: number) => (t > EDGE ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29);

/** A colour written `#RRGGBB` (sRGB) in L*a*b*; nothing for any other text. */
export function labOf(hex: string): Lab | undefined {
  const six = HEX.exec(hex)?.[1];
  if (!six) return undefined;
  const [r, g, b] = [0, 2, 4].map((at) => linear(parseInt(six.slice(at, at + 2), 16) / 255)) as [
    number,
    number,
    number,
  ];
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WHITE[0];
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / WHITE[1];
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / WHITE[2];
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const rad = (deg: number) => (deg * Math.PI) / 180;
/** A hue in degrees from 0 to 360; none where the colour has no chroma. */
const hue = (a: number, b: number) =>
  a === 0 && b === 0 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
const SEVENTH = 25 ** 7;

/**
 * How far apart two colours look, by CIEDE2000 (CIE 142-2001, as Sharma, Wu and Dalal give it in 2005): about 1 is the
 * least a person tells apart side by side, past 3 two colours read as different.
 */
export function deltaE2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const meanC = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(meanC ** 7 / (meanC ** 7 + SEVENTH)));
  const [p1, p2] = [(1 + g) * a1, (1 + g) * a2];
  const [c1, c2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)];
  const [h1, h2] = [hue(p1, b1), hue(p2, b2)];
  const chroma = c1 * c2 !== 0;
  const turn = h2 - h1;
  const dh = !chroma ? 0 : Math.abs(turn) <= 180 ? turn : turn > 180 ? turn - 360 : turn + 360;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(rad(dh / 2));
  const meanL = (l1 + l2) / 2;
  const meanCp = (c1 + c2) / 2;
  const sum = h1 + h2;
  const meanH = !chroma
    ? sum
    : Math.abs(h1 - h2) <= 180
      ? sum / 2
      : sum < 360
        ? (sum + 360) / 2
        : (sum - 360) / 2;
  const t =
    1 -
    0.17 * Math.cos(rad(meanH - 30)) +
    0.24 * Math.cos(rad(2 * meanH)) +
    0.32 * Math.cos(rad(3 * meanH + 6)) -
    0.2 * Math.cos(rad(4 * meanH - 63));
  const theta = 30 * Math.exp(-(((meanH - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(meanCp ** 7 / (meanCp ** 7 + SEVENTH));
  const sl = 1 + (0.015 * (meanL - 50) ** 2) / Math.sqrt(20 + (meanL - 50) ** 2);
  const sc = 1 + 0.045 * meanCp;
  const sh = 1 + 0.015 * meanCp * t;
  const rt = -Math.sin(rad(2 * theta)) * rc;
  const [dl, dc, dhh] = [(l2 - l1) / sl, (c2 - c1) / sc, dH / sh];
  return Math.sqrt(dl ** 2 + dc ** 2 + dhh ** 2 + rt * dc * dhh);
}

/** Two `#RRGGBB` colours apart by CIEDE2000; nothing where either is not one. */
export function colourDistance(a: string, b: string): number | undefined {
  const [x, y] = [labOf(a), labOf(b)];
  return x && y ? deltaE2000(x, y) : undefined;
}
