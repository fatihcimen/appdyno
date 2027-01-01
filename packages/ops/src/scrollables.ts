import { KEYBOARD_REF, type Rect, type Screen } from '@appdyno/core';
import type { Point } from '@appdyno/protocol';
import type { Clean } from './answer-summary.js';
import { overApp, overlayOf } from './between.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

/** The scrollables an answer names, of many. */
const SCROLLABLES_SHOWN = 4;

/** What a screen says it scrolls, by where it is: what a finger at `at` lies on, the innermost first, and the rest. */
export function scrollablesAt(screen: Screen, at: Point, clean: Clean) {
  const on = ({ r }: { r: Rect }) =>
    at.x >= r.x && at.x <= r.x + r.width && at.y >= r.y && at.y <= r.y + r.height;
  const all = screen.elements.flatMap((e) =>
    e.scrollable && e.rect && e.visible !== false && e.rect.width > 0 && e.rect.height > 0
      ? [{ e, r: e.rect }]
      : [],
  );
  const named = ({ e, r }: (typeof all)[number]) =>
    `${e.type.split('.').at(-1) ?? e.type}${e.label ? ` ${JSON.stringify(clean(e.label))}` : ''} at ${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)}`;
  const elsewhere = all.filter((x) => !on(x));
  return {
    under: all
      .filter(on)
      .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)
      .map(named),
    /** How many lie elsewhere, and the first of them by name; none where none does. */
    elsewhere: elsewhere.length > 0 && {
      count: elsewhere.length === 1 ? 'a scrollable' : `${elsewhere.length} scrollables`,
      named: elsewhere.slice(0, SCROLLABLES_SHOWN).map(named).join('; '),
    },
  };
}

/**
 * What swipes of which none moved anything went over, where nothing under the finger says that it scrolls: no list is at
 * its end there. No more than what the screen says, as cards drawn as one picture turn and say nothing of it. Undefined
 * on a scrollable.
 */
export function nothingScrolls(screen: Screen, at: Point, swipes: number, clean: Clean) {
  const { under, elsewhere } = scrollablesAt(screen, at, clean);
  if (under.length > 0) return undefined;
  const none = `${swipes} swipe${swipes === 1 ? '' : 's'}`;
  return elsewhere
    ? {
        said: `${none} at ${at.x},${at.y} moved nothing, and nothing there says it scrolls; this screen has ${elsewhere.count} elsewhere: ${elsewhere.named}`,
        hint: 'give x and y on the one to move',
      }
    : {
        said: `${none} moved nothing, and nothing on this screen says it scrolls`,
        hint: 'look for it on another screen; where a part does move under a finger, give x and y on it',
      };
}

/**
 * Where a list stands that no longer moves for a swipe, and the swipe that goes the other way. The direction is the
 * finger's: one who means to go down a list asks for `down`, which at its top moves nothing.
 */
export const ENDS = {
  up: { at: 'its end', other: 'swipe down' },
  down: { at: 'its top: a swipe down shows what is above', other: 'swipe up' },
  left: { at: 'its end', other: 'swipe right' },
  right: { at: 'its start: a swipe right shows what is on the left', other: 'swipe left' },
};

/**
 * The biggest scrolling container, the one under x,y if given; else the whole window. Sideways, a row across the
 * page where one says it scrolls, as the page is the bigger and does not move that way. With the keyboard up, the
 * part above it. `over`: a sheet or a dialog open over the app, all a stroke at a place in it keeps to.
 */
export const scrollArea = (
  screen: Screen,
  a: { x?: number; y?: number },
  w: { w: number; h: number },
  vertical: boolean,
  over?: Rect,
) => {
  const under = (r: { x: number; y: number; width: number; height: number }) =>
    a.x === undefined ||
    a.y === undefined ||
    (a.x >= r.x && a.x <= r.x + r.width && a.y >= r.y && a.y <= r.y + r.height);
  const boxes = screen.elements
    .flatMap((e) =>
      e.scrollable && e.rect && e.visible !== false && under(e.rect) ? [e.rect] : [],
    )
    .sort((p, q) => q.width * q.height - p.width * p.height);
  const row = vertical ? undefined : boxes.findLast((r) => r.width > r.height);
  const inIt = over && a.x !== undefined && a.y !== undefined && under(over) ? over : undefined;
  const box = row ?? boxes[0] ?? inIt ?? { x: 0, y: 0, width: w.w, height: w.h };
  // a stroke that starts on the keyboard moves no list, and may type: the list is what shows above it
  const k = screen.list.find((e) => e.ref === KEYBOARD_REF)?.rect;
  return k && box.y < k.y && box.y + box.height > k.y ? { ...box, height: k.y - box.y } : box;
};

/** Where a finger crosses a box: on the line through the point asked for, as that is what it is to move. */
export const strokeCentre = (box: Rect, a: { x?: number; y?: number }, vertical: boolean) => ({
  x: Math.round(vertical && a.x !== undefined ? a.x : box.x + box.width / 2),
  y: Math.round(!vertical && a.y !== undefined ? a.y : box.y + box.height / 2),
});

/**
 * The refusal of swipes that look for `what`, or go a distance, with a sheet or a dialog open over the app in which
 * nothing says it scrolls: a stroke across the screen begins outside it, which closed a dialog's question unanswered.
 * None where a place in it is given, nor in a sheet as tall as the screen, which no stroke begins outside. `near`:
 * the nearest of what is on it.
 */
export function notSwiped(
  s: Session,
  screen: Screen,
  a: { x?: number; y?: number },
  clean: Clean,
  what?: string,
  near = '',
  /** Swipes that went before it opened. */
  sent = 0,
) {
  if (a.x !== undefined && a.y !== undefined) return undefined;
  const over = overApp(s, screen, clean);
  if (!over || overlayOf(s, screen)?.whole) return undefined;
  if (screen.elements.some((e) => e.scrollable && e.visible !== false)) return undefined;
  return new ToolError(
    `${over}${what ? `${what} not found: ` : ''}nothing in it says it scrolls, so no ${sent > 0 ? 'more swipes were' : 'swipe was'} sent${near}`,
    'NOT_FOUND',
    'close it first; where a part of it does move under a finger, give x and y on that',
    sent > 0,
  );
}
