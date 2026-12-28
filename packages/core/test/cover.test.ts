import type { Tree, WireNode } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { describe, expect, it } from 'vitest';
import { encodePng, type Image } from '../src/png.js';
import {
  blankIn,
  buildScreen,
  byRef,
  CoverLooks,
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

/**
 * A page kept over the app's home, as wide as the screen and taking no touch: a drawing with no words, a title and a
 * button. Of the home's rows one lies beside them all, one partly under the title, one under the drawing but for its
 * sides, and one under the button but for its edges.
 */
const pageOverHome = treeOf([
  { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 1080, 2400], z: 1 },
  ...row('Groceries', 1, 3, [0, 100, 1080, 260], 1),
  ...row('Meals', 1, 5, [0, 500, 1080, 700], 2),
  ...row('Pharmacy', 1, 7, [0, 1250, 1080, 1450], 3),
  ...row('Wallet', 1, 9, [300, 1780, 700, 1980], 4),
  { p: 0, c: 'android.widget.FrameLayout', b: [0, 0, 1080, 2400], z: 2 },
  { p: 10, c: 'android.widget.ImageView', b: [100, 300, 980, 1300], z: 1 },
  { p: 10, t: 'Where should it go?', b: [40, 1400, 1040, 1560], z: 2 },
  { p: 10, c: 'android.widget.Button', t: 'Allow', b: [40, 1800, 1040, 1960], f: CLICKABLE, z: 3 },
]);

/**
 * A page of suggestions over a grid whose cards have no words the tree tells: rows of the page hold a card between them
 * down to the keyboard, which holds the rest of it, and another reaches above the first row.
 */
const cardsUnderRows: Tree = {
  ...treeOf([
    { p: 0, c: 'android.widget.LinearLayout', b: [0, 0, 1080, 2400], z: 1 },
    { p: 1, c: 'android.widget.FrameLayout', b: [40, 800, 400, 1700], f: CLICKABLE, z: 1 },
    { p: 1, c: 'android.widget.FrameLayout', b: [440, 300, 800, 1700], f: CLICKABLE, z: 2 },
    { p: 0, c: 'android.widget.ScrollView', b: [0, 400, 1080, 2400], f: SCROLLABLE, z: 2 },
    ...row('red shoes', 4, 6, [0, 400, 1080, 900], 1),
    ...row('blue shoes', 4, 8, [0, 900, 1080, 1500], 2),
  ]),
};
const withKeyboard = {
  port: {
    ...plainScreen,
    keyboardOpen: () => true,
    keyboardArea: () => ({ x: 0, y: 1400, width: 1080, height: 1000 }),
  },
  appId: 'dev.app',
};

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
      expect(s.unsure).toBeUndefined();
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

  it('under a screen-wide view that takes no touch, is kept until a picture of it shows nothing there', () => {
    const s = buildScreen(drawerBehind, ANDROID);
    expect(labels(s)).not.toContain('Settings');
    expect(labels(s)).toContain('Inbox');
    // the row, named by the words inside it, is asked as they are
    const asked = new Set(s.unsure?.map((a) => a.key));
    expect(s.unsure?.map((a) => s.list.find((e) => e.ref === a.ref)?.label)).toEqual([
      'Inbox',
      'Inbox',
    ]);
    const looked = buildScreen(drawerBehind, ANDROID, undefined, (key) => asked.has(key));
    expect(labels(looked)).not.toContain('Inbox');
    expect(looked.covered?.map((c) => c.label)).toEqual(
      expect.arrayContaining(['Inbox', 'Settings']),
    );
    expect(looked.unsure).toBeUndefined();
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

  it('is left out under the rows of a list that hold it between them, wherever in a row its words stand', () => {
    // a drawer of chapters over a page's bar of buttons, its last row cut by the screen's foot with its words past it; a
    // row with no words is a gap the page is seen through
    const under = (last: string | undefined) =>
      buildScreen(
        treeOf([
          { p: 0, c: 'android.widget.LinearLayout', b: [0, 2150, 1080, 2340], z: 1 },
          ...['Save', 'Theme'].map((t, i) => ({
            p: 1,
            c: 'android.widget.Button',
            t,
            b: [i * 648, 2150, i * 648 + 216, 2340] as WireNode['b'],
            f: CLICKABLE,
            z: i + 1,
          })),
          { p: 0, c: 'android.widget.ListView', b: [292, 128, 1080, 2340], f: SCROLLABLE, z: 2 },
          {
            p: 4,
            c: 'android.widget.LinearLayout',
            b: [292, 2120, 1080, 2300],
            f: CLICKABLE,
            z: 1,
          },
          { p: 5, t: 'Chapter 8', b: [376, 2164, 896, 2256], z: 1 },
          {
            p: 4,
            c: 'android.widget.LinearLayout',
            b: [292, 2300, 1080, 2340],
            f: CLICKABLE,
            z: 2,
          },
          ...(last === undefined
            ? []
            : [{ p: 7, t: last, b: [376, 2340, 896, 2340], f: 16, z: 1 }]),
        ] as Partial<WireNode>[]),
        ANDROID,
      );
    expect(labels(under('Chapter 9'))).toContain('Save');
    expect(labels(under('Chapter 9'))).not.toContain('Theme');
    expect(under('Chapter 9').covered?.map((c) => c.label)).toEqual(['Theme']);
    expect(labels(under(undefined))).toContain('Theme');
  });

  it('is left out where the keyboard holds the rest of it, under rows that hold it down to the keyboard', () => {
    const cards = (s: Screen) => s.list.filter((e) => e.rect.width === 360).map((e) => e.rect.y);
    // with no keyboard its foot is seen below the rows
    expect(cards(buildScreen(cardsUnderRows, ANDROID))).toEqual([800, 300]);
    expect(cards(buildScreen(cardsUnderRows, withKeyboard))).toEqual([300]);
  });

  it('is never sure under a list, nor under a view that takes the touch and draws elsewhere', () => {
    const s = buildScreen(seenThrough, ANDROID);
    expect(labels(s)).toEqual(
      expect.arrayContaining(['Istanbul', 'Hotel 1', 'Hotel 2', 'Tap to start']),
    );
    expect(s.covered).toBeUndefined();
    expect(new Set(s.unsure?.map((a) => s.list.find((e) => e.ref === a.ref)?.label))).toEqual(
      new Set(['Istanbul', 'Hotel 1', 'Hotel 2']),
    );
  });
});

/** A white picture of `w` x `h`, with dark marks in the boxes `ink` gives, as words drawn there. */
function picture(
  w: number,
  h: number,
  ink: [number, number, number, number][] = [],
  rgb = 40,
): Image {
  const data = new Uint8Array(w * h * 3).fill(255);
  for (const [x, y, iw, ih] of ink)
    for (let j = y; j < y + ih; j++)
      for (let i = x; i < x + iw; i++) data.fill(rgb, (j * w + i) * 3, (j * w + i) * 3 + 3);
  return { width: w, height: h, channels: 3, data };
}

describe('a picture of what may be covered', () => {
  it('is blank where one colour fills the box and the band around it, and not where something is drawn', () => {
    const img = picture(100, 100, [[10, 10, 30, 8]]);
    expect(blankIn(img, { x: 0, y: 50, width: 100, height: 30 }, 1)).toBe(true);
    expect(blankIn(img, { x: 0, y: 0, width: 100, height: 30 }, 1)).toBe(false);
    // the same box in tap units twice the picture's
    expect(blankIn(img, { x: 0, y: 0, width: 200, height: 60 }, 0.5)).toBe(false);
    const fade = picture(100, 100);
    for (let p = 0; p < fade.data.length; p++) fade.data[p] = Math.floor(p / 300) * 2;
    expect(blankIn(fade, { x: 0, y: 0, width: 100, height: 100 }, 1)).toBe(false);
    // a swatch of one colour on another is something shown
    const swatch = picture(100, 100, [[40, 40, 20, 20]], 200);
    expect(blankIn(swatch, { x: 40, y: 40, width: 20, height: 20 }, 1)).toBe(false);
  });

  it('sees a short word at one end of a row as wide as an opened foldable, or a tablet, as it does on a phone', () => {
    // "Item 1" on a Galaxy Z Fold's inner display: 167 pixels of 46,620 in the picture, 1 in 279
    const row = { x: 21, y: 62, width: 779, height: 62 };
    expect(blankIn(picture(800, 200, [[24, 86, 42, 4]]), row, 1)).toBe(false);
    expect(blankIn(picture(800, 200, [[740, 86, 42, 4]]), row, 1)).toBe(false);
    // specks are none, wherever they lie: no more to a phone's width than a phone's row may have
    const specks: [number, number, number, number][] = [
      [100, 80, 10, 8],
      [600, 90, 10, 8],
    ];
    expect(blankIn(picture(800, 200, specks), row, 1)).toBe(true);
    expect(blankIn(picture(360, 200, [[24, 86, 14, 7]]), { ...row, x: 0, width: 360 }, 1)).toBe(
      true,
    );
  });

  it("leaves out the words of what is drawn over it, as a panel's button over a row it hides", () => {
    // the panel's "Comments" over the row's top, and over the band above it
    const img = picture(100, 100, [[5, 48, 30, 10]]);
    const row = { x: 0, y: 50, width: 100, height: 30 };
    expect(blankIn(img, row, 1)).toBe(false);
    expect(blankIn(img, row, 1, [{ x: 4, y: 47, width: 32, height: 12 }])).toBe(true);
    // the row's own words beside them are still seen
    const seen = picture(100, 100, [
      [5, 48, 30, 10],
      [50, 60, 20, 8],
    ]);
    expect(blankIn(seen, row, 1, [{ x: 4, y: 47, width: 32, height: 12 }])).toBe(false);
  });

  /** Pictures of the drawer's screen at a tenth of its size: white but for the notes' words, or with the drawer's too. */
  const NOTES = encodePng(
    picture(108, 240, [
      [6, 6, 40, 6],
      [6, 221, 50, 10],
    ]),
  );
  const DRAWER = encodePng(
    picture(108, 240, [
      [6, 6, 40, 6],
      [6, 221, 50, 10],
      [12, 16, 30, 6],
    ]),
  );
  const shooting = (...shots: Buffer[]) => {
    const taken: number[] = [];
    return {
      taken,
      shoot: () => {
        taken.push(1);
        const next = shots[Math.min(taken.length - 1, shots.length - 1)];
        return next ? Promise.resolve(next) : Promise.reject(new Error('no picture'));
      },
    };
  };
  const reading = (looks: CoverLooks) => () =>
    buildScreen(drawerBehind, ANDROID, undefined, looks.blank);

  it('leaves out what two pictures show nothing of, and asks of it no more', async () => {
    const looks = new CoverLooks();
    const build = reading(looks);
    const { taken, shoot } = shooting(NOTES);
    expect(labels(await looks.look(build(), shoot, build))).not.toContain('Inbox');
    expect(labels(await looks.look(build(), shoot, build))).not.toContain('Inbox');
    expect(taken).toHaveLength(2);
  });

  /** The page's drawing, title and button at a tenth of its size, with what else is seen. */
  const pageShot = (...more: [number, number, number, number][]) =>
    encodePng(picture(108, 240, [[14, 36, 60, 80], [6, 142, 80, 10], [4, 180, 100, 16], ...more]));
  const home = ['Groceries', 'Meals', 'Pharmacy', 'Wallet'];
  const homeUnder = async (...shots: Buffer[]) => {
    const looks = new CoverLooks();
    const build = () => buildScreen(pageOverHome, ANDROID, undefined, looks.blank);
    const s = await looks.look(build(), shooting(...shots).shoot, build);
    return labels(s).filter((l) => !['Where should it go?', 'Allow'].includes(l));
  };

  it('leaves out all that a page hides which draws over some of it: nothing shows beside what it draws', async () => {
    expect([...new Set(labels(buildScreen(pageOverHome, ANDROID)))]).toEqual(
      expect.arrayContaining(home),
    );
    expect(await homeUnder(pageShot())).toEqual([]);
  });

  it('keeps what lies under what a page draws where anything beside that shows: it is seen through', async () => {
    // the words of the row beside the page's own things, and those of the one partly under its title
    const seen = await homeUnder(pageShot([6, 14, 30, 8], [8, 131, 30, 7]));
    expect([...new Set(seen)].sort()).toEqual(home);
  });

  it('keeps what only one picture showed nothing of, as one taken a frame later than the tree', async () => {
    const looks = new CoverLooks();
    const build = reading(looks);
    const { taken, shoot } = shooting(NOTES, DRAWER);
    expect(labels(await looks.look(build(), shoot, build))).toContain('Inbox');
    expect(labels(await looks.look(build(), shoot, build))).toContain('Inbox');
    expect(taken).toHaveLength(2);
  });

  it('asks again where the view over it moved, as a drawer pictured while it slid in', async () => {
    const looks = new CoverLooks();
    // the drawer 40 points lower than where it comes to stand, its rows' words still to be seen under it
    const sliding: typeof drawerBehind = {
      ...drawerBehind,
      nodes: drawerBehind.nodes.map((n, i) => (i === 5 ? { ...n, b: [0, 40, 1080, 2440] } : n)),
    };
    const { taken, shoot } = shooting(DRAWER, NOTES);
    const slid = () => buildScreen(sliding, ANDROID, undefined, looks.blank);
    expect(labels(await looks.look(slid(), shoot, slid))).toContain('Inbox');
    const build = reading(looks);
    expect(labels(await looks.look(build(), shoot, build))).not.toContain('Inbox');
    expect(taken).toHaveLength(3);
  });

  it('looks again at what a picture showed nothing of, once the screen changed: a popup had lain over it', async () => {
    let now = 0;
    const looks = new CoverLooks(() => now);
    // the picture white over the drawer's rows, as under a popup's card; then the card gone, and its layout with it
    const { taken, shoot } = shooting(NOTES, NOTES, DRAWER);
    const at = (hash: string) => () =>
      buildScreen({ ...drawerBehind, hash }, ANDROID, undefined, looks.blank);
    const read = async (hash: string) => labels(await looks.look(at(hash)(), shoot, at(hash)));
    expect(await read('popup')).not.toContain('Inbox');
    // a wait's reads of a screen that moves take no picture each
    now = 200;
    expect(await read('closing')).not.toContain('Inbox');
    expect(taken).toHaveLength(2);
    now = 2_000;
    expect(await read('home')).toContain('Inbox');
    expect(taken).toHaveLength(3);
    // asked as one never looked at, and then no more
    expect(await read('home')).toContain('Inbox');
    now = 9_000;
    expect(await read('scrolled')).toContain('Inbox');
    expect(taken).toHaveLength(4);
  });

  it('takes one picture for all that is still hidden after a change, and none where nothing changed', async () => {
    let now = 0;
    const looks = new CoverLooks(() => now);
    const { taken, shoot } = shooting(NOTES);
    const at = (hash: string) => () =>
      buildScreen({ ...drawerBehind, hash }, ANDROID, undefined, looks.blank);
    for (const [ms, hash, pictures] of [
      [0, 'a', 2],
      [5_000, 'a', 2],
      [9_000, 'b', 3],
      [20_000, 'b', 3],
    ] as const) {
      now = ms;
      expect(labels(await looks.look(at(hash)(), shoot, at(hash)))).not.toContain('Inbox');
      expect(taken).toHaveLength(pictures);
    }
  });

  it('keeps all where no picture comes, as of a window marked secure, and asks no more', async () => {
    const looks = new CoverLooks();
    const build = reading(looks);
    const { taken, shoot } = shooting();
    expect(labels(await looks.look(build(), shoot, build))).toContain('Inbox');
    expect(labels(await looks.look(build(), shoot, build))).toContain('Inbox');
    expect(taken).toHaveLength(1);
  });
});
