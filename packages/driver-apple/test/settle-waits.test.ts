import { describe, expect, it } from 'vitest';
import type { Tree } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { Cycling } from '../src/simcycling.js';
import { must, WEB_PAGE_MS } from '@appdyno/core';
import { settleAfter, type SettleOn } from '../src/simsettle.js';
import { layoutHash } from '../src/simtree.js';

type Node = Tree['nodes'][number];

const screen = (nodes: Node[]): Tree => ({
  windows: [{ type: 1, pkg: 'a.b', layer: 0, b: [0, 0, 402, 874], active: true, focused: true }],
  nodes,
  truncated: false,
  elapsedMs: 5,
  hash: layoutHash(nodes),
});
const app: Node = { p: -1, w: 0, c: 'Application', b: [0, 0, 402, 874], f: 17 };

/** A settle after a tap at (x, y), on reads that show `at(ms since the tap)`. */
function tapOn(before: Tree, at: (ms: number) => Tree, x: number, y: number) {
  let start = 0;
  const on: SettleOn = {
    read: () => Promise.resolve({ tree: at(Date.now() - start), busy: false }),
    remember: () => undefined,
    recent: new Map([[before.hash, before.nodes]]),
    width: 402,
    clock: Date.now,
    cycling: new Cycling(),
    rested: true,
    handled: () => Promise.resolve(undefined),
  };
  start = Date.now();
  return settleAfter(
    on,
    { kind: 'tap', x, y },
    { settle: { quietMs: 200, maxMs: 3_000 }, before: before.hash, read: 'tree' },
  );
}
const answered = (r: Awaited<ReturnType<typeof tapOn>>) =>
  r.result as { tree: Tree; settle: { settled: boolean; ms: number } };

describe('a menu item', () => {
  // NetNewsWire's Add menu, iOS 27.2: its surround, the popover as a sheet, its items; its item's own sheet after
  const surround: Node = {
    p: 0,
    w: 0,
    c: 'Other',
    id: 'PopoverDismissRegion',
    d: 'dismiss popup',
    b: [0, 0, 402, 874],
    f: 17,
  };
  const items: Node[] = [
    { p: 0, w: 0, c: 'Popover', b: [152, 704, 392, 840], f: 17 },
    { p: 1, w: 0, c: 'Sheet', b: [152, 704, 392, 840], f: 17 },
    { p: 2, w: 0, c: 'Button', d: 'Add Feed', b: [168, 720, 376, 768], f: 19 },
    { p: 2, w: 0, c: 'Button', d: 'Add Folder', b: [168, 776, 376, 824], f: 19 },
  ];
  const menu = screen([app, surround, ...items.map((n) => ({ ...n, p: n.p + 1 }))]);
  const closing = screen([app, ...items]);
  const sheet = screen([
    app,
    { p: 0, w: 0, c: 'NavigationBar', id: 'Add Feed', b: [0, 78, 402, 132], f: 17 },
    { p: 1, w: 0, c: 'Button', d: 'Cancel', b: [16, 78, 102, 122], f: 19 },
  ]);

  it(
    'is answered with what it opened, not the menu drawn on a second after its surround went',
    fakeTimed(async () => {
      const r = answered(await tapOn(menu, (ms) => (ms < 1_200 ? closing : sheet), 272, 744));
      expect(r.tree.hash).toBe(sheet.hash);
      expect(r.settle.settled).toBe(true);
    }),
  );

  it(
    'is answered so where the read before the tap missed the surround and a read of the settle shows it',
    fakeTimed(async () => {
      const r = answered(
        await tapOn(closing, (ms) => (ms < 100 ? menu : ms < 1_200 ? closing : sheet), 272, 744),
      );
      expect(r.tree.hash).toBe(sheet.hash);
    }),
  );
});

describe('a web view a tap brought up', () => {
  const list = screen([
    app,
    { p: 0, w: 0, c: 'Cell', d: 'Unread, Daring Fireball', b: [0, 120, 402, 208], f: 19 },
  ]);
  const view: Node[] = [
    app,
    { p: 0, w: 0, c: 'Button', d: 'Daring Fireball', b: [16, 62, 60, 106], f: 19 },
    { p: 0, w: 0, c: 'WebView', b: [0, 0, 402, 874], f: 273 },
  ];
  // as NetNewsWire's article view reads before its article, iOS 27.2: its web view says "No selection"
  const placeholder = screen([
    ...view,
    { p: 2, w: 0, c: 'StaticText', d: 'No selection', b: [136, 426, 253, 451], f: 17 },
  ]);
  const words = (...d: string[]) =>
    d.map((d, i): Node => ({
      p: 2,
      w: 0,
      c: 'StaticText',
      d,
      b: [20, 140 + 30 * i, 380, 160 + 30 * i],
      f: 17,
    }));
  const page = screen([
    ...view,
    ...words('Daring Fireball', 'John Gruber', 'Jon McCormack Retires From Apple'),
  ]);
  // as an encyclopedia app's article reads before its page joins the tree, iOS 27.2: the bars, and a web view
  // with nothing in it
  const empty = screen(view);
  const next = screen([
    ...view,
    ...words('Second article', 'Its first paragraph', 'Its second one'),
  ]);

  it(
    'is answered with its page, not the placeholder it shows a second before',
    fakeTimed(async () => {
      const r = answered(await tapOn(list, (ms) => (ms < 1_500 ? placeholder : page), 201, 164));
      expect(r.tree.hash).toBe(page.hash);
      expect(r.settle.ms).toBeGreaterThanOrEqual(1_500);
    }),
  );

  it(
    'is watched for its page no longer than a while, and then answered as it is',
    fakeTimed(async () => {
      const r = answered(await tapOn(list, () => placeholder, 201, 164));
      expect(r.tree.hash).toBe(placeholder.hash);
      expect(r.settle.ms).toBeLessThan(WEB_PAGE_MS + 1_000);
    }),
  );

  it(
    'is waited for where its page joins the tree seconds after the tap, as an article from a search',
    fakeTimed(async () => {
      const r = answered(await tapOn(list, (ms) => (ms < 6_000 ? empty : page), 201, 164));
      expect(r.tree.hash).toBe(page.hash);
      expect(r.settle.ms).toBeGreaterThanOrEqual(6_000);
    }),
  );

  it(
    'is waited for after a link in a page to the next, its web view emptied meanwhile',
    fakeTimed(async () => {
      const r = answered(await tapOn(page, (ms) => (ms < 2_500 ? empty : next), 201, 200));
      expect(r.tree.nodes.map((n) => n.d)).toContain('Second article');
      expect(r.settle.ms).toBeGreaterThanOrEqual(2_500);
    }),
  );

  it(
    'is not waited for where its page came at once',
    fakeTimed(async () => {
      const r = answered(await tapOn(list, () => page, 201, 164));
      expect(r.tree.hash).toBe(page.hash);
      expect(r.settle.ms).toBeLessThan(1_000);
    }),
  );
});

describe('the watch for a system alert after a tap', () => {
  // the fixture's list, iOS 27.2: a row's count, its button, and the list's bar, which has no name and moves by itself
  // as the list comes up
  const list = (count: string, bar = [396, 119, 399, 293] as Node['b'], ...more: Node[]) =>
    screen([
      app,
      { p: 0, w: 0, c: 'CollectionView', id: 'list', b: [0, 0, 402, 874], f: 9 },
      { p: 1, w: 0, c: 'StaticText', id: 'count', d: count, b: [215, 173, 303, 193], f: 17 },
      { p: 1, w: 0, c: 'Button', d: 'Add', b: [330, 170, 370, 196], f: 19 },
      { p: 1, w: 0, c: 'Other', b: bar, f: 1 },
      ...more,
    ]);
  const alert: Node = { p: 0, w: 0, c: 'Alert', d: 'Allow?', b: [60, 300, 340, 500], f: 17 };
  const none = list('In basket: 0');
  const one = list('In basket: 1');
  const asks = list('In basket: 1', undefined, alert);
  const add = (before: Tree, at: (ms: number) => Tree) =>
    tapOn(before, at, 350, 183).then(answered);

  it(
    'counts from the word the tap changed, where it changed nothing else',
    fakeTimed(async () => {
      const r = await add(none, (ms) => (ms < 60 ? none : one));
      expect(r.tree.hash).toBe(one.hash);
      expect(r.tree.nodes.map((n) => n.d)).toContain('In basket: 1');
      expect(r.settle.ms).toBeGreaterThanOrEqual(860);
      expect(r.settle.ms).toBeLessThan(950);
    }),
  );

  it(
    'has an alert in its answer that comes 750 ms after that word',
    fakeTimed(async () => {
      const r = await add(none, (ms) => (ms < 60 ? none : ms < 810 ? one : asks));
      expect(r.tree.nodes.map((n) => n.c)).toContain('Alert');
    }),
  );

  it(
    'counts from the end of the settle where the tap changed nothing, or only chose what it touched',
    fakeTimed(async () => {
      expect((await add(none, () => none)).settle.ms).toBeGreaterThanOrEqual(1_300);
      const chosen = {
        ...none,
        nodes: none.nodes.map((n) => (n.d === 'Add' ? { ...n, f: 83 } : n)),
      };
      expect((await add(none, () => chosen)).settle.ms).toBeGreaterThanOrEqual(1_300);
      const row = (t: string): Node => ({
        ...{ p: 1, w: 0, c: 'Switch', d: 'Alerts', b: [20, 170, 200, 196], f: 1_043 },
        t,
      });
      const [off, turned] = ['0', '1'].map((t) => list('In basket: 0', undefined, row(t)));
      const r = await add(must(off, 'off'), () => must(turned, 'on'));
      expect(r.settle.ms).toBeGreaterThanOrEqual(1_300);
    }),
  );

  it(
    'takes the move of a list’s own bar for no answer of the app’s',
    fakeTimed(async () => {
      const before = list('In basket: 0', [396, 806, 399, 813]);
      const late = list('In basket: 0', undefined, alert);
      const r = await add(before, (ms) => (ms < 900 ? none : late));
      expect(r.tree.nodes.map((n) => n.c)).toContain('Alert');
    }),
  );
});
