import {
  quoted,
  shownLabel,
  type Overlay,
  type Rect,
  type Screen,
  type ScreenElement,
} from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { alertInFront } from './noticed.js';
import type { Session } from './session.js';

type Clean = (s: string) => string;

const within = (e: ScreenElement, r: Rect) =>
  e.x >= r.x && e.x <= r.x + r.width && e.y >= r.y && e.y <= r.y + r.height;

/** The topmost plain words of the screen, or of what lies in `area`: what names a page, a sheet or a dialog. */
export function firstWords(screen: Screen, clean: Clean, area?: Rect): string | undefined {
  const top = screen.list
    .filter((e) => e.role === 'text' && e.label && (!area || within(e, area)))
    .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0];
  return top && quoted(shownLabel(top, clean));
}

/** What the app in front shows over the rest of its screen; none where nothing does. */
const overlayOf = (s: Session, screen: Screen) =>
  // another app's window over it is that app's, said as the app not in front
  s.watchedApp && screen.foreground !== s.watchedApp
    ? undefined
    : s.device.platformScreen.overlay?.(screen.tree, screen.elements);

const isOpen = (o: Overlay, screen: Screen, clean: Clean) => {
  const name = firstWords(screen, clean, o.rect);
  return `${/^[aeiou]/.test(o.kind) ? 'an' : 'a'} ${o.kind} is open over the app${name ? `: ${name}` : ''}`;
};

/** Where what is open over the app lies; none where nothing is. */
export const openOver = (s: Session, screen: Screen) => overlayOf(s, screen)?.rect;

/**
 * What the app shows over the rest of its screen, said first where a target was not found there: what stands between a
 * step and its target. Empty where nothing does.
 */
export function overApp(s: Session, screen: Screen, clean: Clean): string {
  const o = overlayOf(s, screen);
  return o ? `${isOpen(o, screen, clean)}; ${o.close}; ` : '';
}

/**
 * What was open over the app before a swipe and is not after it, by its name: a stroke down at a sheet's top closes the
 * sheet. Undefined where nothing was, and where some of what it held still shows, as in a sheet that only grew.
 */
export function closedBy(s: Session, before: Screen, after: Screen, clean: Clean) {
  const was = overlayOf(s, before);
  if (!was || overlayOf(s, after)) return undefined;
  const held = new Set(before.list.flatMap((e) => (within(e, was.rect) ? [e.ref] : [])));
  if (after.list.some((e) => held.has(e.ref))) return undefined;
  const name = firstWords(before, clean, was.rect);
  return `the ${was.kind} that was open over the app${name ? ` (${name})` : ''}`;
}

const SYSTEM_WINDOW = 3;

/** Whether `r` takes all the screen has between its bars: nothing of the app shows beside it, as over another page. */
function fills(r: Rect, { windows }: Tree) {
  const right = Math.max(...windows.map((w) => w.b[2]));
  const foot = Math.max(...windows.map((w) => w.b[3]));
  const bars = windows.filter((w) => w.type === SYSTEM_WINDOW && w.b[0] <= 0 && w.b[2] >= right);
  const top = Math.max(0, ...bars.flatMap((w) => (w.b[1] <= 0 ? [w.b[3]] : [])));
  const end = Math.min(foot, ...bars.flatMap((w) => (w.b[3] >= foot ? [w.b[1]] : [])));
  return r.x <= 0 && r.x + r.width >= right && r.y <= top && r.y + r.height >= end;
}

/** The most nodes an agent's read takes: a tree cut at it says no more than that, from one that does not count the rest. */
const MOST_READ = 5_000;

/**
 * That a read is not all there is, a line for each reason: what lies under the app's own sheet or dialog, which no
 * agent lists, and what the read's limit left out. An alert that is asked for as one says it already, and a pad of keys
 * is a keyboard. A node that could not be read cuts a tree too, and is not said.
 */
export function unlisted(s: Session, screen: Screen, clean: Clean): string[] {
  const { tree } = screen;
  const o = alertInFront(s, screen) ? undefined : overlayOf(s, screen);
  const under =
    o && o.kind !== 'number pad' && !fills(o.rect, tree)
      ? [`${isOpen(o, screen, clean)}; what is under it is not listed until it closes`]
      : [];
  const read = tree.nodes.length;
  if (!tree.left && !(tree.truncated && read >= MOST_READ)) return under;
  const rest = tree.left ? `at least ${tree.left} more were` : 'the rest was';
  return [
    ...under,
    `the read stopped at its limit, after ${read} elements: ${rest} left out, so one not listed here may still be there`,
  ];
}

/** How a wait that found its element but saw it go before it held says so. */
export const wentAgain = (screen: Screen, clean: Clean) => {
  const page = firstWords(screen, clean);
  return `; it was shown, then the screen changed${page ? ` to ${page}` : ''}`;
};

/** Codes of a step whose target was not there. */
const MISSED = new Set(['NOT_FOUND', 'STALE', 'CHECK_FAILED']);

/**
 * What the waits of one call's steps showed, by the device and what they named it: a later step on that device refused
 * for that same target says what came between, as a screen that moved on by itself after the wait.
 */
export function shownByWaits(clean: Clean) {
  const shown = new Map<string, { step: number; page: string | undefined }>();
  return {
    /** Step `n` waited for its element to show on the device `on`, and it did, on `screen`. */
    passed(on: string, what: string | undefined, n: number, screen: Screen) {
      if (what) shown.set(`${on}\n${what}`, { step: n, page: firstWords(screen, clean) });
    },
    /** The line for step `n` on `on`, refused with `code` for `what`, on `screen`; none where no wait there showed it. */
    since(
      on: string,
      what: string | undefined,
      n: number,
      code: string,
      screen: Screen | undefined,
    ) {
      const was = what === undefined || !MISSED.has(code) ? undefined : shown.get(`${on}\n${what}`);
      if (what === undefined || !was) return undefined;
      const page = screen && firstWords(screen, clean);
      return page && page !== was.page
        ? `${what} was shown at step ${was.step}, and the screen changed to ${page} before step ${n}`
        : `${what} was shown at step ${was.step}, and was gone by step ${n}`;
    },
  };
}
