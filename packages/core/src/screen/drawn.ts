import type { Point } from '@appdyno/protocol';
import { must } from '../must.js';
import type { Rect, UiElement } from './elements.js';
import type { Drawn } from './touch.js';

/** `p` is in `r`, or on its edge. */
export const holds = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** Whether `p` is drawn after `i`: where their paths from the window's root part, `p`'s side has the higher `z`. */
export function drawnAfter(elements: UiElement[]) {
  const part = parting(elements);
  return (p: number, i: number): boolean | undefined => {
    const [a, b] = part(p, i) ?? [];
    const za = a === undefined ? undefined : elements[a]?.z;
    const zb = b === undefined ? undefined : elements[b]?.z;
    return za === undefined || zb === undefined || za === zb ? undefined : za > zb;
  };
}

/**
 * Whether a list or a scroll view that holds `i` ends short of the point `p`: a scrolled row takes no touch there,
 * though iOS gives its whole box, behind a header too.
 */
function scrolledOut(elements: UiElement[], i: number, p: Point): boolean {
  for (let up = elements[i]?.parent; up !== undefined; up = elements[up]?.parent) {
    const { scrollable, rect } = elements[up] ?? {};
    if (scrollable && rect && !holds(rect, p)) return true;
  }
  return false;
}

/**
 * What the whole tree of a read tells of two listed elements, by their refs, for a touch on one to mind the other: what
 * its list has scrolled out at the point of the touch is not over it there.
 */
export function drawnIn(elements: UiElement[]): Drawn<{ ref: string }> {
  const at = new Map(elements.map((e, i) => [e.ref, i] as const));
  const over = drawnAfter(elements);
  const part = parting(elements);
  const layer = (i: number): number | undefined => {
    const { parent, layer: own } = must(elements[i], `element ${i}`);
    return parent === undefined ? own : layer(parent);
  };
  /** Of two windows, as the bubble over chosen text is one of its own: a tree gives them in no order of theirs. */
  const above = (o: number, i: number) => {
    const [a, b] = [layer(o), layer(i)];
    return a === undefined || b === undefined || a === b ? undefined : a > b;
  };
  return {
    later: (c, e, p) => {
      const [o, i] = [at.get(c.ref), at.get(e.ref)];
      if (o === undefined || i === undefined) return undefined;
      return scrolledOut(elements, o, p) ? false : (above(o, i) ?? over(o, i));
    },
    sides: (c, e) => {
      const [o, i] = [at.get(c.ref), at.get(e.ref)];
      if (o === undefined || i === undefined) return undefined;
      const [a, b] = (part(o, i) ?? []).map((k) => elements[k]?.rect);
      return a && b && [a, b];
    },
  };
}

/**
 * Where the paths of `p` and `i` from the window's root part: the two siblings, `p`'s side first; none in another window,
 * or where one holds the other.
 */
export function parting(elements: UiElement[]) {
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
