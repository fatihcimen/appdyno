import { describe, expect, it } from 'vitest';
import { screenElements, withStableRefs, type UiElement } from '../src/screen/index.js';
import { plainScreen } from './plain-screen.js';

const android = { port: plainScreen };
const node = (
  ref: string,
  parent: number | undefined,
  [x, y, width, height]: [number, number, number, number],
  more: Partial<UiElement> = {},
): UiElement => ({
  type: 'android.widget.FrameLayout',
  ref,
  ...(parent !== undefined && { parent }),
  rect: { x, y, width, height },
  ...more,
});

describe('what tells two fields apart', () => {
  /** A settings page's form: a list of choices, then each field alone in its row, named by its own label. */
  const form = (fields: string[]) => [
    node('n0', undefined, [0, 0, 820, 1180]),
    node('n1', 0, [0, 100, 820, 900], { type: 'Table' }),
    node('n2', 1, [0, 110, 820, 44], { type: 'Cell', label: 'Off', clickable: true }),
    node('n3', 1, [0, 154, 820, 44], { type: 'Cell', label: 'Manual', clickable: true }),
    node('n4', 1, [0, 198, 820, 44], { type: 'Cell', label: 'Automatic', clickable: true }),
    ...fields.flatMap((name, k) => [
      node(`n${5 + 2 * k}`, 1, [0, 260 + k * 44, 820, 44], { type: 'Cell' }),
      node(`n${6 + 2 * k}`, 5 + 2 * k, [200, 260 + k * 44, 600, 44], {
        type: 'TextField',
        label: name,
        editable: true,
        clickable: true,
      }),
    ]),
  ];
  const refs = (fields: string[]) =>
    Object.fromEntries(
      screenElements(withStableRefs(form(fields), android), android)
        .filter((e) => e.role === 'textField')
        .map((e) => [e.label, e.ref]),
    );

  it('is their own names, where what holds them both says the same of each', () => {
    const manual = refs(['Server', 'Port']);
    // none is the other's with a count after it: a ref read before names the field it named, or none
    expect(Object.values(manual).every((r) => /^@\w+$/.test(r))).toBe(true);
    expect(manual.Server).not.toBe(manual.Port);
    // the page in its other mode holds one field, which is no field of the first
    const automatic = refs(['URL']);
    expect([manual.Server, manual.Port]).not.toContain(automatic.URL);
    // and each keeps its ref as the page changes around it
    expect(refs(['Server', 'Port', 'Username'])).toMatchObject(manual);
  });
});

describe('what tells like elements apart', () => {
  it('is never the words of an element hidden, or of no size, beside them', () => {
    // a gallery's grid and its fast scroller, whose thumb is 0x0 and hidden until the grid scrolls
    const cells = [0, 1, 2].map((i) =>
      node(`n${3 + i}`, 2, [i * 360, 300, 360, 360], {
        identifier: 'dev.app:id/media_item_holder',
        clickable: true,
      }),
    );
    const els = [
      node('n0', undefined, [0, 0, 1080, 2400]),
      node('n1', 0, [0, 300, 1080, 2100]),
      node('n2', 1, [0, 300, 1080, 2100], { type: 'androidx.recyclerview.widget.RecyclerView' }),
      ...cells,
      node('n6', 1, [1046, 353, 0, 0], { type: 'android.widget.ImageView', label: 'handleImage' }),
      node('n7', 1, [0, 700, 1080, 50], {
        type: 'android.widget.TextView',
        text: 'Scrolling',
        visible: false,
      }),
    ];
    const listed = screenElements(withStableRefs(els, android), android).filter(
      (e) => e.id === 'media_item_holder',
    );
    expect(listed.map((e) => e.refContext)).toEqual([undefined, undefined, undefined]);
  });

  it('is the name of their own row, which the row says twice: as itself and in a button inside', () => {
    // a settings page of toggles: each row a switch of its name, holding a button of that name and a switch "0"
    const rows = ['Bold Text', 'Show Borders', 'More Contrast'].flatMap((name, k) => {
      const y = 100 + k * 60;
      const at = 3 + k * 3;
      return [
        node(`n${at}`, 2, [36, y, 330, 28], { type: 'Switch', label: name, clickable: true }),
        node(`n${at + 1}`, at, [36, y + 4, 100, 20], { type: 'Button', label: name }),
        node(`n${at + 2}`, at, [305, y, 63, 28], { type: 'Switch', label: '0', clickable: true }),
      ];
    });
    const els = [
      node('n0', undefined, [0, 0, 402, 874]),
      node('n1', 0, [0, 0, 402, 874]),
      node('n2', 1, [0, 60, 402, 800], { type: 'Table' }),
      ...rows,
      node('n12', 2, [36, 300, 86, 20], { type: 'StaticText', label: 'Larger Text' }),
    ];
    const knobs = screenElements(withStableRefs(els, android), android).filter(
      (e) => e.label === '0',
    );
    expect(knobs.map((e) => e.refContext)).toEqual(['Bold Text', 'Show Borders', 'More Contrast']);
    // each its own ref, with no place in a row of likes that a change of one would move
    expect(knobs.every((e) => /^@\w+$/.test(e.ref))).toBe(true);
    expect(new Set(knobs.map((e) => e.ref)).size).toBe(3);
  });
});

describe('a control whose own row hides its words', () => {
  const contexts = (els: UiElement[], label: string) =>
    screenElements(withStableRefs(els, android), android)
      .filter((e) => e.role === 'button' && e.label === label)
      .map((e) => [e.y, e.refContext]);

  it('takes no name from the next row on Android, where a list drawn edge to edge has its first row under the status bar', () => {
    // a Pixel 6 on API 37, the fixture's List: rows of 174 px, the first row's words not visible, its button half out
    const rows = Array.from({ length: 4 }, (_, k) => {
      const [top, at, under] = [k * 177, 5 + k * 4, k === 0];
      const words = { type: 'android.widget.TextView', ...(under && { visible: false }) };
      return [
        node(`n${at}`, 3, [0, top, 1080, 174], { type: 'android.widget.LinearLayout' }),
        node(`n${at + 1}`, at, [24, top + 61, 612, 51], { ...words, text: `Product ${k + 1}` }),
        node(`n${at + 2}`, at, [636, top + 61, 189, 51], { ...words, text: 'In basket: 0' }),
        node(`n${at + 3}`, at, [825, top + 24, 231, 126], {
          type: 'android.widget.Button',
          text: 'ADD',
          identifier: 'dev.appdyno.fixture:id/add_button',
          clickable: true,
        }),
      ];
    }).flat();
    const els = [
      node('n0', undefined, [0, 0, 1080, 2400]),
      node('n1', 0, [0, 0, 1080, 2400], { type: 'android.widget.LinearLayout' }),
      node('n2', 1, [0, 0, 1080, 2400], { identifier: 'android:id/content' }),
      node('n3', 2, [0, 0, 1080, 2400], { type: 'android.widget.ListView' }),
      node('n4', 3, [0, 0, 0, 0]),
      ...rows,
    ];
    const adds = contexts(els, 'ADD');
    // the first row's button has no row to name it, and the second row's alone is Product 2's
    expect(adds).toEqual([
      [87, undefined],
      [264, 'Product 2'],
      [441, 'Product 3'],
      [618, 'Product 4'],
    ]);
    const refs = screenElements(withStableRefs(els, android), android)
      .filter((e) => e.label === 'ADD')
      .map((e) => e.ref);
    expect(new Set(refs).size).toBe(4);
    expect(refs.every((r) => /^@\w+$/.test(r))).toBe(true);
  });

  it('takes none on iOS, where a cell under the navigation bar gives its button and not its words', () => {
    // a SwiftUI list as XCTest gives it: each cell its words and its button, the first cell's words not in the tree
    const cell = (k: number, words: boolean, at: number) => {
      const top = 47 + k * 52;
      return [
        node(`c${k}`, 2, [0, top, 402, 52], { type: 'Cell' }),
        ...(words
          ? [
              node(`t${k}`, at, [20, top + 16, 200, 20], {
                type: 'StaticText',
                label: `Product ${k + 1}`,
              }),
            ]
          : []),
        node(`b${k}`, at, [322, top + 9, 60, 34], {
          type: 'Button',
          label: 'Add',
          identifier: 'add_button',
          clickable: true,
        }),
      ];
    };
    const els = [
      node('n0', undefined, [0, 0, 402, 874], { type: 'Application' }),
      node('n1', 0, [0, 0, 402, 874], { type: 'Window' }),
      node('n2', 1, [0, 0, 402, 874], { type: 'CollectionView' }),
      ...cell(0, false, 3),
      ...cell(1, true, 5),
      ...cell(2, true, 8),
    ];
    expect(contexts(els, 'Add').map(([, said]) => said)).toEqual([
      undefined,
      'Product 2',
      'Product 3',
    ]);
  });

  it('takes none where rows hold nothing of their own, and each control the words on its own line', () => {
    // a list whose words and buttons are all the list's own, the first line's words hidden
    const line = (k: number) => [
      node(`t${k}`, 1, [20, 20 + k * 100, 300, 40], {
        type: 'StaticText',
        label: `Product ${k + 1}`,
        ...(k === 0 && { visible: false }),
      }),
      node(`b${k}`, 1, [320, 10 + k * 100, 60, 60], {
        type: 'Button',
        label: 'Add',
        clickable: true,
      }),
    ];
    const els = [
      node('n0', undefined, [0, 0, 402, 874]),
      node('n1', 0, [0, 0, 402, 874], { type: 'Table' }),
      ...line(0),
      ...line(1),
      ...line(2),
    ];
    expect(contexts(els, 'Add').map(([, said]) => said)).toEqual([
      undefined,
      'Product 2',
      'Product 3',
    ]);
  });

  it("still takes the name of what holds it with its likes, which is on no like's line", () => {
    // a card of two buttons alike under its title, beside another such card
    const card = (k: number, title: string, at: number) => [
      node(`c${k}`, 1, [0, k * 300, 402, 280]),
      node(`h${k}`, at, [20, k * 300 + 10, 300, 30], { type: 'StaticText', label: title }),
      node(`a${k}`, at, [20, k * 300 + 200, 150, 44], {
        type: 'Button',
        label: 'Open',
        clickable: true,
      }),
      node(`b${k}`, at, [200, k * 300 + 200, 150, 44], {
        type: 'Button',
        label: 'Open',
        clickable: true,
      }),
    ];
    const els = [
      node('n0', undefined, [0, 0, 402, 874]),
      node('n1', 0, [0, 0, 402, 874]),
      ...card(0, 'Fruit', 2),
      ...card(1, 'Bread', 6),
    ];
    expect(contexts(els, 'Open').map(([, said]) => said)).toEqual([
      'Fruit',
      'Fruit',
      'Bread',
      'Bread',
    ]);
  });

  /** A home whose cards name nothing, in one list with a carousel's count of its pages. */
  const home = (count: string, more: UiElement[] = []) => [
    node('n0', undefined, [0, 0, 360, 780]),
    node('n1', 0, [0, 100, 360, 600], { type: 'androidx.recyclerview.widget.RecyclerView' }),
    node('n2', 1, [300, 190, 40, 16], { type: 'android.widget.TextView', text: count }),
    ...[0, 1, 2].map((i) =>
      node(`n${3 + i}`, 1, [10 + i * 110, 120, 100, 160], {
        type: 'android.view.ViewGroup',
        identifier: 'banner',
        clickable: true,
      }),
    ),
    ...more,
  ];
  const listed = (tree: UiElement[]) => screenElements(withStableRefs(tree, android), android);

  it('is no count that stands beside all of them: it turns by itself, and their refs with it', () => {
    const cards = (count: string) => listed(home(count)).filter((e) => e.id === 'banner');
    expect(cards('6/11')).toHaveLength(3);
    expect(cards('6/11').map((e) => e.refContext)).toEqual([undefined, undefined, undefined]);
    expect(cards('7/11').map((e) => e.ref)).toEqual(cards('6/11').map((e) => e.ref));
  });

  it('is a number where it is their own, as the day whose button this is', () => {
    const days = [7, 8, 9].flatMap((day, i) => [
      node(`n${2 + i * 3}`, 1, [10 + i * 110, 120, 100, 100]),
      node(`n${3 + i * 3}`, 2 + i * 3, [40 + i * 110, 130, 20, 20], {
        type: 'android.widget.TextView',
        text: String(day),
      }),
      node(`n${4 + i * 3}`, 2 + i * 3, [30 + i * 110, 170, 40, 40], {
        type: 'android.widget.ImageButton',
        identifier: 'add',
        clickable: true,
      }),
    ]);
    const tree = [
      node('n0', undefined, [0, 0, 360, 780]),
      node('n1', 0, [0, 100, 360, 600], { type: 'android.widget.GridView' }),
      ...days,
    ];
    const buttons = listed(tree).filter((e) => e.id === 'add');
    expect(buttons.map((e) => e.refContext)).toEqual(['7', '8', '9']);
  });
});
