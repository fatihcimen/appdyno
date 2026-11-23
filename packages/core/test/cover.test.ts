import type { Tree, WireNode } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { describe, expect, it } from 'vitest';
import {
  buildScreen,
  byRef,
  seekOn,
  type Reads,
  type Screen,
  type ScreenElement,
} from '../src/screen/index.js';
import { plainScreen } from './plain-screen.js';

const CLICKABLE = 1 | 2 | 16;
const SCROLLABLE = 1 | 16 | 256;

/** A tree of `nodes` under a full-screen root, the root 0 and the nodes 1 on; each node's `z` as `z` tells it. */
const treeOf = (
  nodes: Partial<WireNode>[],
  z: (n: number) => number | undefined = (n) => n,
): Tree =>
  wireTree(
    nodes.map(({ z: drawn, ...n }) => {
      const told = drawn === undefined ? undefined : z(drawn);
      return { ...n, ...(told !== undefined && { z: told }) };
    }),
  );

/** A row that takes the touch, under `p`, and its words in a text of its own, which is node `at`. */
const row = (words: string, p: number, at: number, b: WireNode['b'], z: number) => [
  { p, c: 'android.widget.FrameLayout', b, f: CLICKABLE, z },
  { p: at - 1, t: words, b: [b[0] + 60, b[1], b[2], b[3]] as WireNode['b'], z: 1 },
];

/**
 * A list, a sheet drawn over its lower part, a view over its first row that takes the touch and draws nothing, a
 * button drawn over the sheet and one under it, though the tree gives it after the sheet: `z` by each one's drawing.
 */
const sheetOverList = (z?: (n: number) => number | undefined) =>
  treeOf(
    [
      { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 1080, 2400], z: 1 },
      ...row('Result 1', 1, 3, [0, 100, 1080, 300], 1),
      ...row('Result 2', 1, 5, [0, 300, 1080, 500], 2),
      ...row('Result 3', 1, 7, [0, 500, 1080, 700], 3),
      { p: 0, c: 'android.view.View', b: [0, 100, 1080, 300], f: CLICKABLE, z: 2 },
      { p: 0, c: 'android.widget.FrameLayout', b: [0, 450, 1080, 2400], f: CLICKABLE, z: 4 },
      { p: 9, c: 'android.widget.LinearLayout', b: [0, 450, 1080, 2400], z: 1 },
      { p: 10, t: 'Now playing', b: [40, 480, 1000, 540], z: 1 },
      {
        p: 0,
        c: 'android.widget.Button',
        t: 'Help',
        b: [800, 2200, 1040, 2340],
        f: CLICKABLE,
        z: 5,
      },
      {
        p: 0,
        c: 'android.widget.Button',
        t: 'Behind',
        b: [800, 2000, 1040, 2100],
        f: CLICKABLE,
        z: 3,
      },
    ],
    z,
  );

/** A drawer kept behind the main screen, which takes no touch itself: its foot under a button of that screen. */
const drawerBehind = treeOf([
  { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 756, 2400], z: 1 },
  ...row('Inbox', 1, 3, [0, 130, 756, 250], 1),
  { p: 1, c: 'android.widget.Button', t: 'Settings', b: [60, 2210, 690, 2330], f: CLICKABLE, z: 2 },
  { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 1080, 2400], z: 2 },
  { p: 5, t: 'Notes', b: [60, 60, 1020, 120], z: 1 },
  {
    p: 5,
    c: 'android.widget.Button',
    t: 'New note',
    b: [60, 2210, 1020, 2330],
    f: CLICKABLE,
    z: 2,
  },
]);

/**
 * What a person sees through a view drawn over it: a header under a list whose rows begin below it, and a list under
 * a view as large as the screen that takes every touch and holds a hint in a corner alone.
 */
const seenThrough = treeOf([
  { p: 0, t: 'Istanbul', b: [60, 100, 1020, 200], z: 1 },
  { p: 0, c: 'android.widget.ScrollView', b: [0, 0, 1080, 2400], f: SCROLLABLE, z: 2 },
  ...row('Hotel 1', 2, 4, [0, 600, 1080, 800], 1),
  { p: 0, c: 'android.widget.LinearLayout', b: [0, 900, 1080, 2400], z: 3 },
  ...row('Hotel 2', 5, 7, [0, 1000, 1080, 1200], 1),
  { p: 0, c: 'android.widget.FrameLayout', b: [0, 0, 1080, 2400], f: CLICKABLE, z: 4 },
  { p: 8, t: 'Tap to start', b: [700, 100, 1000, 200], z: 1 },
]);

const ANDROID = { port: plainScreen, appId: 'dev.app' };
const labels = (s: Screen) => s.list.map((e) => e.label);
const READS: Reads<Screen, ScreenElement> = {
  list: (x) => x.list,
  byRef,
  covered: (x) => x.covered ?? [],
};

describe('what a view drawn over it covers', () => {
  it('is left out of the list: wholly under a panel drawn later that takes the touch and draws there', () => {
    const s = buildScreen(sheetOverList(), ANDROID);
    expect(labels(s)).not.toContain('Result 3');
    expect(labels(s)).not.toContain('Behind');
    // in part under the sheet, under a view that draws nothing, and drawn over the sheet by its order
    expect(labels(s)).toEqual(
      expect.arrayContaining(['Result 1', 'Result 2', 'Now playing', 'Help']),
    );
    expect(s.covered?.map((c) => [c.label, c.by.label])).toEqual(
      expect.arrayContaining([
        ['Result 3', 'Now playing'],
        ['Behind', 'Now playing'],
      ]),
    );
  });

  it('is kept where the tree tells no drawing order, or the same for both', () => {
    for (const z of [() => undefined, () => 1]) {
      const s = buildScreen(sheetOverList(z), ANDROID);
      expect(labels(s)).toEqual(expect.arrayContaining(['Result 3', 'Behind']));
      expect(s.covered).toBeUndefined();
    }
  });

  it('refuses a selector or a ref that names it, with what covers it, and no ref falls through to it', () => {
    const s = buildScreen(sheetOverList(), ANDROID);
    const under = s.covered?.find((c) => c.label === 'Result 3');
    expect(seekOn(s, { text: 'Result 3' }, READS)).toMatchObject({
      miss: 'covered',
      under: { label: 'Result 3', by: { label: 'Now playing' } },
    });
    expect(seekOn(s, { ref: under?.ref ?? '' }, READS)).toMatchObject({
      miss: 'covered',
      under: { ref: under?.ref },
    });
    expect(byRef(s, under?.ref ?? '')).toBeUndefined();
    expect(seekOn(s, { text: 'Result 2' }, READS)).toMatchObject({
      element: { label: 'Result 2' },
    });
  });

  it('is left out under the rows drawn over it that hold it between them, and kept where they leave a strip', () => {
    // a drawer's button behind two rows of the screen over it, a line of 3 between them, or a strip of 40
    const under = (gap: number) =>
      buildScreen(
        treeOf([
          {
            p: 0,
            c: 'android.widget.Button',
            d: 'Trash',
            b: [0, 543, 651, 637],
            f: CLICKABLE,
            z: 1,
          },
          { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 1080, 2400], z: 2 },
          // React Native's buttons, named by what they hold
          {
            p: 2,
            c: 'android.widget.Button',
            d: 'Importing',
            b: [0, 416, 1080, 557],
            f: CLICKABLE,
            z: 1,
          },
          {
            p: 2,
            c: 'android.widget.Button',
            d: 'Synchronising',
            b: [0, 557 + gap, 1080, 701],
            f: CLICKABLE,
            z: 2,
          },
        ]),
        ANDROID,
      );
    expect(labels(under(3))).not.toContain('Trash');
    expect(under(3).covered?.map((c) => [c.label, c.by.label])).toEqual([
      ['Trash', 'Synchronising'],
    ]);
    expect(labels(under(40))).toContain('Trash');
  });

  it('is never sure under a list, nor under a view that takes the touch and draws elsewhere', () => {
    const s = buildScreen(seenThrough, ANDROID);
    expect(labels(s)).toEqual(
      expect.arrayContaining(['Istanbul', 'Hotel 1', 'Hotel 2', 'Tap to start']),
    );
    expect(s.covered).toBeUndefined();
  });

  it('is kept under a screen-wide view that takes no touch, but for what a panel of its own covers', () => {
    const s = buildScreen(drawerBehind, ANDROID);
    expect(labels(s)).not.toContain('Settings');
    expect(labels(s)).toContain('Inbox');
    expect(s.covered?.map((c) => [c.label, c.by.label])).toEqual([['Settings', 'New note']]);
  });
});
