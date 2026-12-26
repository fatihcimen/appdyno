import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { iosScreen } from '../src/platform-screen.js';

type Node = Tree['nodes'][number];
type Box = Node['b'];

const SEEN = 17;
const SCROLLS = 256;
const TAPPED = 2;

const node = (p: number, c: string, b: Box, more: Partial<Node> = {}): Node => ({
  p,
  w: 0,
  c,
  b,
  f: SEEN,
  ...more,
});

const screenOf = (nodes: Node[], screen: Box = [0, 0, 402, 874]) => {
  const tree: Tree = {
    windows: [{ type: 1, pkg: 'dev.app', layer: 1, active: true, focused: true, b: screen }],
    nodes: [node(-1, 'Application', screen), node(0, 'Window', screen), ...nodes],
    hash: 'h',
    truncated: false,
    elapsedMs: 1,
  };
  return buildScreen(tree, { port: iosScreen });
};

const scrolling = (s: ReturnType<typeof screenOf>) =>
  s.elements.filter((e) => e.scrollable).map((e) => e.rect);
const overlay = (s: ReturnType<typeof screenOf>) => iosScreen.overlay?.(s.tree, s.elements);

/** An action sheet as iOS 27.2 gives it, a title and a box of buttons, each a scroll view by its type. */
const actions = (rows: number, by = 0, foot = 840) =>
  screenOf([
    node(1, 'Other', [0, 0, 402, 874], { id: 'PopoverDismissRegion', d: 'dismiss popup' }),
    node(1, 'Popover', [145, 89, 385, foot]),
    node(3, 'Sheet', [145, 102, 385, foot], { d: 'Really delete?' }),
    node(4, 'ScrollView', [145, 102, 385, 129], { f: SEEN | SCROLLS }),
    node(5, 'StaticText', [175, 107, 355, 127], { d: 'Really delete?' }),
    // its scroll bar's own view, which lies outside
    node(5, 'Other', [355, 63, 358, 99]),
    node(4, 'ScrollView', [145, 129, 385, foot], { f: SEEN | SCROLLS }),
    ...Array.from({ length: rows }, (_, i) =>
      node(8, 'Button', [161, 145 + 56 * i - by, 369, 193 + 56 * i - by], {
        d: `Choice ${i + 1}`,
        f: SEEN | TAPPED,
      }),
    ),
  ]);

/** A menu: its list as tall as the screen, drawn down to its panel's end, and each row a button of its cell's box. */
const menu = (rows: number, foot: number, first = 84, inCell = 'Button') =>
  screenOf([
    node(1, 'Other', [68, 74, 318, foot]),
    node(2, 'CollectionView', [68, 74, 318, 948], { f: SEEN | SCROLLS }),
    ...Array.from({ length: rows }, (_, i): Node[] => {
      const b: Box = [68, first + 42 * i, 318, first + 42 * (i + 1)];
      return [
        node(3, 'Cell', b, { f: SEEN | TAPPED }),
        node(4 + 2 * i, inCell, b, { d: `Choice ${i + 1}`, f: SEEN | TAPPED }),
      ];
    }).flat(),
  ]);

describe('what is open over the app and holds nothing past its box', () => {
  it('is no list to scroll, though its type says so: a stroke on it presses a button', () => {
    const alert = JSON.parse(
      readFileSync(join(import.meta.dirname, 'fixtures/ios-screens/dialog-alert.json'), 'utf8'),
    ) as Tree;
    expect(scrolling(buildScreen(alert, { port: iosScreen }))).toEqual([]);
    expect(scrolling(actions(2, 0, 282))).toEqual([]);
    expect(scrolling(menu(3, 220))).toEqual([]);
  });

  it('scrolls where rows lie past it, below or, at its end, above', () => {
    const box = [{ x: 145, y: 129, width: 240, height: 711 }];
    expect(scrolling(actions(30))).toEqual(box);
    expect(scrolling(actions(30, 993))).toEqual(box);
    const panel = [{ x: 68, y: 74, width: 250, height: 520 }];
    expect(scrolling(menu(19, 594))).toEqual(panel);
    expect(scrolling(menu(13, 594, 38))).toEqual(panel);
  });

  it("leaves a sheet's own list one, though its rows end within it, as more may load", () => {
    const list: Box = [8, 415, 394, 866];
    const s = screenOf([
      node(1, 'Other', [-402, -874, 804, 1748], { id: 'PopoverDismissRegion' }),
      node(1, 'Other', list),
      node(3, 'CollectionView', list, { f: SEEN | SCROLLS }),
      node(4, 'Cell', [24, 449, 378, 499], { d: 'Choice 1', f: SEEN | TAPPED }),
    ]);
    expect(scrolling(s)).toHaveLength(1);
    expect(overlay(s)?.kind).toBe('sheet');
  });
});

describe('a sheet as tall as it gets', () => {
  const tall = (around: Box, list: Box = [0, 62, 402, 874]) =>
    screenOf([
      node(1, 'Other', around),
      node(1, 'Other', list),
      node(3, 'CollectionView', list, { f: SEEN | SCROLLS }),
      node(4, 'StaticText', [16, 97, 386, 149], { d: 'Choice 1' }),
    ]);

  it('is one by what stands around it, three screens each way, which iOS gives no name there', () => {
    expect(overlay(tall([-402, -874, 804, 1748]))).toEqual({
      kind: 'sheet',
      rect: { x: 0, y: 62, width: 402, height: 812 },
      close: 'close it (swipe it down) or act in it',
      whole: true,
    });
  });

  it('is none once it is told below the screen, as iOS has it while it still slides out', () => {
    expect(overlay(tall([-402, -874, 804, 1748], [0, 531, 402, 1343]))?.kind).toBe('sheet');
    expect(overlay(tall([-402, -874, 804, 1748], [0, 874, 402, 1686]))).toBeUndefined();
    // of a half-height one the app is told by then, its own page beside such a view, from the screen's top
    expect(overlay(tall([-402, -874, 804, 1748], [0, 0, 402, 874]))).toBeUndefined();
  });

  it('is none beside a view of another size', () => {
    expect(overlay(tall([0, 0, 402, 874]))).toBeUndefined();
    expect(overlay(tall([0, 0, 804, 1748]))).toBeUndefined();
    // nor is a narrower one, beside which the app may show
    expect(overlay(tall([-402, -874, 804, 1748], [60, 62, 342, 800]))).toBeUndefined();
  });
});

describe('a menu', () => {
  it('is said to be open, by its panel', () => {
    expect(overlay(menu(3, 220))).toEqual({
      kind: 'menu',
      rect: { x: 68, y: 74, width: 250, height: 146 },
      close: 'choose one of its rows, or tap outside it',
    });
  });

  it("is not an app's own list, longer than what holds it, whose rows are no buttons of their box", () => {
    const own = menu(3, 220, 84, 'StaticText');
    expect(overlay(own)).toBeUndefined();
    expect(scrolling(own)).toHaveLength(1);
  });
});
