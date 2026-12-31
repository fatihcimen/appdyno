import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  cropImage,
  decodePng,
  drawText,
  encodePng,
  strokeRect,
  textSize,
  type Image,
  type PixelRect,
  type ScreenElement,
} from '@appdyno/core';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { found, type Words } from './targets.js';
import { reply, ToolError } from './tool.js';
import { inside } from './writes.js';
import { hintSaid } from './listed.js';

/** The fixtures' and Settings' smallest text still reads at this size, the long side of a picture an answer holds. */
export const SHOT_PX = 800;
/** What is kept round an element its picture is cut to, in tap units: the edge it stands against shows. */
const MARGIN = 12;
/** A mark's ink, and the ground of its ref's words. */
const MARK: [number, number, number] = [230, 0, 126];
const WHITE: [number, number, number] = [255, 255, 255];

const meets = (a: PixelRect, b: PixelRect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Each element's outline and its ref on the picture, `k` pixels to a tap unit, the refs over every outline: a ref just
 * over its element's top left, so that its own words show, else inside it at its top left, bottom left or top right,
 * wherever it covers no ref drawn before; how many found no such place, and were left out.
 */
export function drawMarks(img: Image, list: readonly ScreenElement[], k: number) {
  const scale = Math.max(1, Math.round(Math.max(img.width, img.height) / 400));
  const screen = { x: 0, y: 0, w: img.width, h: img.height };
  const rects = list
    .map((e) => ({
      ref: e.ref,
      r: { x: e.rect.x * k, y: e.rect.y * k, w: e.rect.width * k, h: e.rect.height * k },
    }))
    .filter(({ r }) => r.w >= 1 && r.h >= 1 && meets(r, screen));
  for (const { r } of rects) strokeRect(img, r, scale, MARK);
  const drawn: PixelRect[] = [];
  let left = 0;
  for (const { ref, r } of rects) {
    const { w, h } = textSize(ref, scale);
    const at = (x: number, y: number) => ({
      x: Math.min(Math.max(0, x), img.width - w),
      y: Math.min(Math.max(0, y), img.height - h),
      w,
      h,
    });
    const place = [
      at(r.x, r.y - h),
      at(r.x, r.y),
      at(r.x, r.y + r.h - h),
      at(r.x + r.w - w, r.y),
    ].find((p) => !drawn.some((d) => meets(d, p)));
    if (!place) {
      left++;
      continue;
    }
    drawn.push(place);
    drawText(img, ref, place.x, place.y, scale, WHITE, MARK);
  }
  return left;
}

/** A pixel's x as a tap unit's, by tap units to a pixel: as a division where that is a whole one, `/3`. */
export const byScale = (scale: number) => {
  if (scale === 1) return '';
  const per = Math.round(1 / scale);
  return Math.abs(per * scale - 1) < 0.005 ? `/${per}` : ` × ${scale.toFixed(3)}`;
};

/** The screen's part an element and its margin cover, in tap units, within the screen. */
const around = (r: ScreenElement['rect'], screen: { w: number; h: number }) => {
  const x = Math.max(0, Math.floor(r.x - MARGIN));
  const y = Math.max(0, Math.floor(r.y - MARGIN));
  return {
    x,
    y,
    w: Math.min(screen.w, Math.ceil(r.x + r.width + MARGIN)) - x,
    h: Math.min(screen.h, Math.ceil(r.y + r.height + MARGIN)) - y,
  };
};

/**
 * `take_screenshot` with `ref` or `marks`: the element's part of the screen and its margin alone, or all of it, with each
 * element's outline and ref drawn where `marks`, at most `long` pixels on its long side, or a pixel to a tap unit with
 * `points`. As a PNG: the host has no JPEG of its own to write once it has drawn.
 */
export async function markedShot(
  s: Session,
  asked: {
    ref?: string | undefined;
    marks?: boolean | undefined;
    points?: boolean | undefined;
    watchMs?: number | undefined;
    strip?: boolean | undefined;
    file?: string | undefined;
    overwrite?: boolean | undefined;
    inline?: boolean | undefined;
  },
  policy: Policy,
  words: Words,
  long = SHOT_PX,
) {
  if (asked.watchMs || asked.strip)
    throw new ToolError('ref and marks take no watchMs or strip', 'INVALID_ARGUMENT');
  const to = asked.file === undefined ? undefined : pngFile(policy, asked.file, asked.overwrite);
  const size = await s.standing();
  const { element, screen } = asked.ref
    ? await found(s, { ref: asked.ref }, words)
    : { element: undefined, screen: await s.justNow() };
  const part = element ? around(element.rect, size) : { x: 0, y: 0, ...size };
  const wanted = asked.points ? Math.max(part.w, part.h) : long;
  // the whole picture so large that its part is `wanted` on its long side: a device sends no more than it has
  const maxPx = Math.min(
    8_192,
    Math.round((wanted * Math.max(size.w, size.h)) / Math.max(part.w, part.h)),
  );
  const { data } = await s.device.screenshot({ format: 'png', maxPx });
  const whole = decodePng(data);
  if (!whole) throw new ToolError("the device's picture could not be read", 'INTERNAL');
  const k = whole.width / size.w;
  if (Math.abs(whole.height / size.h - k) > k / 20)
    throw new ToolError(
      `the screen stands turned from its picture (${size.w}x${size.h} in tap units): ${hintSaid('read_screen and take_screenshot')} again`,
      'INTERNAL',
    );
  const left = asked.marks ? drawMarks(whole, screen.list, k) : 0;
  const img = cropImage(whole, { x: part.x * k, y: part.y * k, w: part.w * k, h: part.h * k });
  const png = encodePng(img);
  const per = Math.round((1 / k) * 1000) / 1000;
  const by = byScale(per);
  const at = element
    ? `${element.ref} and ${MARGIN} round it, from ${part.x},${part.y} in tap units: its pixel x,y is tapped at ${part.x} + x${by}, ${part.y} + y${by}`
    : `its pixel x,y is tapped at x${by}, y${by}`;
  const marked = asked.marks
    ? `; each element's outline and ref drawn${left > 0 ? `, ${left} refs left out where they would cover others: read_screen lists them` : ''}`
    : '';
  if (to) writeFileSync(to, png, { flag: asked.overwrite ? 'w' : 'wx' });
  return reply(
    `${to ? `saved ${to}: ` : ''}image ${img.width}x${img.height} px, ${png.length} B; ${at}${marked}`,
    { width: img.width, height: img.height, scale: per, warnings: [], ...(to && { file: to }) },
    to && asked.inline === false
      ? []
      : [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }],
  );
}

/** Where `file` puts an element's picture, as `take_screenshot` `file` puts the screen's: a PNG, as the host writes no other. */
function pngFile(policy: Policy, file: string, overwrite: boolean | undefined) {
  const to = inside(policy, file);
  if (!/\.png$/i.test(to))
    throw new ToolError(`${to}: ref and marks save a .png`, 'INVALID_ARGUMENT');
  if (existsSync(to) && !overwrite)
    throw new ToolError(`${to} is there already`, 'INVALID_ARGUMENT', 'overwrite replaces it');
  mkdirSync(dirname(to), { recursive: true });
  return to;
}
