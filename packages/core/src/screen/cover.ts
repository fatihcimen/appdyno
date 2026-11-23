import { must } from '../must.js';
import type { Image } from '../png.js';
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
 * What views drawn over them in their window cover, by index, each with the view that does. `sure`: a panel covers it, a
 * view that takes a touch with something of its own over the element's box, its words or a view it holds as large, or
 * panels that hold it between them, as two rows of a list over a button behind them: a touch there lands on a panel,
 * which is what a person sees. `unsure`: only a view as wide as the screen does, as a
 * screen kept over a drawer, or a host as large as the screen that draws a snackbar at its foot and nothing else, or a
 * list whose rows begin below its top: whether it hides what is under it, only the picture tells. Each by the tree's
 * drawing order, with the element's part on the screen (`win`) inside the view's box. Nothing is covered where the tree
 * gives no order, as iOS and a web view do not, nor by siblings of the same order, nor by a smaller view that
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
      const panel = v.takes && (v.words || holdsOver(v.i, part));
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

/** How far a pixel's channel may stand from the box's first before the box shows something there. */
const INK = 24;

/** The band around a box, in the picture's pixels, that the box must match to show nothing of its own. */
const RING = 3;

/**
 * Whether the box `r`, in tap units of a picture `scale` pixels to one, shows nothing of its own: one colour alone, a
 * pixel in 200 apart at most, and the band around it the same colour, a pixel in 10 apart at most. An element named
 * there draws none of its words where a person would see them, and what it lies under hides it. Words drawn there, an
 * image, a gradient, a scrim that dims it, or a swatch of one colour on another, are something shown: it is kept.
 */
export function blankIn(img: Image, r: Rect, scale: number): boolean {
  const x0 = Math.max(0, Math.round(r.x * scale) + 1);
  const y0 = Math.max(0, Math.round(r.y * scale) + 1);
  const x1 = Math.min(img.width, Math.round((r.x + r.width) * scale) - 1);
  const y1 = Math.min(img.height, Math.round((r.y + r.height) * scale) - 1);
  if (x1 <= x0 || y1 <= y0) return false;
  const { data, channels: c, width, height } = img;
  const first = (y0 * width + x0) * c;
  const apart = (x: number, y: number) => {
    const p = (y * width + x) * c;
    for (let k = 0; k < 3; k++)
      if (Math.abs(must(data[p + k], 'a sample') - must(data[first + k], 'a sample')) > INK)
        return true;
    return false;
  };
  let inside = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (apart(x, y)) inside++;
  if (inside * 200 > (x1 - x0) * (y1 - y0)) return false;
  let ring = 0;
  let around = 0;
  for (let y = Math.max(0, y0 - RING); y < Math.min(height, y1 + RING); y++)
    for (let x = Math.max(0, x0 - RING); x < Math.min(width, x1 + RING); x++) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
      ring++;
      if (apart(x, y)) around++;
    }
  return around * 10 <= ring;
}
