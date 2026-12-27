import type { Device } from '@appdyno/core';
import type { Point } from '@appdyno/protocol';
import { z } from 'zod';
import { Direction } from './step-schemas.js';

/**
 * A swipe's start and end on a screen of `size`: from x,y (the centre) by `distance` (40 % of the
 * screen), both points inside the screen (an edge point would start a system gesture).
 */
export function swipeLine(
  size: { w: number; h: number },
  s: { direction: z.infer<typeof Direction>; x?: number; y?: number; distance?: number },
): { from: Point; to: Point } {
  const horizontal = s.direction === 'left' || s.direction === 'right';
  const from = { x: s.x ?? size.w / 2, y: s.y ?? size.h / 2 };
  const dist = s.distance ?? (horizontal ? size.w : size.h) * 0.4;
  // the finger's way: `up` moves the content up (the list scrolls on)
  const sign = s.direction === 'up' || s.direction === 'left' ? -1 : 1;
  const to = horizontal
    ? { x: from.x + sign * dist, y: from.y }
    : { x: from.x, y: from.y + sign * dist };
  const clamp = (p: Point) => ({
    x: Math.round(Math.min(Math.max(p.x, 1), size.w - 1)),
    y: Math.round(Math.min(Math.max(p.y, 1), size.h - 1)),
  });
  return { from: clamp(from), to: clamp(to) };
}

/**
 * How long a swipe that names no time takes. A pager turns where the finger went past half of it or was fast: a gallery on a
 * phone 720 px wide turned with 4 of 10 at 300 ms, and with 10 of 10 at 200, one page each.
 */
export const swipeMs = (direction: z.infer<typeof Direction>) =>
  direction === 'left' || direction === 'right' ? 200 : 300;

/** Two fingers from the point outwards (scale > 1, zoom in) or inwards (scale < 1). */
export function pinchPaths(
  c: Point,
  scale: number,
  durationMs: number,
  size: { w: number; h: number },
) {
  const r0 = Math.min(size.w, size.h) * (scale >= 1 ? 0.1 : 0.3);
  const r1 = Math.min(Math.max(r0 * scale, 10), Math.min(size.w, size.h) * 0.45);
  const finger = (sign: number) => [
    { x: c.x + sign * r0, y: c.y, t: 0 },
    { x: c.x + sign * r1, y: c.y, t: durationMs },
  ];
  return [finger(-1), finger(1)];
}

/** A finger from one point to another with no flick: held at the start, if asked, and at the end. */
export const dragPath = (from: Point, to: Point, durationMs: number, holdMs = 0) => [
  { ...from, t: 0 },
  ...(holdMs ? [{ ...from, t: holdMs }] : []),
  { ...to, t: holdMs + durationMs },
  { ...to, t: holdMs + durationMs + 80 },
];

/** A stroke that is to be exact, at most, and the part of it that a short one has too. */
const STROKE_MS = 900;
const SHORT_STROKE_MS = 200;

/**
 * An exact stroke's time by its way. A list's last stroke goes a few pixels and what Android keeps to tell a scroll from
 * a touch: crawled over the time of a long one, it was a long press, which chose a word on a web page.
 */
export const strokeMs = (length: number) => Math.min(STROKE_MS, SHORT_STROKE_MS + 2 * length);

/** How far a finger may go, in tap units, and still be a touch to the system: Android's 8 dp, UIKit's 10 points. */
export const touchSlop = ({ platform, hello }: Pick<Device, 'platform' | 'hello'>) =>
  platform === 'ios' ? 10 : Math.ceil((8 * (hello?.screen.density ?? 160)) / 160);

const SLOWING_SAMPLES = 12;

/** A finger that slows down to a stop and rests before it lifts: a simulator's list took a resting finger's last speed. */
export function slowingPath(from: Point, to: Point, durationMs: number, restMs: number) {
  const at = (k: number) => {
    const part = 1 - (1 - k) ** 3;
    return {
      x: Math.round(from.x + (to.x - from.x) * part),
      y: Math.round(from.y + (to.y - from.y) * part),
      t: Math.round(k * durationMs),
    };
  };
  const path = Array.from({ length: SLOWING_SAMPLES + 1 }, (_, i) => at(i / SLOWING_SAMPLES));
  return [...path, { ...to, t: durationMs + restMs }];
}
