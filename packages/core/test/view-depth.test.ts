import { describe, expect, it } from 'vitest';
import { must, shownViews, viewDepths, type NativeView, type ViewTree } from '../src/index.js';
import { recorded } from './view-fixtures.js';

const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const tree = (views: NativeView[]): ViewTree => ({ views, truncated: false });
const view = (rect: NativeView['rect'], parent?: number, more: Partial<NativeView> = {}) => ({
  class: 'V',
  rect,
  ...(parent !== undefined && { parent }),
  ...more,
});

/** The pane's own rule of 1.4, which this replaces: over its parent, and over every view before it that it covers. */
function paneLayers({ views }: ViewTree, shown: boolean[]) {
  const layers = views.map(() => -1);
  const meets = (a: NativeView['rect'], b: NativeView['rect']) =>
    Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
  views.forEach((v, i) => {
    if (!shown[i]) return;
    const of = (k: number) => must(layers[k], 'a layer');
    let layer = v.parent === undefined ? 0 : of(v.parent) + 1;
    for (let k = 0; k < i; k++)
      if (shown[k] && of(k) >= layer && meets(v.rect, must(views[k], 'a view').rect))
        layer = of(k) + 1;
    layers[i] = layer;
  });
  return layers;
}

describe('the depth of each view by paint order', () => {
  it('keeps two siblings that do not overlap at one depth, and stands a later one that overlaps over the first', () => {
    const apart = tree([
      view(at(0, 0, 100, 100)),
      view(at(200, 0, 100, 100)),
      view(at(100, 0, 100, 100)),
    ]);
    expect(viewDepths(apart, 'paint').depth).toEqual([0, 0, 0]);
    const over = tree([
      view(at(0, 0, 100, 100)),
      view(at(99, 99, 100, 100)),
      view(at(150, 150, 10, 10)),
    ]);
    expect(viewDepths(over, 'paint').depth).toEqual([0, 1, 2]);
  });

  it('leaves out a child clipped to nothing, a hidden one, and outlines a container that paints nothing', () => {
    const views = [
      view(at(0, 0, 390, 844)),
      view(at(0, 0, 390, 400), 0, { paints: false }),
      view(at(10, 10, 100, 20), 1),
      view(at(10, 900, 100, 20), 1, { clip: at(10, 900, 0, 0) }),
      view(at(10, 10, 100, 20), 1, { hidden: true }),
      view(at(10, 5, 100, 20), 0),
      view(at(200, 500, 50, 50), 0, { paints: false }),
    ];
    expect(viewDepths(tree(views), 'paint')).toEqual({
      depth: [0, -1, 1, -1, -1, 2, -1],
      outlineDepth: [0, 1, 1, 1, -1, 2, 0],
    });
  });

  it('follows the order a device gives, so a sibling raised to be painted last stands over a later one', () => {
    const views = [
      view(at(0, 0, 390, 844), undefined, { order: 0 }),
      view(at(0, 0, 100, 100), 0, { order: 2 }),
      view(at(50, 50, 100, 100), 0, { order: 1 }),
    ];
    expect(viewDepths(tree(views), 'paint').depth).toEqual([0, 2, 1]);
    // an order missing from any view is no order: the views' own
    const part = views.map((v, i) => (i === 0 ? view(v.rect) : v));
    expect(viewDepths(tree(part), 'paint').depth).toEqual([0, 1, 2]);
  });

  it("outlines a SwiftUI view at the layer drawn for it, else at its hosting view's depth", () => {
    const views: NativeView[] = [
      view(at(0, 0, 390, 844)),
      view(at(0, 0, 390, 844), 0, { class: 'Host', part: 'host' }),
      view(at(0, 0, 0, 0), 1, { from: 'swiftui', part: 'modifier' }),
      view(at(10, 10, 100, 20), 2, { from: 'swiftui', part: 'view' }),
      view(at(10, 40, 100, 20), 2, { from: 'swiftui', part: 'view' }),
      view(at(10, 10, 100, 20), 1, { part: 'layer' }),
      view(at(10, 10, 100, 20), 1, { part: 'layer', drawn: 3 }),
    ];
    expect(viewDepths(tree(views), 'paint')).toEqual({
      depth: [0, 1, -1, -1, -1, 2, 3],
      outlineDepth: [0, 1, 1, 3, 1, 2, 3],
    });
  });

  it('counts the planes that hold a view, by the tree', () => {
    const views = [
      view(at(0, 0, 390, 844)),
      view(at(0, 0, 390, 400), 0, { paints: false }),
      view(at(10, 10, 100, 20), 1),
      view(at(10, 10, 100, 20), 2),
      view(at(500, 10, 100, 20), 0),
    ];
    expect(viewDepths(tree(views), 'tree')).toEqual({
      depth: [0, -1, 1, 2, 1],
      outlineDepth: [0, 1, 1, 2, 1],
    });
  });

  it('gives a 1.4 read of the recorded screen the layers the pane worked out for itself', () => {
    const old = tree(recorded());
    const shown = shownViews(old);
    const { depth } = viewDepths(old, 'paint');
    const was = paneLayers(old, shown);
    expect(depth.flatMap((d, i) => (d === was[i] ? [] : [[i, was[i], d]]))).toEqual([]);
  });

  it('answers by a grid as every pair would, and 2,000 views within a pass of the pane', () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const views = [
      view(at(0, 0, 400, 900)),
      ...Array.from({ length: 1999 }, () =>
        view(at(next(380), next(880), 4 + next(60), 4 + next(40)), 0),
      ),
    ];
    const slow = views.map(() => 0);
    views.forEach((v, i) => {
      for (let k = 0; k < i; k++) {
        const u = must(views[k], 'a view').rect;
        const meet =
          Math.min(u.x + u.width, v.rect.x + v.rect.width) > Math.max(u.x, v.rect.x) &&
          Math.min(u.y + u.height, v.rect.y + v.rect.height) > Math.max(u.y, v.rect.y);
        if (meet) slow[i] = Math.max(slow[i] ?? 0, (slow[k] ?? 0) + 1);
      }
    });
    expect(viewDepths(tree(views), 'paint').depth).toEqual(slow);
    // the recorded screen sixteen times over, one on another: 2,000 views, a tenth of them the screen's size
    const one = recorded();
    const copies = (n: number) =>
      tree(
        Array.from({ length: n }, (_, k) =>
          one.map((v) => ({
            ...v,
            ...(v.parent !== undefined && { parent: v.parent + k * one.length }),
          })),
        ).flat(),
      );
    const list = copies(16);
    expect(viewDepths(list, 'paint').depth).toEqual(paneLayers(list, shownViews(list)));
    const timed = (views: ViewTree, goes: number) => {
      const from = performance.now();
      for (let i = 0; i < goes; i++) viewDepths(views, 'paint');
      return performance.now() - from;
    };
    // four times the views take about four times as long, on any machine: every pair of them would take sixteen. Under
    // eight, as twice what four goes of a quarter take: the two are as long and taken in turn, so that a runner held up
    // is held up in both, where a quarter's single go slipped between two of its stops and the whole's did not
    const quarter = copies(4);
    const pairs = Array.from({ length: 9 }, () => [timed(list, 1), timed(quarter, 4)] as const);
    const whole = Math.min(...pairs.map(([w]) => w));
    expect(whole / Math.min(...pairs.map(([, q]) => q))).toBeLessThan(2);
    // about 30 ms on the Mac this was written on: a pass of the pane may take 50. A shared CI machine, two or three
    // times slower, is held to the growth above
    if (!process.env.CI) expect(whole).toBeLessThan(50);
  });
});
