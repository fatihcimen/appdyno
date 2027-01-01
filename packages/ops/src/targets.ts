import { AsyncLocalStorage } from 'node:async_hooks';
import {
  byRef,
  chosen,
  seekOn,
  cutContext,
  drawnIn,
  holderOf,
  holds,
  inPart,
  KEYBOARD_REF,
  nearest,
  refName,
  seek,
  touchPoint,
  withFamily,
  coveredWords,
  type Covered,
  type Reads,
  type Screen,
  type ScreenElement,
  type Selector as SelectorOf,
  asName,
  onLine,
  quoted,
  shownLabel,
} from '@appdyno/core';
import type { Point } from '@appdyno/protocol';
import { alertOver, alertRefusal } from './apps-guard.js';
import { overApp } from './between.js';
import { UNREAD } from './checks.js';
import { ALERT_OPEN, alertInFront } from './noticed.js';
import { windowAt } from './power-tree.js';
import type { Session } from './session.js';
import { NAME_AN_ELEMENT, PICK_ONE, showSelector } from './step-schemas.js';
import { STALE_HINT, ToolError } from './tool.js';

export { landing } from '@appdyno/core';

const STALE = 'stale ref';

/** What to do about a selector nothing matched, where the answer does not hold the screen. */
export const NO_MATCH_HINT =
  'read the screen, or use swipe_screen with until if it may be further along a list';

/** How long a selector with no match waits for its element, as a screen may still be coming. */
export const NO_MATCH_WAIT_MS = 1_500;

/** How a step names elements: by its words made safe, one to a line, and the nearest to what it wanted. */
export type Words = {
  clean: (s: string) => string;
  /** `among`: what it is listed with, where like names with no row to tell them apart say their ids. */
  line: (e: ScreenElement, among?: ScreenElement[]) => string;
  offer: (list: ScreenElement[], want?: string) => string;
};

export function wordsOf(clean: (s: string) => string): Words {
  // what tells like elements apart is the row each is in, where the list has one
  const twin = (e: ScreenElement, o: ScreenElement) =>
    o.role === e.role && o.label === e.label && o.id !== e.id;
  const line = (e: ScreenElement, among: ScreenElement[] = []) =>
    `${e.ref} ${asName(e.role)} ${quoted(e.label ? shownLabel(e, clean) : clean(e.id ?? ''))} ${e.x},${e.y}${
      e.refContext
        ? ` — ${onLine(cutContext(clean(e.refContext)))}`
        : e.label && e.id && among.some((o) => twin(e, o))
          ? ` — id=${asName(clean(e.id))}`
          : ''
    }`;
  const offer = (list: ScreenElement[], want?: string) => {
    // as it is said: a value that is hidden is not told of to one who guesses it
    const said = list.map((e) => (e.value ? { ...e, value: clean(e.value) } : e));
    const holder = want && holderOf(said, want);
    if (holder)
      return `, but ${line(holder)} holds it: name the field, and check text reads what it holds`;
    const near = nearest(list, want).map((e) => line(e));
    return near.length > 0 ? `; nearest: ${near.join('; ')}` : '';
  };
  return { clean, line, offer };
}

/** The matches a refusal lists, of many. */
const MANY_SHOWN = 10;

/** A selector's matches, a line each, as many as are shown. */
export const listed = (hits: ScreenElement[], line: Words['line']) =>
  `${hits
    .slice(0, MANY_SHOWN)
    .map((e) => line(e, hits))
    .join('; ')}${hits.length > MANY_SHOWN ? `; and ${hits.length - MANY_SHOWN} more` : ''}`;

/** One element of a selector's matches, or a refusal listing them; `sent`: swipes went before, as a scroll to an element's. */
export function pick(
  hits: ScreenElement[],
  sel: SelectorOf,
  line: Words['line'],
  sent = false,
): ScreenElement {
  const all = listed(hits, line);
  const { index, ...words } = sel;
  if (index !== undefined && index >= hits.length)
    throw new ToolError(
      `only ${hits.length} ${hits.length === 1 ? 'element matches' : 'elements match'} ${showSelector(words)}, so index ${index} names none: ${all}`,
      'NOT_FOUND',
      `give an index below ${hits.length}, 0 for the first listed, or use a ref`,
      sent || undefined,
    );
  const one = chosen(hits, index);
  if ('element' in one) return one.element;
  throw new ToolError(
    `${hits.length} elements match ${showSelector(sel)}: ${all}`,
    'AMBIGUOUS',
    PICK_ONE,
    sent || undefined,
  );
}

/** What to do about an app that left the front by itself, as the answer to an action says it. */
const GONE_HINT =
  'launch_app brings it back, and read_logs with source crashes says why if it crashed';

/** What to do about a system alert over the app, in a call and in a flow: answering it puts the app back. */
const ALERT_HINT = `${ALERT_OPEN}, or in a flow with an alert allow or alert deny step`;

/** The app watched and another in front on `screen`, where the app did not leave by an action of ours. */
const away = (s: Session, screen: Screen) => {
  const { watchedApp: app } = s;
  const front = screen.foreground;
  return app && front && front !== app && !s.leftApp ? { app, front } : undefined;
};

/**
 * What a screen with no match offers in its place: the nearest labels, or, with the app gone from the front by itself,
 * that it is, as the labels would be another app's.
 */
export function missed(
  s: Session,
  screen: Screen,
  want: string | undefined,
  { clean, offer }: Words,
): { over: string; said: string; hint?: string } {
  const gone = away(s, screen);
  // the system's own prompt over the app, as a permission's, is answered first: the app has not left
  if (gone)
    return alertInFront(s, screen)
      ? { over: '', said: `; a system alert is in front of ${gone.app}`, hint: ALERT_HINT }
      : { over: '', said: `; ${gone.app} is not in front (${gone.front})`, hint: GONE_HINT };
  return { over: overApp(s, screen, clean), said: offer(screen.list, want) };
}

/** How a session's read gives its elements: a ref names one of the list, else one of the whole tree. */
const READS: Reads<Screen, ScreenElement> = {
  list: (x) => x.list,
  byId: (x) => x.byId?.() ?? [],
  byRef,
  covered: (x) => x.covered ?? [],
};

/**
 * The refusal of a target that names `under`, an element a view drawn over it covers, which a touch at its place would
 * reach in its stead. `sent`: swipes went before, as a scroll to it did.
 */
export const coveredRefusal = (
  target: { ref: string } | SelectorOf,
  under: Covered,
  clean: Words['clean'],
  sent = false,
) =>
  new ToolError(
    `${'ref' in target ? coveredWords(under, clean) : `${showSelector(target)} names ${coveredWords(under, clean, true)}`}: a touch there lands on that`,
    'ref' in target ? 'STALE' : 'NOT_FOUND',
    'close what covers it (its own control, or back) or act in it',
    sent || undefined,
  );

/** What typing is for: of a label and the field named by it, a text goes into the field. */
const isField = (e: ScreenElement) => e.role === 'textField';

export type Aim = { ref?: string; x?: number; y?: number; selector?: SelectorOf };

/** What a touch's answer adds where a selector's text named its element by only a part of a paragraph. */
export const partly = (e: ScreenElement, sel: SelectorOf) =>
  inPart(e, sel)
    ? ` (only a part of its words: nothing here reads ${JSON.stringify(sel.text)} alone)`
    : '';

/**
 * An element as a touch aims at it, on the read it was found on; the keyboard is listed whole, and a touch on it would
 * type one key.
 */
function aimedAt(e: ScreenElement, clean: Words['clean'], screen: Screen) {
  if (e.ref === KEYBOARD_REF)
    throw new ToolError(
      `${KEYBOARD_REF} is the on-screen keyboard: type_text types, press_key enter presses its return key, and press_key hide_keyboard closes it`,
      'INVALID_ARGUMENT',
      undefined,
      false,
    );
  const named = (c: ScreenElement) => refName(c.ref, shownLabel(c, clean));
  // what the tree tells of each, which says what is drawn over what, as a device opened from code has it
  const listed = screen.list.indexOf(e);
  const family = withFamily(screen.list, screen.elements);
  const twin = family[listed];
  const { point, why, other } = twin
    ? touchPoint(twin, family, drawnIn(screen.elements))
    : touchPoint(e, screen.list);
  // the app of its window, which the list leaves to its family
  const { pkg } = twin ?? e;
  // a button the app has turned off takes the touch and does nothing, which its answer else calls a slow reaction
  const off =
    e.flags.includes('clickable') &&
    screen.elements.find((x) => x.ref === e.ref)?.enabled === false;
  if (!why || !other)
    return { point, name: `${named(e)}${off ? ', which is not enabled' : ''}`, pkg };
  const note = {
    own: ` by its own ${other.role} ${named(other)}`,
    // a tab bar takes a touch beside its tabs too: the one named may not stand at the middle
    clear: ` at ${point.x},${point.y}, ${holds(other.rect, e) ? `clear of ${named(other)} at its middle` : `above the bar of ${named(other)}`}`,
    covered: `, whose middle is ${named(other)}'s, which may take the touch`,
  }[why];
  return { point, name: `${named(e)}${note}`, pkg };
}

/**
 * How long a touch waits for a system window over its element to go, as a heads-up banner goes by itself: one of
 * Messages stood about 5.6 s in the reads of an Android 37 emulator, and one that has just come is waited out.
 */
const SYSTEM_OVER_MS = 8_000;

/**
 * The system overlay of another app than `pkg`, the element's, that a touch at `p` lands on in the element's stead, as
 * the read tells it: a bar, a keyboard or anything always there is none.
 */
const systemOver = (screen: Screen, pkg: string | undefined, p: Point) => {
  const w = screen.tree.windows[windowAt(screen.tree, p) ?? -1];
  return pkg !== undefined && w?.overlay === true && w.pkg !== pkg ? w : undefined;
};

/**
 * The element a target names and the touch aimed at it, once no system window stands over that point: a heads-up
 * banner of Messages over the fixture's field took a typing's touch and opened Messages. One still there after
 * SYSTEM_OVER_MS is refused with nothing sent; with none, the read the element was found on is all the look costs.
 */
async function clearAim(
  s: Session,
  target: { ref: string } | SelectorOf,
  words: Words,
  typing: boolean,
) {
  const how = typing ? 'typing' : 'a touch';
  const look = async () => {
    const got = await found(s, target, words, typing);
    const asks = alertOver(s.device.platformScreen, got.screen, got.element.ref);
    if (asks) throw alertRefusal(asks, how);
    const aimed = aimedAt(got.element, words.clean, got.screen);
    return { got, aimed, over: systemOver(got.screen, aimed.pkg, aimed.point) };
  };
  const first = await look();
  if (!first.over) return first;
  const { pkg: own, point } = first.aimed;
  await s.until((now) => !systemOver(now, own, point), SYSTEM_OVER_MS);
  const then = await look();
  if (!then.over) return then;
  const { pkg, b } = then.over;
  const { x, y } = then.aimed.point;
  throw new ToolError(
    `${how} at ${x},${y} would land on a system window of ${pkg ?? 'no app'} (a banner, a panel or a dialog) at ${b[0]},${b[1]} to ${b[2]},${b[3]}, over ${then.aimed.name}, which stood there for ${SYSTEM_OVER_MS / 1000} s: no touch was sent`,
    // not NOT_FOUND, by which a selector's touch closes the keyboard and aims again: a key sent, and a second wait
    'STALE',
    'read the screen and try again',
    false,
  );
}

/** Where a touch goes and what its answer calls it; `on`: the read a selector found it on, which the touch is compared with. */
export type Aimed = { point: Point; name: string; on?: string };

/**
 * The point of a ref (on the device's current screen), a selector or x,y. One not there is waited for a moment, by the
 * rule a device opened from code aims by, and one still not there is said with its words and what is there in its place.
 * `typing`: of several matches the only field is the one meant.
 */
export async function aim(s: Session, a: Aim, words: Words, typing = false): Promise<Aimed> {
  const target = a.ref ? { ref: a.ref } : a.selector;
  if (!target) {
    if (a.x === undefined || a.y === undefined)
      throw new ToolError(
        'give a ref, a selector, or x and y',
        'INVALID_ARGUMENT',
        NAME_AN_ELEMENT,
      );
    return { point: { x: a.x, y: a.y }, name: `${a.x},${a.y}` };
  }
  const { got, aimed } = await clearAim(s, target, words, typing);
  if (!a.selector || a.ref) return aimed;
  return {
    ...aimed,
    name: `${aimed.name}${partly(got.element, a.selector)}`,
    on: got.screen.hash,
  };
}

/** The read a refusal of `found` was decided on: what its answer shows, so that the two say the same. */
const decided = new WeakMap<ToolError, Screen>();
export const refusedOn = (e: ToolError) => decided.get(e);

/** An element a target named, on the screen it was found on. */
export type Found = { element: ScreenElement; screen: Screen };

const finding = new AsyncLocalStorage<{ found?: Found }>();

/**
 * `work`, with `into` given the last element a target found in it named: what a touch went to, after a keyboard it
 * closed or a window that came in front, for a recording to name as the touch did.
 */
export const noteFound = <T>(into: { found?: Found }, work: () => Promise<T>) =>
  finding.run(into, work);

/**
 * The element a ref or a selector names on the screen just now, with that screen. One not there is waited for a moment,
 * and one still not there is refused with its words and what is there in its place.
 */
export async function found(
  s: Session,
  target: { ref: string } | SelectorOf,
  words: Words,
  typing = false,
): Promise<{ element: ScreenElement; screen: Screen }> {
  const { clean, line, offer } = words;
  const only = typing ? isField : undefined;
  let got = await seek(
    { now: () => s.justNow(), until: (met, ms) => s.until(met, ms) },
    target,
    READS,
    NO_MATCH_WAIT_MS,
    only,
  );
  // another app in front on the wait's last read may be gone on the next, as an iPhone's runner read the home screen app
  // a moment while the app was in front (1 tap of 2, iOS 27.2): it is read once more, and a refusal is of that read. A
  // system alert stays until it is answered
  if (!('element' in got) && got.screen && away(s, got.screen) && !alertInFront(s, got.screen)) {
    const again = await s.read().catch(() => undefined);
    if (again) got = seekOn(again, target, READS, only);
  }
  if ('element' in got) {
    const into = finding.getStore();
    if (into) into.found = { element: got.element, screen: got.screen };
    return got;
  }
  const on = got.screen;
  if (!on) throw new ToolError('the screen could not be read', 'NOT_FOUND', UNREAD);
  try {
    if (got.under) throw coveredRefusal(target, got.under, clean);
    if ('ref' in target) {
      const was = s.refWords.get(target.ref);
      throw new ToolError(
        `${missed(s, on, undefined, words).over}${STALE}: ${target.ref}${was ? ` ${JSON.stringify(clean(was))}` : ''} is not on this screen${was ? offer(on.list, was) : ''}`,
        'STALE',
        STALE_HINT,
      );
    }
    // several, or an index past the last: refused with the matches listed
    if (got.miss !== 'none') pick(got.hits, target, line);
    const why = missed(s, on, target.text ?? target.id, words);
    throw new ToolError(
      `${why.over}no element matches ${showSelector(target)} after ${NO_MATCH_WAIT_MS} ms${why.said}`,
      'NOT_FOUND',
      why.hint ?? NO_MATCH_HINT,
    );
  } catch (e) {
    if (e instanceof ToolError) decided.set(e, on);
    throw e;
  }
}
