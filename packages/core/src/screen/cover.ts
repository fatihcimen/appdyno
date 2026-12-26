import { must } from '../must.js';
import type { Image } from '../png.js';
import { familyOf, type Rect, type UiElement } from './elements.js';
import { shownLabel, type ScreenElement } from './model.js';
import { refName } from './touch.js';

/** How far, in tap units, an element may stand out of what covers it: each box is rounded by itself. */
const SLACK = 2;

const within = (a: Rect, b: Rect) =>
  a.x >= b.x - SLACK &&
  a.y >= b.y - SLACK &&
  a.x + a.width <= b.x + b.width + SLACK &&
  a.y + a.height <= b.y + b.height + SLACK;

const area = (r: Rect) => r.width * r.height;

/** What of `r` lies in `w`; `r` itself where `w` is not known. */
const clipped = (r: Rect, w: Rect | undefined) => {
  if (!w) return r;
  const x = Math.max(r.x, w.x);
  const y = Math.max(r.y, w.y);
  const right = Math.min(r.x + r.width, w.x + w.width);
  const bottom = Math.min(r.y + r.height, w.y + w.height);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
};

const shown = (e: UiElement): e is UiElement & { rect: Rect } =>
  e.visible !== false && !!e.rect && e.rect.width > 0 && e.rect.height > 0;

/**
 * What views drawn over them in their window cover, by index, each with the view that does. `sure`: a panel covers it, a
 * view that takes a touch with something of its own over the element's box, its words or a view it holds as large, or a
 * row of a list that holds words anywhere, as a drawer's, whose words stand at one side of it; or panels that hold it
 * between them, as two rows of a list over a button behind them: a touch there lands on a panel, which is what a
 * person sees. `unsure`: only a view as wide as the screen does, as a
 * screen kept over a drawer, or a host as large as the screen that draws a snackbar at its foot and nothing else, or a
 * list whose rows begin below its top: whether it hides what is under it, only the picture tells. Each by the tree's
 * drawing order, with the element's part on the screen (`win`) inside the view's box. Nothing is covered where the tree
 * gives no order, as iOS's (`laterOver` reads it) and a web view's do not, nor by siblings of the same order, nor by a smaller view that
 * draws nothing there, as one that takes a touch outside a popup or holds a hint in a corner: what is under it is seen
 * through it.
 */
export function coversOf(
  elements: UiElement[],
  win?: Rect,
): { sure: Map<number, number>; unsure: Map<number, number> } {
  const sure = new Map<number, number>();
  const unsure = new Map<number, number>();
  if (!elements.some((e) => e.z !== undefined)) return { sure, unsure };
  const kids = new Map<number, number[]>();
  elements.forEach((e, i) => {
    if (e.parent !== undefined && shown(e)) kids.set(e.parent, [...(kids.get(e.parent) ?? []), i]);
  });
  // a view it holds, at any depth, whose box holds `r`
  const holdsOver = (p: number, r: Rect): boolean =>
    (kids.get(p) ?? []).some(
      (k) => within(r, must(elements[k]?.rect, 'its box')) || holdsOver(k, r),
    );
  // a row's words count where the screen's edge cuts them off too; a row with none is a gap what is under it is seen by
  const holders = wordHolders(elements);
  const row = (i: number) =>
    !!elements[must(elements[i], 'a view').parent ?? -1]?.scrollable && holders.has(i);
  const wide = (e: UiElement & { rect: Rect }) => !!win && e.rect.width >= win.width - SLACK;
  const over = drawnAfter(elements);
  const views = elements.flatMap((e, i) =>
    shown(e) && (e.clickable || wide(e))
      ? [{ i, rect: e.rect, takes: !!e.clickable, words: !!(e.label || e.text), wide: wide(e) }]
      : [],
  );
  const at = byPlace(views, win);
  elements.forEach((e, i) => {
    if (!shown(e)) return;
    const r = clipped(e.rect, win);
    if (area(r) === 0) return;
    // of several, a panel before a view that may draw nothing, and the largest: the panel as a whole is what is seen
    let by: { i: number; rect: Rect; sure: boolean } | undefined;
    // the panels over a part of it, as rows of a list drawn over a button that two of them hold between them
    const parts: { i: number; rect: Rect; part: number }[] = [];
    for (const v of at(r)) {
      const part = clipped(r, v.rect);
      if (v.i === i || area(part) === 0 || !over(v.i, i)) continue;
      const panel = v.takes && (v.words || row(v.i) || holdsOver(v.i, part));
      if (panel) parts.push({ i: v.i, rect: v.rect, part: area(part) });
      if ((!panel && !v.wide) || !within(r, v.rect)) continue;
      if (!by || (panel && !by.sure) || (panel === by.sure && area(v.rect) > area(by.rect)))
        by = { i: v.i, rect: v.rect, sure: panel };
    }
    if (
      !by?.sure &&
      parts.length > 1 &&
      covering(
        r,
        parts.map((p) => p.rect),
      )
    ) {
      const most = parts.reduce((a, b) => (b.part > a.part ? b : a));
      by = { i: most.i, rect: most.rect, sure: true };
    }
    if (by) (by.sure ? sure : unsure).set(i, by.i);
  });
  return { sure, unsure };
}

/** The elements that hold words at any depth, by index, shown or not. */
function wordHolders(elements: UiElement[]) {
  const held = new Set<number>();
  for (const e of elements) {
    if (!e.label && !e.text) continue;
    for (let p = e.parent; p !== undefined && !held.has(p); p = elements[p]?.parent) held.add(p);
  }
  return held;
}

/** Whether boxes, each standing out by `SLACK` for its rounding, together hold the whole of `r`. */
function covering(r: Rect, boxes: Rect[]): boolean {
  const grown = boxes.map((b) => ({
    x0: b.x - SLACK,
    x1: b.x + b.width + SLACK,
    y0: b.y - SLACK,
    y1: b.y + b.height + SLACK,
  }));
  const edges = [r.x, r.x + r.width, ...grown.flatMap((b) => [b.x0, b.x1])]
    .filter((x) => x >= r.x && x <= r.x + r.width)
    .sort((a, b) => a - b);
  // each strip between two edges is held from its top to its foot
  for (let k = 0; k + 1 < edges.length; k++) {
    const mid = (must(edges[k], 'an edge') + must(edges[k + 1], 'an edge')) / 2;
    if (mid === edges[k]) continue;
    let y = r.y;
    for (const b of grown.filter((g) => g.x0 <= mid && mid <= g.x1).sort((a, c) => a.y0 - c.y0)) {
      if (b.y0 > y) break;
      y = Math.max(y, b.y1);
    }
    if (y < r.y + r.height) return false;
  }
  return true;
}

/** The cells a place index cuts the screen into, across and down: a cell holds the views over any part of it. */
const COLS = 8;
const ROWS = 16;

/**
 * The views over any part of a box, out of an index by place: a screen of 5,000 cells, each a view that takes a touch,
 * asks of a few for each, not of all.
 */
function byPlace<V extends { rect: Rect }>(views: V[], win: Rect | undefined): (r: Rect) => V[] {
  if (!win) return () => views;
  const col = (x: number) =>
    Math.min(COLS - 1, Math.max(0, Math.floor(((x - win.x) * COLS) / win.width)));
  const row = (y: number) =>
    Math.min(ROWS - 1, Math.max(0, Math.floor(((y - win.y) * ROWS) / win.height)));
  const cells: V[][] = Array.from({ length: COLS * ROWS }, () => []);
  const each = (r: Rect, f: (cell: number) => void) => {
    for (let y = row(r.y); y <= row(r.y + r.height); y++)
      for (let x = col(r.x); x <= col(r.x + r.width); x++) f(y * COLS + x);
  };
  for (const v of views) each(v.rect, (c) => cells[c]?.push(v));
  return (r) => {
    const found = new Set<V>();
    each(r, (c) => {
      for (const v of cells[c] ?? []) found.add(v);
    });
    return [...found];
  };
}

/**
 * Where the tree tells no drawing order, as iOS's does not, what a panel drawn over the rest may cover, each by its index
 * with the panel's words over it, of `listed`, the elements a read lists with words, by index, those `inOrder` allows.
 * The topmost words over one given before them stand on a panel: words given after a part of the tree they lie inside,
 * as a player's title after the list it is kept over, that meet words that part holds, and are no copy of them. Every one
 * given before them that reaches below their top may lie under that panel. Unsure all: whether the panel hides them, or
 * draws nothing there and is seen through, only the picture tells, with the panel's own words left out of it
 * (`looksOf`). A link in a paragraph that wraps meets the words before it, which hold nothing: it stands on nothing.
 */
export function laterOver(
  elements: UiElement[],
  listed: number[],
  win: Rect | undefined,
  inOrder: (i: number) => boolean,
): Map<number, number> {
  const part = parting(elements);
  const words = (i: number) => elements[i]?.label || elements[i]?.text;
  const boxes = listed.flatMap((i) => {
    const e = must(elements[i], 'a listed element');
    const r = shown(e) && inOrder(i) ? clipped(e.rect, win) : undefined;
    return r && r.width > SLACK && r.height > SLACK ? [{ i, r }] : [];
  });
  const meet = (a: Rect, b: Rect) => {
    const c = clipped(a, b);
    return c.width > SLACK && c.height > SLACK;
  };
  // siblings in the order the tree gives them, as the list's own order is
  const after = (p: number, i: number) => {
    const [a, b] = part(p, i) ?? [];
    return a !== undefined && b !== undefined && a > b ? b : undefined;
  };
  const stands = (o: (typeof boxes)[number]) =>
    boxes.some((e) => {
      const under = meet(e.r, o.r) ? after(o.i, e.i) : undefined;
      const box = under === undefined ? undefined : elements[under]?.rect;
      return !!box && under !== e.i && within(o.r, box) && words(e.i) !== words(o.i);
    });
  let top: (typeof boxes)[number] | undefined;
  for (const o of boxes) if ((!top || o.r.y < top.r.y) && stands(o)) top = o;
  if (!top) return new Map();
  const panel = top;
  return new Map(
    boxes.flatMap(({ i, r }) =>
      after(panel.i, i) !== undefined && r.y + r.height > panel.r.y + SLACK
        ? [[i, panel.i] as const]
        : [],
    ),
  );
}

/** What a look at an element of `maybe` judges it by, beside its own box. */
export type LookBoxes = {
  /** The box of the words it holds, as a cell's text: where they show, it is seen however little of the row shows. */
  words?: Rect;
  /** Words of the panel drawn over it, which a look leaves out: what they draw there is the panel's. */
  over?: Rect[];
};

/**
 * By index, what a look at each of `maybe` takes beside its box. `words`: the box of the words it holds of its own, all
 * of them. `over`: words of `listed`, none of `maybe`, given after a part of the tree that holds the element, that meet
 * its box and do not hold it: a panel's words over a row it may hide. On an iPhone 13 Pro Max a panel's "Comments" lay
 * over a row its picture showed nothing else of, and on a simulator a UIKit row whose words' top showed above a view
 * held no more of its own than a pixel in 200 of the row.
 */
export function looksOf(
  elements: UiElement[],
  maybe: ReadonlyMap<number, number>,
  listed: number[],
): Map<number, LookBoxes> {
  const part = parting(elements);
  const { descendants } = familyOf(elements);
  const later = (p: number, i: number) => {
    const [a, b] = part(p, i) ?? [];
    return a !== undefined && b !== undefined && a > b;
  };
  const panel = listed.filter((j) => !maybe.has(j) && shown(must(elements[j], 'a listed element')));
  const out = new Map<number, LookBoxes>();
  for (const i of maybe.keys()) {
    const r = elements[i]?.rect;
    if (!r) continue;
    const over = panel.flatMap((j) => {
      const box = must(elements[j]?.rect, 'a shown element');
      const c = clipped(box, r);
      // a box that holds the row, as a toolbar's, is around it, not words over it
      return later(j, i) && !within(r, box) && c.width > SLACK && c.height > SLACK ? [box] : [];
    });
    const own = descendants(i).flatMap((d) => {
      const e = must(elements[d], 'an element');
      const c = (e.label || e.text) && shown(e) ? clipped(e.rect, r) : undefined;
      return c && area(c) > 0 ? [c] : [];
    });
    const words = own.length ? around(own) : undefined;
    if (over.length || words) out.set(i, { ...(words && { words }), ...(over.length && { over }) });
  }
  return out;
}

/** The box around all of `boxes`. */
const around = (boxes: Rect[]): Rect => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
};

/**
 * Into `covers`, what of `maybe` a picture showed nothing of (`blank`), with all it holds, as a row's words the list folds
 * into the row; and a holder of `maybe` named by no words of its own, all of whose words that covers: none is seen.
 */
export function coverBlank(
  elements: UiElement[],
  covers: Map<number, number>,
  maybe: ReadonlyMap<number, number>,
  blank: (i: number, by: number) => boolean,
) {
  const shut = [...maybe].filter(([i, by]) => blank(i, by));
  if (!shut.length) return;
  const { descendants } = familyOf(elements);
  const cover = (i: number, by: number) => {
    for (const d of [i, ...descendants(i)]) if (!covers.has(d)) covers.set(d, by);
  };
  for (const [i, by] of shut) cover(i, by);
  const worded = (i: number) => !!(elements[i]?.label || elements[i]?.text);
  for (const [i, by] of maybe) {
    const words = worded(i) || covers.has(i) ? [] : descendants(i).filter(worded);
    if (words.length && words.every((d) => covers.has(d))) cover(i, by);
  }
}

/** Whether `p` is drawn after `i`: where their paths from the window's root part, `p`'s side has the higher `z`. */
function drawnAfter(elements: UiElement[]) {
  const part = parting(elements);
  return (p: number, i: number): boolean | undefined => {
    const [a, b] = part(p, i) ?? [];
    const za = a === undefined ? undefined : elements[a]?.z;
    const zb = b === undefined ? undefined : elements[b]?.z;
    return za === undefined || zb === undefined || za === zb ? undefined : za > zb;
  };
}

/** `drawnAfter` of two listed elements of one read, by their refs, for a touch on one to say what is over it. */
export function drawnLater(elements: UiElement[]) {
  const at = new Map(elements.map((e, i) => [e.ref, i] as const));
  const over = drawnAfter(elements);
  return (c: { ref: string }, e: { ref: string }) => {
    const [p, i] = [at.get(c.ref), at.get(e.ref)];
    return p === undefined || i === undefined ? undefined : over(p, i);
  };
}

/**
 * Where the paths of `p` and `i` from the window's root part: the two siblings, `p`'s side first; none in another window,
 * or where one holds the other.
 */
function parting(elements: UiElement[]) {
  const paths = new Map<number, number[]>();
  const path = (i: number): number[] => {
    const known = paths.get(i);
    if (known) return known;
    const up = must(elements[i], `element ${i}`).parent;
    const p = [...(up === undefined ? [] : path(up)), i];
    paths.set(i, p);
    return p;
  };
  return (p: number, i: number): [number, number] | undefined => {
    const a = path(p);
    const b = path(i);
    let k = 0;
    while (k < a.length && k < b.length && a[k] === b[k]) k++;
    if (k === 0 || k >= a.length || k >= b.length) return undefined;
    return [must(a[k], 'a step'), must(b[k], 'a step')];
  };
}

/** An element a view drawn over it leaves out of the list, as the list would name it, with the view's own entry. */
export type Covered = ScreenElement & { by: ScreenElement };

/**
 * The covered as they would be listed, out of `all`, the list of every element with a ref, with what covers each: a
 * selector or a ref that names one of them is refused for it, and not as one not there.
 */
export function coveredIn(
  elements: UiElement[],
  all: ScreenElement[],
  covers: Map<number, number>,
): Covered[] {
  const at = new Map(elements.map((e, i) => [e.ref, i] as const));
  const entry = new Map(all.map((e) => [at.get(e.ref), e] as const));
  return all.flatMap((e) => {
    const p = covers.get(at.get(e.ref) ?? -1);
    const by = p === undefined ? undefined : entry.get(p);
    return by ? [{ ...e, by }] : [];
  });
}

type Named = Pick<ScreenElement, 'ref' | 'label' | 'whole' | 'id' | 'role'>;

/** A covered element and what covers it, as a refusal says them: by ref and words, or the view's kind where it has none. */
export function coveredWords(
  under: Named & { by: Named },
  clean: (s: string) => string = (s) => s,
): string {
  const name = (e: Named) => {
    const words = shownLabel(e, clean) || clean(e.id ?? '');
    return words ? refName(e.ref, words) : `${e.ref} ${e.role}`;
  };
  return `${name(under)} is covered by ${name(under.by)}, drawn over it`;
}

/** How far a pixel's channel may stand from the box's first before the box shows something there. */
const INK = 24;

/** The band around a box, in the picture's pixels, that the box must match to show nothing of its own. */
const RING = 3;

/**
 * Whether the box `r`, in tap units of a picture `scale` pixels to one, shows nothing of its own: one colour alone, a
 * pixel in 200 apart at most, and the band around it the same colour, a pixel in 10 apart at most. An element named
 * there draws none of its words where a person would see them, and what it lies under hides it. Words drawn there, an
 * image, a gradient, a scrim that dims it, or a swatch of one colour on another, are something shown: it is kept.
 * What `over` covers, the words of what is drawn over it (`looksOf`), is none of its own, and is not looked at.
 */
export function blankIn(img: Image, r: Rect, scale: number, over: Rect[] = []): boolean {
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
  if (x1 <= x0 || y1 <= y0) return false;
  const { data, channels: c, width, height } = img;
  // the colour of its first pixel that nothing over it covers
  let start = -1;
  for (let k = 0; start < 0 && k < (x1 - x0) * (y1 - y0); k++) {
    const [x, y] = [x0 + (k % (x1 - x0)), y0 + Math.floor(k / (x1 - x0))];
    if (!masked(x, y)) start = y * width + x;
  }
  if (start < 0) return false;
  const first = start * c;
  const apart = (x: number, y: number) => {
    const p = (y * width + x) * c;
    for (let k = 0; k < 3; k++)
      if (Math.abs(must(data[p + k], 'a sample') - must(data[first + k], 'a sample')) > INK)
        return true;
    return false;
  };
  let inside = 0;
  let seen = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (masked(x, y)) continue;
      seen++;
      if (apart(x, y)) inside++;
    }
  if (inside * 200 > seen) return false;
  let ring = 0;
  let around = 0;
  for (let y = Math.max(0, y0 - RING); y < Math.min(height, y1 + RING); y++)
    for (let x = Math.max(0, x0 - RING); x < Math.min(width, x1 + RING); x++) {
      if ((x >= x0 && x < x1 && y >= y0 && y < y1) || masked(x, y)) continue;
      ring++;
      if (apart(x, y)) around++;
    }
  return around * 10 <= ring;
}
