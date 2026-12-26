import { describe, expect, it } from 'vitest';
import type { Tree } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { must } from '../src/must.js';
import { buildScreen, diffScreens, screenStructure } from '../src/screen/index.js';
import { plainScreen } from './plain-screen.js';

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
