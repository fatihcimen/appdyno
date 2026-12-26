import type { NativeView, ViewTree } from './device-views.js';
import { must } from './must.js';
import type { Rect } from './screen/elements.js';
import { drawnViews } from './view-lines.js';

/** The grid overlaps are asked of: cells across and down the screen. */
const COLS = 32;
const ROWS = 64;

/** What is left of a view on the screen: its clip, else all of it. */
const boxOf = (v: NativeView) => v.clip ?? v.rect;
const meet = (a: Rect, b: Rect) =>
  Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

/**
 * The deepest plane under each new one, asked of a grid over the screen in place of every pair: a cell keeps the
 * highest depth of the planes that cover all of it, which any plane on the cell overlaps, and the planes that cover a
 * part of it, each of which is asked. A plane leaves a cell's list once a later one covers all that it covers of the
 * cell, as views stacked on one place do: whatever overlaps it there overlaps the later, deeper one.
 */
function grid(screen: Rect) {
  const whole = new Int32Array(COLS * ROWS).fill(-1);
  // the planes on a part of each cell, the deepest last
  const parts: { box: Rect; depth: number }[][] = Array.from({ length: COLS * ROWS }, () => []);
  const w = screen.width / COLS || 1;
  const h = screen.height / ROWS || 1;
  const span = (from: number, to: number, size: number, cells: number) => {
    // a hair in from each edge: a box that ends on a cell's edge is not on the next cell
    const first = Math.min(cells - 1, Math.max(0, Math.floor(from / size + 1e-9)));
    return [first, Math.max(first, Math.min(cells - 1, Math.ceil(to / size - 1e-9) - 1))] as const;
  };
  /** The cells a box is on: the first and last column, then row. */
  const on = (box: Rect) =>
    [
      ...span(box.x - screen.x, box.x + box.width - screen.x, w, COLS),
      ...span(box.y - screen.y, box.y + box.height - screen.y, h, ROWS),
    ] as const;
  return {
    /** The highest depth of the planes put so far that `box` overlaps; -1 for none. */
    under(box: Rect) {
      const [x0, x1, y0, y1] = on(box);
      let deepest = -1;
      for (let y = y0; y <= y1; y++)
        for (let cell = y * COLS + x0; cell <= y * COLS + x1; cell++) {
          deepest = Math.max(deepest, whole[cell] ?? -1);
          const some = parts[cell] ?? [];
          for (let k = some.length - 1; k >= 0; k--) {
            const p = some[k];
            if (!p || p.depth <= deepest) break;
            if (meet(p.box, box)) deepest = p.depth;
          }
        }
      return deepest;
    },
    put(box: Rect, depth: number) {
      const plane = { box, depth };
      const [x0, x1, y0, y1] = on(box);
      const right = box.x + box.width;
      const bottom = box.y + box.height;
      for (let y = y0; y <= y1; y++) {
        const top = screen.y + y * h;
        const rows = box.y <= top && bottom >= top + h;
        for (let x = x0; x <= x1; x++) {
          const left = screen.x + x * w;
          const cell = y * COLS + x;
          const some = must(parts[cell], 'a cell of the grid');
          if (rows && box.x <= left && right >= left + w) {
            whole[cell] = Math.max(whole[cell] ?? -1, depth);
            some.length = 0;
            continue;
          }
          // what this plane covers of the cell: a plane of the list that is on no more of it leaves the list, in place
          const l = Math.max(box.x, left);
          const t = Math.max(box.y, top);
          const r = Math.min(right, left + w);
          const b = Math.min(bottom, top + h);
          let n = 0;
          for (const p of some) {
            const o = p.box;
            if (
              Math.max(o.x, left) < l ||
              Math.max(o.y, top) < t ||
              Math.min(o.x + o.width, left + w) > r ||
              Math.min(o.y + o.height, top + h) > b
            )
              some[n++] = p;
          }
          some.length = n;
          some.push(plane);
          for (let k = n - 1; k >= 0 && (some[k]?.depth ?? 0) > depth; k--)
            [some[k], some[k + 1]] = [some[k + 1] ?? plane, some[k] ?? plane];
        }
      }
    },
  };
}

/** What holds every box: the screen, as far as the views say it. */
function around(boxes: Rect[]): Rect {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/**
 * How far from the back each view stands in the Views pane. `depth` is a plane's layer, -1 for a view with no plane of
 * its own; `outlineDepth` is where its outline stands, a plane's the same as its depth, -1 for a view that is not shown.
 *
 * A view has a plane where it is shown, paints and is not clipped away. In `paint` mode a plane stands one over the
 * deepest plane painted before it that it overlaps any of, at 0 over none: by `order` where every view has one, else
 * by the order of the views, which is a walk's. In `tree` mode it stands by how many planes hold it. A view without a
 * plane is outlined at its shallowest plane below, else where its parent is; a SwiftUI view read from its debug data
 * at the layer drawn for it, else where its hosting view is.
 */
export function viewDepths(
  tree: ViewTree,
  mode: 'paint' | 'tree',
): { depth: number[]; outlineDepth: number[] } {
  const { views } = tree;
  const at = (i: number) => must(views[i], 'a view of the tree');
  const shown = drawnViews(tree);
  const stands = views.map((v, i) => {
    const box = boxOf(v);
    const plane = v.paints !== false && v.from !== 'swiftui' && v.part !== 'modifier';
    return shown[i] === true && plane && box.width > 0 && box.height > 0;
  });
  const depth = views.map(() => -1);
  if (mode === 'tree') {
    const level = views.map(() => 0);
    views.forEach((v, i) => {
      const up = v.parent;
      level[i] = up === undefined ? 0 : must(level[up], 'a parent') + (stands[up] ? 1 : 0);
      if (stands[i]) depth[i] = must(level[i], 'a level');
    });
    return {
      depth,
      outlineDepth: views.map((_, i) => (shown[i] ? must(level[i], 'a level') : -1)),
    };
  }
  const planes = views.flatMap((_, i) => (stands[i] ? [i] : []));
  if (views.every((v) => v.order !== undefined))
    planes.sort((a, b) => must(at(a).order, 'an order') - must(at(b).order, 'an order'));
  if (planes.length > 0) {
    const cells = grid(around(planes.map((i) => boxOf(at(i)))));
    for (const i of planes) {
      depth[i] = cells.under(boxOf(at(i))) + 1;
      cells.put(boxOf(at(i)), must(depth[i], 'a depth'));
    }
  }
  return { depth, outlineDepth: outlines(views, shown, depth) };
}

/** Where each view's outline stands in paint order, by the planes' depths. */
function outlines(views: NativeView[], shown: boolean[], depth: number[]) {
  const of = (i: number) => must(depth[i], 'a depth');
  // the shallowest plane each view holds, a child after its parent in the views
  const below = views.map((_, i) => (of(i) < 0 ? Infinity : of(i)));
  for (let i = views.length - 1; i >= 0; i--) {
    const up = views[i]?.parent;
    if (up !== undefined)
      below[up] = Math.min(must(below[up], 'a parent'), must(below[i], 'a view'));
  }
  const joined = new Map<number, number>();
  views.forEach((v, i) => {
    if (v.drawn !== undefined && of(i) >= 0 && !joined.has(v.drawn)) joined.set(v.drawn, of(i));
  });
  const out = views.map(() => -1);
  // where the hosting view of each of SwiftUI's nodes is: its nearest view above that is none of them
  const host = views.map(() => 0);
  views.forEach((v, i) => {
    if (!shown[i]) return;
    const up = v.parent === undefined ? 0 : Math.max(0, must(out[v.parent], 'a parent'));
    const swiftui = v.from === 'swiftui';
    host[i] =
      swiftui && v.parent !== undefined && views[v.parent]?.from === 'swiftui'
        ? must(host[v.parent], 'a host')
        : up;
    const own = swiftui ? joined.get(i) : of(i) >= 0 ? of(i) : below[i];
    out[i] =
      own !== undefined && Number.isFinite(own) ? own : swiftui ? must(host[i], 'a host') : up;
  });
  return out;
}
