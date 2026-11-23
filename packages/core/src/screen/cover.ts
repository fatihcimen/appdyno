import { must } from '../must.js';
import type { Rect, UiElement } from './elements.js';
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
 * What a panel drawn over them in their window covers, by index, each with the panel: a view that takes a touch with
 * something of its own over the element's box, its words or a view it holds as large, or panels that hold it between
 * them, as two rows of a list over a button behind them. A touch there lands on a panel, which is what a person sees.
 * Each by the tree's drawing order, with the element's part on the screen (`win`) inside the panel's box. Nothing is
 * covered where the tree gives no order, as iOS and a web view do not, nor by siblings of the same order, nor by a view
 * that draws nothing there, as one that takes a touch outside a popup or holds a hint in a corner, nor by a list, whose
 * rows may begin below its top: what is under it is seen through it.
 */
export function coversOf(elements: UiElement[], win?: Rect): Map<number, number> {
  const covers = new Map<number, number>();
  if (!elements.some((e) => e.z !== undefined)) return covers;
  const kids = new Map<number, number[]>();
  elements.forEach((e, i) => {
    if (e.parent !== undefined && shown(e)) kids.set(e.parent, [...(kids.get(e.parent) ?? []), i]);
  });
  // a view it holds, at any depth, whose box holds `r`
  const holdsOver = (p: number, r: Rect): boolean =>
    (kids.get(p) ?? []).some(
      (k) => within(r, must(elements[k]?.rect, 'its box')) || holdsOver(k, r),
    );
  const over = drawnAfter(elements);
  const views = elements.flatMap((e, i) =>
    shown(e) && e.clickable ? [{ i, rect: e.rect, words: !!(e.label || e.text) }] : [],
  );
  const at = byPlace(views, win);
  elements.forEach((e, i) => {
    if (!shown(e)) return;
    const r = clipped(e.rect, win);
    if (area(r) === 0) return;
    // of several, the largest: the panel as a whole is what is seen
    let by: { i: number; rect: Rect } | undefined;
    // the panels over a part of it, as rows of a list drawn over a button that two of them hold between them
    const parts: { i: number; rect: Rect; part: number }[] = [];
    for (const v of at(r)) {
      const part = clipped(r, v.rect);
      if (v.i === i || area(part) === 0 || !over(v.i, i) || !(v.words || holdsOver(v.i, part)))
        continue;
      parts.push({ i: v.i, rect: v.rect, part: area(part) });
      if (within(r, v.rect) && (!by || area(v.rect) > area(by.rect))) by = v;
    }
    if (
      !by &&
      parts.length > 1 &&
      covering(
        r,
        parts.map((p) => p.rect),
      )
    )
      by = parts.reduce((a, b) => (b.part > a.part ? b : a));
    if (by) covers.set(i, by.i);
  });
  return covers;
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

/** Whether `p` is drawn after `i`: where their paths from the window's root part, `p`'s side has the higher order. */
function drawnAfter(elements: UiElement[]) {
  const paths = new Map<number, number[]>();
  const path = (i: number): number[] => {
    const known = paths.get(i);
    if (known) return known;
    const up = must(elements[i], `element ${i}`).parent;
    const p = [...(up === undefined ? [] : path(up)), i];
    paths.set(i, p);
    return p;
  };
  return (p: number, i: number) => {
    const a = path(p);
    const b = path(i);
    let k = 0;
    while (k < a.length && k < b.length && a[k] === b[k]) k++;
    // another window, or one holds the other
    if (k === 0 || k >= a.length || k >= b.length) return false;
    const za = elements[must(a[k], 'a step')]?.z;
    const zb = elements[must(b[k], 'a step')]?.z;
    return za !== undefined && zb !== undefined && za > zb;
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
