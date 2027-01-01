import {
  chosen,
  hasMoved,
  KEYBOARD_REF,
  must,
  pause,
  reportProgress,
  selectIn,
  selectOn,
  throwIfCancelled,
  type Rect as Box,
  type Screen,
  type ScreenElement,
  type Selector as SelectorOf,
} from '@appdyno/core';
import type { ActResult, Point } from '@appdyno/protocol';
import type { z } from 'zod';
import { SETTLE } from './answers.js';
import { closedBy, overApp, overlayOf } from './between.js';
import { slowingPath, strokeMs } from './gesture-paths.js';
import { pageRead } from './noticed.js';
import { ENDS, notSwiped, nothingScrolls, scrollArea, strokeCentre } from './scrollables.js';
import type { Session } from './session.js';
import { type Direction, showSelector } from './step-schemas.js';
import { coveredRefusal, listed, partly } from './targets.js';
import { ToolError } from './tool.js';

/** A scroll's finger travels this share of the list either way from its middle. */
const SCROLL_REACH = 0.35;

/**
 * How long a target holds its place before it counts as still, and the most that is waited for that. The
 * end of a list's coasting after a scroll is not caught by the settle on a simulator (its content is the same,
 * its places within a tolerance for the settle's window), and UIKit takes a touch on a coasting list as "stop", not as a press:
 * measured, half of the taps right after a scroll were lost, none of 9 after 500 ms. Rects come in whole
 * points, so one equal pair of reads does not show it stopped.
 */
const STILL_MS = 300;

const STILL_CAP_MS = 2_500;

const STILL_GAP_MS = 50;

/** A stroke covers at most this share of the list, so that what is on the screen after it was there before. */
const STROKE_REACH = 0.6;

/** How long a stroke's finger is still before it lifts. */
const STROKE_REST_MS = 200;
/** A stroke that looks for something need not be so slow: only stop. */
const SEEK_STROKE_MS = 500;
/**
 * A list that does not take this many in a row has ended: one stroke alone may land as a screen still arrives, or start
 * on a bar that floats over the list's edge, as a snackbar, and move nothing. So the one after it starts at the list's
 * middle, and once this many were lost at the edge, all do.
 */
const STILL_STROKES = 2;

/** Whether the same things stand in the same places: reads a list that gives a little as one that did not move. */
export const moved = (was: ScreenElement[], now: ScreenElement[]) =>
  was.length !== now.length ||
  was.some((e, i) => {
    const o = must(now[i], 'the element now at its place');
    return e.label !== o.label || hasMoved(e, o);
  });

/** What a finger travels before the list takes it, at least, as a first guess: each stroke then measures it. */
const SLOP = 12;

/** Whole points or pixels, and a rect read as the list stops: this close is there. */
const CLOSE_ENOUGH = 2;

/**
 * How far what two reads share moved along an axis, by the most common distance that is not 0, as a bar keeps its
 * place. Only a label said once tells an element: the rows' repeated words keep their order, not their place.
 * Undefined: they share nothing to measure by.
 */
function shift(was: ScreenElement[], now: ScreenElement[], box: Box, vertical: boolean) {
  const inside = ({ rect: r }: ScreenElement, b: Box) =>
    r.x >= b.x && r.y >= b.y && r.x + r.width <= b.x + b.width && r.y + r.height <= b.y + b.height;
  // a row, and what is in it by the same words, as iOS lists a cell and its text, is one
  const once = (list: ScreenElement[]) => {
    const said = new Map<string, ScreenElement[]>();
    for (const e of list) said.set(e.label, [...(said.get(e.label) ?? []), e]);
    return [...said].flatMap(([label, [e, ...more]]) =>
      label && e && inside(e, box) && more.every((o) => inside(o, e.rect)) ? [e] : [],
    );
  };
  const before = new Map(once(was).map((e) => [e.label, e.rect]));
  const moves = once(now).flatMap((e) => {
    const o = before.get(e.label);
    return o ? [vertical ? e.rect.y - o.y : e.rect.x - o.x] : [];
  });
  if (moves.length === 0) return undefined;
  const counts = new Map<number, number>();
  for (const m of moves) if (m !== 0) counts.set(m, (counts.get(m) ?? 0) + 1);
  return [...counts].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
}

/** What scrolling takes from the steps around it. */
type Around = {
  windowSize: (s: Session) => Promise<{ w: number; h: number }>;
  line: (e: ScreenElement, among?: ScreenElement[]) => string;
  pick: (hits: ScreenElement[], sel: SelectorOf, sent: boolean) => ScreenElement;
  offer: (list: ScreenElement[], want?: string) => string;
  clean: (s: string) => string;
};

/** The share of its like-sized neighbours' length an element shows, at least, to be touched where found. */
const ENOUGH_SHOWN = 0.5;

/**
 * Cut by the edge the swipes bring things in from to less than its like-sized neighbours show, the same role and as
 * wide across: Android gives such an element's rect clipped, so all of what is listed seems on the screen.
 */
function cut(hit: ScreenElement, list: ScreenElement[], box: Box, vertical: boolean, sign: number) {
  const from = (r: Box) => (vertical ? r.y : r.x);
  const along = (r: Box) => (vertical ? r.height : r.width);
  const across = (r: Box) => (vertical ? r.width : r.height);
  const end = (r: Box) => (sign < 0 ? from(r) + along(r) : from(r));
  const likes = list.filter(
    (o) =>
      o !== hit &&
      o.role === hit.role &&
      Math.abs(across(o.rect) - across(hit.rect)) <= CLOSE_ENOUGH,
  );
  const full = Math.max(0, ...likes.map((o) => along(o.rect)));
  return (
    Math.abs(end(hit.rect) - end(box)) <= CLOSE_ENOUGH && along(hit.rect) < full * ENOUGH_SHOWN
  );
}

/** Its middle under the keyboard, where a swipe up brings it above: a touch there would type. */
function underKeyboard(hit: ScreenElement, list: ScreenElement[]) {
  const k = list.find((e) => e.ref === KEYBOARD_REF)?.rect;
  return hit.ref !== KEYBOARD_REF && !!k && hit.y >= k.y && hit.x >= k.x && hit.x <= k.x + k.width;
}

/** What to do at a list's end with the keyboard up: what lies under it is out of reach until it closes. */
const atEnd = (screen: Screen, hint: string) =>
  screen.list.some((e) => e.ref === KEYBOARD_REF)
    ? `the keyboard is up over the list: close it (press_key hide_keyboard, or submit its field), then swipe again; else ${hint}`
    : hint;

/** What a scroll that found its element under the keyboard, with the list at its end, adds to its answer. */
const STILL_UNDER =
  ', still under the keyboard: the list goes no further, and a touch there would type';

/** Reads until the selector's element has kept its place for a while, the last read with it; it may be gone or still moving at the cap. */
const holdsStill = async (s: Session, sel: SelectorOf): Promise<Screen> => {
  const end = Date.now() + STILL_CAP_MS;
  let place: string | undefined;
  let since = 0;
  for (;;) {
    const screen = await s.read();
    const r = selectOn(screen, sel)[sel.index ?? 0]?.rect;
    if (!r) return screen;
    const now = `${r.x},${r.y},${r.width},${r.height}`;
    if (now !== place) {
      place = now;
      since = Date.now();
    } else if (Date.now() - since >= STILL_MS) return screen;
    if (Date.now() >= end) return screen;
    await pause(STILL_GAP_MS);
  }
};

/**
 * Keeps the first element a search passed that has the words it looks for and another role than the one asked for: a
 * page's heading read as a text would else be told as not there, once the whole page was swiped past.
 */
const passing = ({ role, ...named }: SelectorOf, clean: Around['clean']) => {
  let first: ScreenElement | undefined;
  const words = !!role && !!(named.text ?? named.id);
  return {
    see: (list: ScreenElement[]) => {
      if (words) first ??= selectIn(list, named)[0];
    },
    said: () =>
      first ? `; but ${first.role} "${clean(first.label)}" was passed, which has another role` : '',
    hint: (otherwise: string) => (first ? 'leave the role out, or give the one it has' : otherwise),
  };
};

/**
 * What covers a row is a bar at the edge the swipes bring rows in from, which leaves two thirds of the list or more free
 * past it: a row that stopped wholly behind a bar over a news page's foot came out with the next swipe.
 */
const behindBar = (by: Box, box: Box, vertical: boolean, sign: number) => {
  const [size, before, after] = vertical
    ? [box.height, by.y - box.y, box.y + box.height - by.y - by.height]
    : [box.width, by.x - box.x, box.x + box.width - by.x - by.width];
  return (sign < 0 ? before : after) * 3 >= size * 2;
};

/** Scrolls until the selector's element is on the screen; a list that did not move has ended. */
const scrollTo = async (
  { windowSize, line, pick, offer, clean }: Around,
  s: Session,
  a: {
    selector: SelectorOf;
    direction: z.infer<typeof Direction>;
    maxSwipes: number;
    x?: number;
    y?: number;
  },
) => {
  let { screen } = await pageRead(s);
  let last: ActResult = { tree: screen.tree };
  let still = 0;
  let lost = 0;
  const what = showSelector(a.selector);
  // what the swipes brought into view: a pull to refresh at a list's top moves its rows and brings none
  const seen = new Set(screen.list.map((e) => e.label));
  let brought = false;
  const vertical = a.direction === 'up' || a.direction === 'down';
  const sign = a.direction === 'up' || a.direction === 'left' ? -1 : 1;
  let pushed = false;
  const passed = passing(a.selector, clean);
  const hidden = (on: Screen) => selectIn(on.covered ?? [], a.selector);
  // where no swipe of the call moved anything and nothing there says it scrolls, no list has ended
  const nowhere = (on: Screen, at: Point, swipes: number) => {
    const none = still === swipes ? nothingScrolls(on, at, swipes, clean) : undefined;
    return (
      none &&
      new ToolError(
        `${overApp(s, on, clean)}${what} not found: ${none.said}${passed.said()}${offer(on.list, a.selector.text)}`,
        'NOT_FOUND',
        passed.hint(none.hint),
        true,
      )
    );
  };
  for (let swipes = 0; ; swipes++) {
    let hits = selectOn(screen, a.selector);
    if (hits.length === 0) passed.see(screen.list);
    if (hits.length > 0 && swipes > 0) {
      // the answer says where it is: not while the list still carries it along
      screen = await holdsStill(s, a.selector);
      last = { ...last, ...(last.tree && { tree: screen.tree }) };
      hits = selectOn(screen, a.selector);
    }
    const box = scrollArea(screen, a, await windowSize(s), vertical, overlayOf(s, screen)?.rect);
    // under a view drawn over it no swipe of the list brings it out, but from behind a bar at the list's edge
    const under = hits.length === 0 ? hidden(screen)[0] : undefined;
    if (
      under &&
      (swipes >= a.maxSwipes ||
        still >= STILL_STROKES ||
        !behindBar(under.by.rect, box, vertical, sign))
    )
      throw coveredRefusal(a.selector, under, clean, swipes > 0);
    const shut =
      hits.length === 0 &&
      notSwiped(s, screen, a, clean, what, offer(screen.list, a.selector.text), swipes);
    if (shut) throw shut;
    if (hits.length > 0) {
      // what is looked for is on the screen though several stand apart that match, as a heading a page gives as three
      // in its row; of a row and its words at one place the one a touch takes is the match, as before
      const one = chosen(hits, a.selector.index);
      const many = 'miss' in one && one.miss === 'several';
      const shown = many ? hits : [pick(hits, a.selector, swipes > 0)];
      // what the edge cuts to a sliver takes no touch, as a card 35 px of which show: one more swipe brings it in; and
      // what lies under the keyboard is brought above it while the list still moves
      const more =
        swipes < a.maxSwipes &&
        shown.every(
          (hit) =>
            (!pushed && cut(hit, screen.list, box, vertical, sign)) ||
            (a.direction === 'up' && still < STILL_STROKES && underKeyboard(hit, screen.list)),
        );
      const hit = must(shown[0], 'a match');
      if (!more)
        return {
          r: last,
          done: many
            ? `found ${hits.length} that match ${what} after ${swipes} swipes: ${listed(hits, line)}`
            : `found ${line(hit)} after ${swipes} swipes${partly(hit, a.selector)}${underKeyboard(hit, screen.list) ? STILL_UNDER : ''}`,
          found: true,
        };
      pushed = true;
    }
    const at = strokeCentre(box, a, vertical);
    if (swipes >= a.maxSwipes)
      throw brought || swipes === 0
        ? new ToolError(
            `${what} not found after ${swipes} swipes; the list can still move${passed.said()}${offer(screen.list, a.selector.text)}`,
            'NOT_FOUND',
            passed.hint('raise maxSwipes'),
            swipes > 0,
          )
        : (nowhere(screen, at, swipes) ??
            new ToolError(
              `${what} not found after ${swipes} swipes, which brought no new rows into view: the list may be at its end this way, as a pull to refresh at its top moves it and brings none${passed.said()}${offer(screen.list, a.selector.text)}`,
              'NOT_FOUND',
              passed.hint(atEnd(screen, ENDS[a.direction].other)),
              true,
            ));
    const { x: cx, y: cy } = at;
    const inBox = (e: ScreenElement) =>
      e.x >= box.x && e.x <= box.x + box.width && e.y >= box.y && e.y <= box.y + box.height;
    const onLine = (e: ScreenElement) => e.rect.y <= cy && cy <= e.rect.y + e.rect.height;
    const dx = vertical ? 0 : Math.round(sign * box.width * SCROLL_REACH);
    const dy = vertical ? Math.round(sign * box.height * SCROLL_REACH) : 0;
    const fromMiddle = still > 0 || lost >= STILL_STROKES;
    const start = fromMiddle ? { x: cx, y: cy } : { x: cx - dx, y: cy - dy };
    reportProgress(`scrolling (${swipes + 1} of ${a.maxSwipes})`);
    last = await s.device.act(
      {
        kind: 'gesture',
        // a finger that stops: a list left coasting ran past the row, and on to its end
        pointers: [slowingPath(start, { x: cx + dx, y: cy + dy }, SEEK_STROKE_MS, STROKE_REST_MS)],
      },
      { settle: SETTLE, read: 'tree', before: screen.hash },
    );
    // a call refused meanwhile, as its app died, is over: no more strokes, and no read of it for the session
    throwIfCancelled('swipe_screen');
    s.acted();
    const next = last.tree ? s.screenOf(last.tree) : await s.read();
    s.remember(next);
    // what shows now is another screen, which was not to be searched
    const closed = selectOn(next, a.selector).length === 0 && closedBy(s, screen, next, clean);
    if (closed)
      throw new ToolError(
        `${what} not found: swipe ${swipes + 1} closed ${closed}, and no more were sent${offer(next.list, a.selector.text)}`,
        'NOT_FOUND',
        'open it again to look on in it, or call again to look on the screen that shows now',
        true,
      );
    // sideways, only what the finger's line crosses says the list moved, as a banner elsewhere changes by itself;
    // with nothing listed on that line, as cards drawn as one picture, all in the box says
    const lined = !vertical && [...screen.list, ...next.list].some((e) => inBox(e) && onLine(e));
    const inner = (e: ScreenElement) => inBox(e) && (!lined || onLine(e));
    for (const e of next.list.filter(inner)) {
      // a refresh's spinner has no words
      if (e.label && !seen.has(e.label)) brought = true;
      seen.add(e.label);
    }
    still = moved(screen.list.filter(inner), next.list.filter(inner)) ? 0 : still + 1;
    if (still > 0 && !fromMiddle) lost++;
    // a read that holds the target has found it, whatever is said of the list
    if (still >= STILL_STROKES && !selectOn(next, a.selector).length && !hidden(next)[0])
      throw (
        nowhere(next, at, swipes + 1) ??
        new ToolError(
          `${what} not found: the list did not move after ${swipes + 1} swipes, so this is ${ENDS[a.direction].at}${passed.said()}${offer(next.list, a.selector.text)}`,
          'NOT_FOUND',
          passed.hint(atEnd(next, `${ENDS[a.direction].other}, or give x and y on the list`)),
          true,
        )
      );
    screen = next;
  }
};

/** The screen once what is on it no longer moves: a slow stroke's list may still give a little. */
const stopped = async (s: Session, first: Screen, box: Box, vertical: boolean) => {
  const end = Date.now() + STILL_CAP_MS;
  let screen = first;
  while (Date.now() < end) {
    await pause(STILL_MS);
    const next = await s.read();
    const moved = shift(screen.list, next.list, box, vertical);
    screen = next;
    if (!moved) break;
  }
  return screen;
};

/**
 * The content moved by `distance`, measured on what each read shares with the last: a stroke's finger stops before it
 * lifts, what the list took of it says how much of the next is lost to the start of a drag, and a list that no
 * longer moves has ended, which is no failure.
 */
const scrollBy = async (
  { windowSize, clean }: Around,
  s: Session,
  a: { direction: z.infer<typeof Direction>; distance: number; x?: number; y?: number },
) => {
  const vertical = a.direction === 'up' || a.direction === 'down';
  const sign = a.direction === 'up' || a.direction === 'left' ? -1 : 1;
  let { screen } = await pageRead(s);
  const shut = notSwiped(s, screen, a, clean);
  if (shut) throw shut;
  const box = scrollArea(screen, a, await windowSize(s), vertical, overlayOf(s, screen)?.rect);
  const reach = (vertical ? box.height : box.width) * STROKE_REACH;
  const c = strokeCentre(box, a, vertical);
  const most = Math.ceil(a.distance / reach) + 4;
  let moved = 0;
  const slop = s.device.platformScreen.touchSlop(s.device.hello?.screen.density);
  let lost = Math.max(SLOP, slop);
  let strokes = 0;
  let last: ActResult = { tree: screen.tree };
  let ended = false;
  while (Math.abs(a.distance - moved) > CLOSE_ENOUGH && strokes < most && !ended) {
    const left = a.distance - moved;
    const length = Math.min(Math.abs(left) + lost, reach);
    if (length <= slop) break; // no stroke, but a touch
    const half = (Math.sign(left) * sign * length) / 2;
    const at = (k: number) => ({
      x: Math.round(c.x + (vertical ? 0 : k * half)),
      y: Math.round(c.y + (vertical ? k * half : 0)),
    });
    reportProgress(`scrolling (stroke ${strokes + 1})`);
    last = await s.device.act(
      { kind: 'gesture', pointers: [slowingPath(at(-1), at(1), strokeMs(length), STROKE_REST_MS)] },
      { settle: SETTLE, read: 'tree', before: screen.hash },
    );
    throwIfCancelled('swipe_screen');
    s.acted();
    strokes++;
    const next = await stopped(
      s,
      last.tree ? s.screenOf(last.tree) : await s.read(),
      box,
      vertical,
    );
    const went = shift(screen.list, next.list, box, vertical);
    if (went === undefined)
      throw new ToolError(
        `nothing stayed on the screen to measure by after ${strokes} strokes, having moved ${Math.abs(moved)}`,
        'UNSUPPORTED',
        'a swipe without exact moves such a screen, with no promise of how far',
        true,
      );
    const asked = went * sign;
    ended = asked === 0;
    if (!ended) lost = Math.max(0, length - Math.abs(asked));
    moved += asked;
    screen = next;
    last = { ...last, ...(last.tree && { tree: screen.tree }) };
  }
  const none = ended && moved === 0 && nothingScrolls(screen, c, strokes, clean);
  const end = none ? `: ${none.said}` : ended ? ': the list ended' : '';
  return {
    r: last,
    done: `scrolled ${a.direction} ${moved} of ${a.distance} in ${strokes} stroke${strokes === 1 ? '' : 's'}${end}`,
    // its reads between the strokes saw what moved, the last after them
    seen: moved !== 0,
  };
};

/** Moving a list until something is on the screen, or by a distance. */
export function scrollingFor(around: Around) {
  return {
    holdsStill,
    scrollTo: (s: Session, a: Parameters<typeof scrollTo>[2]) => scrollTo(around, s, a),
    scrollBy: (s: Session, a: Parameters<typeof scrollBy>[2]) => scrollBy(around, s, a),
  };
}
