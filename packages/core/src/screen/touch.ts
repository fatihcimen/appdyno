import type { Point } from '@appdyno/protocol';
import { holds } from './drawn.js';
import type { Rect, UiElement } from './elements.js';
import { bare, type ScreenElement } from './model.js';

/** What the rules of a touch read of an element: `order` and `parent` where `withFamily` gave them. */
export type Touchable = Pick<
  ScreenElement,
  'role' | 'label' | 'whole' | 'rect' | 'x' | 'y' | 'flags' | 'order' | 'parent'
>;

/** `a` lies wholly inside `b`, or stands out of it by no more than `slack`. */
const within = (a: Rect, b: Rect, slack = 0) =>
  a.x >= b.x - slack &&
  a.y >= b.y - slack &&
  a.x + a.width <= b.x + b.width + slack &&
  a.y + a.height <= b.y + b.height + slack;

const area = (r: Rect) => r.width * r.height;

/**
 * How far a control's own text may stand out of it: each frame is rounded by itself, and an iOS button 21 high held its
 * label 22 high, 1 above it.
 */
const OWN_TEXT_SLACK = 2;

/**
 * The one element a selector's matches name, with no index: a control and its own text inside it, with the same words
 * (an Android row), are one target, and so are a web link and its own text, which take the same box, where the one a
 * touch acts on is the target; and so are an icon and the text beside it, of the same words, where neither takes a touch.
 * With an index, the match at it. None where several stand apart, or the index is past the last.
 */
export function oneOf<E extends Touchable>(hits: E[], index?: number): E | undefined {
  if (index !== undefined) return hits[index];
  const inside = (a: E, b: E) =>
    a !== b && area(a.rect) < area(b.rect) && within(a.rect, b.rect, OWN_TEXT_SLACK);
  const boxed = new Map<string, E>();
  for (const e of hits) {
    const box = `${e.rect.x},${e.rect.y},${e.rect.width},${e.rect.height}`;
    const had = boxed.get(box);
    if (!had || (!had.flags.includes('clickable') && e.flags.includes('clickable')))
      boxed.set(box, e);
  }
  const placed = [...boxed.values()];
  const words = (e: E) => (e.whole ?? e.label).length;
  // a panel that takes a touch and is named by every row inside it, as a list's frame, holds a row's words among others':
  // the row they name is meant, not the panel's middle, and two such rows are two targets; the only row of such a list
  // has all of its words, and is known by its place: as wide as the frame, whose middle is clear of it
  const alone = (a: E, o: E) =>
    words(a) === words(o) && a.rect.width >= o.rect.width * 0.9 && !holds(a.rect, o);
  const meant = (o: E): E | undefined => {
    const rows = placed.filter(
      (a) => inside(a, o) && a.flags.includes('clickable') && (words(a) < words(o) || alone(a, o)),
    );
    const [row, ...more] = rows.filter((a) => !rows.some((b) => inside(a, b)));
    if (!row) return o;
    return more.length > 0 ? undefined : meant(row);
  };
  const outer = placed.filter((a) => !placed.some((b) => inside(a, b))).map(meant);
  if (!outer.every((e): e is E => e !== undefined)) return undefined;
  const [first] = outer;
  if (!first || outer.length === 1) return first;
  // an icon and the text beside it on its line, of the same words and neither taking a touch itself, as a search box
  // holds them: one thing said twice, and its text is the target
  const icon = outer.find((e) => e.role === 'image');
  const text = outer.find((e) => e.role === 'text');
  const beside =
    outer.length === 2 &&
    !!icon &&
    !!text &&
    icon.label === text.label &&
    !outer.some((e) => e.flags.includes('clickable')) &&
    Math.abs(icon.y - text.y) <= Math.max(icon.rect.height, text.rect.height) / 2 &&
    (icon.rect.x + icon.rect.width <= text.rect.x || text.rect.x + text.rect.width <= icon.rect.x);
  return beside ? text : undefined;
}

const web = (e: Touchable) => e.flags.includes('web');

/** What stands in a web page as one box, however high: a button as high as two lines is no link over two. */
const ONE_BOX = new Set(['button', 'textField', 'image', 'switch', 'checkbox']);

/**
 * Where a touch on `e` lands: its middle, but on a web element over two lines, as a link that wraps, its first line's
 * end, where the middle of its box is the text between the lines. A line is as tall as most of the page's elements.
 */
export function landing(e: Touchable, list: Touchable[]): Point {
  if (!web(e) || ONE_BOX.has(e.role)) return { x: e.x, y: e.y };
  const heights = new Map<number, number>();
  for (const w of list)
    if (web(w) && w.label && w.rect.height > 0)
      heights.set(w.rect.height, (heights.get(w.rect.height) ?? 0) + 1);
  const [line] = [...heights].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [];
  if (!line || e.rect.height < line * 1.6 || e.rect.height > line * 2.6) return { x: e.x, y: e.y };
  return {
    x: Math.round(e.rect.x + e.rect.width - Math.max(4, line / 4)),
    y: Math.round(e.rect.y + line / 2),
  };
}

/**
 * The element of a ref: one of the list, else one the list leaves out that the whole tree gives, as a container, at its
 * middle as a listed one is. It has no words of its own, or the list would hold it; none that a panel covers.
 */
export function byRef(
  x: { list: ScreenElement[]; elements: UiElement[]; covered?: { ref: string }[] },
  ref: string,
): ScreenElement | undefined {
  const listed = x.list.find((e) => e.ref === ref);
  if (listed) return listed;
  if (x.covered?.some((c) => c.ref === ref)) return undefined;
  const el = x.elements.find((e) => e.ref === ref);
  const rect = el?.rect;
  if (!el || !rect) return undefined;
  const at = { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
  return {
    ref,
    role: bare(el.type),
    label: '',
    name: '',
    nameKind: 'position',
    rect,
    ...at,
    flags: [],
  };
}

/**
 * The roles of a row that holds its own control of that role, as SwiftUI's Toggle: its middle is its label. An iOS cell
 * that holds one such control is its row too.
 */
const TOGGLES = new Set(['switch', 'checkbox']);
/** Where along its long side a control is touched when a smaller one has its middle. */
const ASIDE = [0.25, 0.75, 0.1, 0.9];

/**
 * Where a touch on an element goes. `own`: on its own switch, `other`, where the row's middle is its label, as is a
 * cell's that holds one switch. `clear`: at a point clear of `other`, a smaller control of other words at its middle,
 * which would take the touch (a mini player's Pause), or above a tab bar over its middle, `other` the nearest tab.
 * `covered`: at its middle still, and `other` may take the touch: no point of it is clear of such controls, or `other` is
 * drawn over it there, as a search bar over a row under it.
 */
export type TouchPoint<E extends Touchable = ScreenElement> = {
  point: Point;
  why?: 'own' | 'clear' | 'covered';
  other?: E;
};

/** `c` is held by `e` in the tree, through what is listed between them. */
function heldBy<E extends Touchable>(list: E[], e: E, c: E) {
  for (let up = c.parent; up !== undefined; up = list[up]?.parent) if (list[up] === e) return true;
  return false;
}

/** Where a touch on a listed control goes where its middle is not its own. */
function ownPoint<E extends Touchable>(e: E, list: E[]): TouchPoint<E> | undefined {
  if (!list.includes(e) || !e.flags.includes('clickable') || e.flags.includes('web')) return;
  const smaller = list.filter(
    (c) => c !== e && within(c.rect, e.rect) && area(c.rect) * 2 <= area(e.rect),
  );
  // its switch may stand out of it: an iOS 26 switch, 63 wide, ends 2 past the row that holds it
  const toggles = list
    .filter(
      (c) =>
        c !== e &&
        TOGGLES.has(c.role) &&
        (c.role === e.role || e.role === 'cell') &&
        holds(e.rect, c) &&
        area(c.rect) * 2 <= area(e.rect),
    )
    .sort((a, b) => area(a.rect) - area(b.rect));
  const [innermost] = toggles;
  // one switch, in the rows that hold it: two that stand apart are not the row's own
  const own = innermost && toggles.every((c) => holds(c.rect, innermost)) ? innermost : undefined;
  if (own) return { point: { x: own.x, y: own.y }, why: 'own', other: own };
  // its own words past the list's cut are its own still
  const words = (c: E) => c.whole ?? c.label;
  // one from another part of the tree lies under it there, as a row scrolled under a floating tab bar lies under a
  // tab, whose bar takes the touch: what is its own, or its container's, is
  const controls = smaller.filter(
    (c) =>
      c.flags.includes('clickable') &&
      !(words(c) && words(e).includes(words(c))) &&
      (c.parent === e.parent || heldBy(list, e, c)),
  );
  const over = controls.find((c) => holds(c.rect, e));
  if (!over) return;
  const { x, y, width, height } = e.rect;
  const free = ASIDE.map((f) =>
    width >= height
      ? { x: Math.round(x + width * f), y: e.y }
      : { x: e.x, y: Math.round(y + height * f) },
  ).find((p) => !controls.some((c) => holds(c.rect, p)));
  return free
    ? { point: free, why: 'clear', other: over }
    : { point: { x: e.x, y: e.y }, why: 'covered', other: over };
}

const takesTouch = (e: Touchable) => e.flags.includes('clickable') || e.role === 'textField';

const sameBox = (a: Rect, b: Rect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * What a read's tree tells of two of its elements: whether the first is drawn `later`, so over the other, at a point,
 * undefined where it does not tell; and the boxes of the two views their paths from the root part at, none where one
 * holds the other. `bar`: the tab bar over a screen that holds `e` at a point, and which elements are the bar's.
 */
export type Drawn<E> = {
  bar?: (e: E, p: Point) => { rect: Rect; holds: (c: E) => boolean } | undefined;
  later: (c: E, e: E, p: Point) => boolean | undefined;
  sides: (c: E, e: E) => [Rect, Rect] | undefined;
};

/**
 * The control drawn over `e` at `p`, the last drawn where several are: one that takes a touch, as a field does, is
 * drawn after `e` by what `later` tells of the two, else by its tree's order (`order`), and is not inside it
 * (`parent`), nor `e` again in the same box, as a row and the button of its words at its very place are one. None where
 * the list has no order: its place in the list says nothing of what is on top, as a read lists a tree level by level.
 * Nor one that holds the whole list, whose place says nothing either: Flutter gives a dialog's barrier after the dialog,
 * for a screen reader to read it last, under it. Nor of two elements of a web page, which places them as it likes, as
 * `webPoint` has it: over those the app's own bar counts.
 */
function drawnOver<E extends Touchable>(
  e: E,
  list: E[],
  p: Point,
  later?: Drawn<E>['later'],
): E | undefined {
  if (e.order === undefined) return undefined;
  const after = (c: E, o: E) => later?.(c, o, p) ?? (c.order ?? -1) > (o.order ?? -1);
  const whole = (c: E) => list.every((o) => within(o.rect, c.rect));
  let top: E | undefined;
  for (const c of list)
    if (
      c !== e &&
      c.order !== undefined &&
      after(c, e) &&
      (!top || after(c, top)) &&
      !(web(e) && web(c)) &&
      takesTouch(c) &&
      holds(c.rect, p) &&
      !sameBox(c.rect, e.rect) &&
      !heldBy(list, e, c) &&
      !whole(c)
    )
      top = c;
  return top;
}

/** A strip thinner than this is an edge: boxes are rounded, and what is seen of a page's element ends short of its box. */
const STRIP = 8;

/** The middle of the largest strip of `r` that `over` leaves free, above, below or beside it. */
function besides(r: Rect, over: Rect): Point | undefined {
  const [right, bottom] = [r.x + r.width, r.y + r.height];
  const [overRight, overBottom] = [over.x + over.width, over.y + over.height];
  const [strip] = [
    { ...r, height: over.y - r.y },
    { ...r, y: overBottom, height: bottom - overBottom },
    { ...r, width: over.x - r.x },
    { ...r, x: overRight, width: right - overRight },
  ]
    .filter((s) => s.width >= STRIP && s.height >= STRIP)
    .sort((a, b) => area(b) - area(a));
  return (
    strip && {
      x: Math.round(strip.x + strip.width / 2),
      y: Math.round(strip.y + strip.height / 2),
    }
  );
}

/**
 * Where a touch on `e`, of a web page, goes where another control of the page has its point `at` and neither holds the
 * other: a bar the page keeps over its rows, whose filter took the touch on a card half under it. No tree tells which of
 * the two is on top, so the touch goes to a part of `e` that the other's side of the page does not hold, right for both.
 * Where there is none, the smaller side is taken for the one on top, as a bar is over the rows, and may take the touch.
 * A side wholly in `e` is a part of it, as a card's price beside the link laid over all of the card: it is no reason to
 * leave a point, nor to name it, but where the card has a part with none in it.
 */
function webPoint<E extends Touchable>(
  e: E,
  list: E[],
  at: Point,
  sides: Drawn<E>['sides'],
): TouchPoint<E> | undefined {
  if (!web(e)) return undefined;
  // a link over two lines keeps the point `landing` gave it: a strip of its box may be the text between them
  const middle = at.x === e.x && at.y === e.y;
  const others = list.filter(
    (c) => c !== e && web(c) && takesTouch(c) && !sameBox(c.rect, e.rect) && c.label !== e.label,
  );
  // what is at both points, as a link behind a whole row, makes neither the better one
  const elsewhere = others.filter((c) => !holds(c.rect, at));
  for (const other of others.filter((c) => holds(c.rect, at))) {
    const [its, own] = sides(other, e) ?? [];
    if (!its || !own) continue;
    const part = within(its, e.rect);
    const point = middle ? besides(e.rect, its) : undefined;
    const taken = (c: E, p: Point) => {
      const [side] = (holds(c.rect, p) && sides(c, e)) || [];
      return !!side && (part || !within(side, e.rect));
    };
    if (point && !elsewhere.some((c) => taken(c, point))) return { point, why: 'clear', other };
    if (!part && area(its) < area(own)) return { point: at, why: 'covered', other };
  }
  return undefined;
}

/**
 * Where a touch on `e` goes where its point `at` is under the tab bar at the screen's end: as on the part of it above the
 * bar, clear of the tab nearest its middle. The bar took it there, and beside its tabs as well, with nothing done.
 * iOS 26's bar floats, and lets a touch beside it by to what is behind: the part above is right for both.
 */
function abovePoint<E extends Touchable>(
  e: E,
  list: E[],
  at: Point,
  drawn: Drawn<E>,
): TouchPoint<E> | undefined {
  const bar = drawn.bar?.(e, at);
  const height = (bar?.rect.y ?? 0) - e.rect.y;
  if (!bar || height < STRIP) return undefined;
  const part = { ...e, rect: { ...e.rect, height }, y: Math.round(e.rect.y + height / 2) };
  const there = touchPoint(
    part,
    list.map((c) => (c === e ? part : c)),
    { ...drawn, bar: undefined },
  );
  if (there.why === 'own' || there.why === 'covered') return there;
  const far = (c: E) => Math.hypot(c.x - e.x, c.y - e.y);
  const [other] = list.filter((c) => takesTouch(c) && bar.holds(c)).sort((a, b) => far(a) - far(b));
  return { point: there.point, why: 'clear', ...(other && { other }) };
}

/**
 * Where a touch on `e`, one of `list`, goes: a point of its own where its middle is another control's, else `landing`,
 * with what is drawn over it there. The point does not move for that: a touch that lands today lands there still.
 */
export function touchPoint<E extends Touchable>(e: E, list: E[], drawn?: Drawn<E>): TouchPoint<E> {
  const own = ownPoint(e, list);
  const point = own?.point ?? landing(e, list);
  const above = drawn && abovePoint(e, list, point, drawn);
  if (above) return above;
  if (own) return own;
  const inPage = drawn && webPoint(e, list, point, drawn.sides);
  if (inPage) return inPage;
  const over = drawnOver(e, list, point, drawn?.later);
  return over ? { point, why: 'covered', other: over } : { point };
}

/** An element as an answer names it: its ref and its words. */
export const refName = (ref: string, words: string) => `${ref} ${JSON.stringify(words)}`;

/**
 * What a touch calls the element of `ref`: `name`, which begins with its words at the touch, and where those are not
 * the words it was shown with, `was`, those too, as a ref of an older screen read as if the touch had renamed it.
 * `shownAs` writes that part, for a caller that says it in another language.
 */
export const withShownWords = (
  name: string,
  ref: string,
  was: string | undefined,
  shownAs = (words: string) => `(shown as ${JSON.stringify(words)})`,
) => (was === undefined || name.startsWith(refName(ref, was)) ? name : `${name} ${shownAs(was)}`);

/**
 * A touch's options where a selector found each of its targets on one read, `found`: the device compares the screen it
 * reaches with that read, not with the one before the call, which a window that came in front by itself has replaced
 * since. Options that name no read to compare with stay so.
 */
export const comparedWith = <O extends { before?: string }>(
  opts: O,
  ...found: (string | undefined)[]
): O => {
  const [on] = found;
  return opts.before && on && found.every((f) => f === on) ? { ...opts, before: on } : opts;
};
