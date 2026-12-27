import { describe, expect, it } from 'vitest';
import type { Tree } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { must } from '../src/must.js';
import { buildScreen, diffScreens, screenStructure, type Rect } from '../src/screen/index.js';
import { plainScreen } from './plain-screen.js';

type Bounds = [number, number, number, number];
/** A tree on a 402x874 screen. */
const tree = (nodes: Parameters<typeof wireTree>[0]): Tree => {
  const t = wireTree(nodes);
  must(t.nodes[0], 'the root').b = [0, 0, 402, 874];
  return t;
};

describe('an element larger than the screen', () => {
  // a long post opened whole on iOS 27.2: one text 4318 high, a fifth of it on the screen
  const long = (top: number, height = 4318) =>
    buildScreen(
      tree([
        { c: 'StaticText', d: 'Chapter 1: a long read', b: [68, top, 382, top + height] },
        { c: 'Button', d: 'Close', b: [350, 66, 378, 102] },
      ]),
      { port: plainScreen },
    );

  it('is listed while it fills the screen, at the middle of what shows of it', () => {
    const [text] = long(-2318).list;
    expect(text?.label).toBe('Chapter 1: a long read');
    expect([text?.x, text?.y]).toEqual([225, 437]);
    // its box stays its own, and one whose middle is on the screen is taken there still
    expect(text?.rect).toEqual({ x: 68, y: -2318, width: 314, height: 4318 });
    expect(must(long(-1406).list[0], 'the text').y).toBe(753);
  });

  it('is left out once less than half a screen of it shows', () => {
    expect(long(500).list.map((e) => e.label)).toEqual(['Close']);
    expect(long(-4000).list.map((e) => e.label)).toEqual(['Close']);
    expect(long(-3850).list.map((e) => e.label)).toEqual(['Chapter 1: a long read', 'Close']);
  });

  it('has moved where its box has, though what shows of it fills the screen as before', () => {
    const [was, now] = [long(-2318).list, long(-2900).list];
    expect(diffScreens(was, now).changed.map(({ now: e }) => e.label)).toEqual([
      'Chapter 1: a long read',
    ]);
    expect(screenStructure(was)).not.toBe(screenStructure(now));
    expect(diffScreens(was, long(-2318).list).changed).toEqual([]);
  });

  it('is one row across a list wider than the screen as well', () => {
    const wide = buildScreen(tree([{ d: 'Ticker', b: [-1500, 100, 1200, 160] }]), {
      port: plainScreen,
    });
    expect(wide.list.map((e) => [e.label, e.x, e.y])).toEqual([['Ticker', 201, 130]]);
  });
});

describe('what is larger than the screen and no content of it', () => {
  const listed = (nodes: Parameters<typeof wireTree>[0]) =>
    buildScreen(tree(nodes), { port: plainScreen }).list.map((e) => e.label);

  it('is left out: what holds the rest, as a web page, and what is larger both ways, as a backdrop', () => {
    expect(
      listed([
        { c: 'Other', d: 'main', b: [0, -2232, 402, 3520] },
        { p: 1, d: 'A paragraph', b: [16, 100, 386, 200] },
      ]),
    ).toEqual(['A paragraph']);
    expect(listed([{ d: 'dismiss popup', b: [-402, -874, 804, 1748] }])).toEqual([]);
    // a long row that takes a touch is one, whatever it holds
    expect(
      listed([
        { c: 'Cell', b: [0, -1442, 402, 2959], f: 1 | 2 | 16 },
        { p: 1, d: 'A long post', b: [16, -1400, 386, 2900] },
      ]),
    ).toEqual(['A long post', 'A long post']);
  });
});

describe('a list longer than the box that holds it', () => {
  // a menu on iOS 27.2: its list 874 high in a panel 520 high, so the last row shows 15 of its 42
  const rows: [string, Bounds][] = [
    ['Share', [132, 219, 382, 261]],
    ['Mute', [132, 630, 382, 672]],
    ['Report', [132, 662, 382, 704]],
    ['Copy', [132, 800, 382, 842]],
  ];
  const panel: Rect = { x: 132, y: 157, width: 250, height: 520 };
  const menu = (cut: boolean) =>
    buildScreen(
      tree([
        { c: 'Other', b: [132, 157, 382, 677] },
        { c: 'CollectionView', p: 1, b: [132, 157, 382, 1031], f: 1 | 16 | 256 },
        ...rows.map(([d, b]) => ({ c: 'Button', p: 2, d, b, f: 1 | 2 | 16 })),
        { c: 'Button', d: 'Behind it', b: [10, 700, 200, 744], f: 1 | 2 | 16 },
      ]),
      { port: { ...plainScreen, ...(cut && { cutLists: () => new Map([[2, panel]]) }) } },
    );

  it('shows its rows down to the end of that box, and no row past it is listed', () => {
    expect(menu(true).list.map((e) => e.label)).toEqual(['Share', 'Mute', 'Behind it']);
    expect(menu(false).list.map((e) => e.label)).toContain('Report');
  });

  it('is as long as that box itself, so that a swipe starts inside it', () => {
    const list = menu(true).elements.find((e) => e.scrollable);
    expect(list?.rect).toEqual(panel);
  });
});

describe('a web page in a web view that ends before the screen does', () => {
  // over a tab bar, as iOS gives it: what is scrolled below the web view's end keeps its place, visible
  const page = tree([
    { c: 'WebView', b: [0, 91, 402, 790] },
    { p: 1, c: 'StaticText', d: 'Free delivery', b: [40, 700, 200, 720] },
    { p: 1, c: 'StaticText', d: 'Mostly past its end', b: [40, 770, 200, 830] },
    { p: 1, c: 'StaticText', d: 'Next card', b: [40, 810, 200, 830] },
    { p: 1, c: 'Button', d: 'A bar slid out', b: [0, 800, 402, 870] },
    { p: 1, c: 'StaticText', d: 'Scrolled away', b: [40, 60, 200, 80] },
    { c: 'Button', d: 'Home', b: [0, 795, 200, 860] },
  ]);

  it('shows what stands in the web view alone', () => {
    const { list } = buildScreen(page, { port: plainScreen });
    expect(list.map((e) => e.label)).toEqual(['Free delivery', 'Home']);
  });
});
