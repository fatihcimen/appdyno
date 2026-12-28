import { must } from '../must.js';
import type { Image } from '../png.js';
import type { Rect } from './elements.js';

/** How far a pixel's channel may stand from the box's first before the box shows something there. */
const INK = 24;

/** The band around a box, in the picture's pixels, that the box must match to show nothing of its own. */
const RING = 3;

/**
 * How wide a part of a box is judged by itself, in the picture's pixels: a phone's width there. Of a row as wide as a
 * tablet or an opened foldable a short word is less than a pixel in 200, and six rows on the screen were left out.
 */
const PART = 360;

/**
 * Whether the box `r`, in tap units of a picture `scale` pixels to one, shows nothing of its own: one colour alone, a
 * pixel in 200 apart at most in each `PART` of it, and the band around it the same colour, a pixel in 10 apart at most.
 * An element named there draws none of its words where a person would see them, and what it lies under hides it. Words
 * drawn there, an image, a gradient, a scrim that dims it, or a swatch of one colour on another, are something shown: it
 * is kept. What `over` covers, the words of what is drawn over it (`looksOf`) or all that draws (`drawnBy`), is none of
 * its own, and is not looked at: `free` is the share of the box beside it. `view`: the box of the view it may lie under.
 */
export function lookIn(img: Image, r: Rect, scale: number, over: Rect[] = [], view?: Rect) {
  const px = (b: Rect) => ({
    x0: Math.round(b.x * scale) - 1,
    y0: Math.round(b.y * scale) - 1,
    x1: Math.round((b.x + b.width) * scale) + 1,
    y1: Math.round((b.y + b.height) * scale) + 1,
  });
  const masks = over.map(px);
  const masked = (x: number, y: number) =>
    masks.some((m) => x >= m.x0 && x < m.x1 && y >= m.y0 && y < m.y1);
  const x0 = Math.max(0, Math.round(r.x * scale) + 1);
  const y0 = Math.max(0, Math.round(r.y * scale) + 1);
  const x1 = Math.min(img.width, Math.round((r.x + r.width) * scale) - 1);
  const y1 = Math.min(img.height, Math.round((r.y + r.height) * scale) - 1);
  if (x1 <= x0 || y1 <= y0) return { empty: false, free: 0 };
  const { data, channels: c, width, height } = img;
  // the colour of its first pixel that nothing over it covers
  let start = -1;
  for (let k = 0; start < 0 && k < (x1 - x0) * (y1 - y0); k++) {
    const [x, y] = [x0 + (k % (x1 - x0)), y0 + Math.floor(k / (x1 - x0))];
    if (!masked(x, y)) start = y * width + x;
  }
  if (start < 0) return { empty: false, free: 0 };
  const first = start * c;
  const apart = (x: number, y: number) => {
    const p = (y * width + x) * c;
    for (let k = 0; k < 3; k++)
      if (Math.abs(must(data[p + k], 'a sample') - must(data[first + k], 'a sample')) > INK)
        return true;
    return false;
  };
  const parts = Math.max(1, Math.round((x1 - x0) / PART));
  const inside = new Array<number>(parts).fill(0);
  let seen = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (masked(x, y)) continue;
      seen++;
      if (!apart(x, y)) continue;
      const part = Math.floor(((x - x0) * parts) / (x1 - x0));
      inside[part] = (inside[part] ?? 0) + 1;
    }
  const free = seen / ((x1 - x0) * (y1 - y0));
  if (Math.max(...inside) * 200 * parts > seen) return { empty: false, free };
  // the band within the view alone: beside it, as the status bar above a page, is no part of what it hides
  const v = view && px(view);
  let ring = 0;
  let around = 0;
  for (let y = Math.max(0, y0 - RING); y < Math.min(height, y1 + RING); y++)
    for (let x = Math.max(0, x0 - RING); x < Math.min(width, x1 + RING); x++) {
      if ((x >= x0 && x < x1 && y >= y0 && y < y1) || masked(x, y)) continue;
      if (v && (x <= v.x0 || x >= v.x1 - 1 || y <= v.y0 || y >= v.y1 - 1)) continue;
      ring++;
      if (apart(x, y)) around++;
    }
  return { empty: around * 10 <= ring, free };
}

/** Whether the box `r` shows nothing of its own in a picture (`lookIn`). */
export const blankIn = (img: Image, r: Rect, scale: number, over: Rect[] = []): boolean =>
  lookIn(img, r, scale, over).empty;
