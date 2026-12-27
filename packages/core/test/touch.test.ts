import { readFileSync } from 'node:fs';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import {
  byRef,
  comparedWith,
  drawnIn,
  elementsOf,
  landing,
  oneOf,
  refName,
  touchPoint,
  withFamily,
  withShownWords,
  type Rect,
  type ScreenElement,
  type UiElement,
} from '../src/screen/index.js';

const el = (
  ref: string,
  label: string,
  [x, y, width, height]: [number, number, number, number],
  over: Partial<ScreenElement> = {},
): ScreenElement => ({
  ref,
  role: 'button',
  label,
  name: label,
  nameKind: 'label',
  rect: { x, y, width, height },
  x: Math.round(x + width / 2),
  y: Math.round(y + height / 2),
  flags: ['clickable'],
  ...over,
});

describe('the one element of several matches', () => {
  const row = el('@row', 'Wi-Fi', [0, 100, 400, 60]);
  const text = el('@text', 'Wi-Fi', [20, 110, 100, 40], { role: 'text', flags: [] });

  it('is the control that holds its own text of the same words', () => {
    expect(oneOf([row, text])).toBe(row);
    expect(oneOf([text, row])).toBe(row);
  });

  it('is the control whose own text stands a point out of it, as frames rounded apart do', () => {
    // the keyboard's first-use sheet on an iOS 26.5 simulator, as it was read
    const button = el('@button', 'Continue', [60, 818, 282, 21]);
    const label = el('@label', 'Continue', [165, 817, 73, 22], { role: 'text', flags: [] });
    expect(oneOf([button, label])).toBe(button);
    expect(oneOf([label, button])).toBe(button);
    // one that stands further out is another thing of the same words
    const apart = el('@apart', 'Continue', [165, 810, 73, 22], { role: 'text', flags: [] });
    expect(oneOf([button, apart])).toBeUndefined();
  });

  it('is the one a touch acts on of two that take the same box, as a web link and its text', () => {
    const words = el('@words', 'Nika riots', [10, 10, 80, 20], { flags: ['web'] });
    const link = el('@link', 'Nika riots', [10, 10, 80, 20], { flags: ['web', 'clickable'] });
    expect(oneOf([words, link])).toBe(link);
    expect(oneOf([link, words])).toBe(link);
  });

  it('is none of two that stand apart, and the one an index names', () => {
    const other = el('@other', 'Wi-Fi', [0, 300, 400, 60]);
    expect(oneOf([row, other])).toBeUndefined();
    expect(oneOf([row, other], 1)).toBe(other);
    expect(oneOf([row, other], 2)).toBeUndefined();
    expect(oneOf<typeof row>([])).toBeUndefined();
  });

  it('is the row inside a list frame that takes a touch and is named by every row, not the frame', () => {
    // a search's results: the frame's words are its rows' words, the first row's before its cut
    const frame = el(
      '@frame',
      'Harbour Town North Coast Hill Village South…',
      [0, 300, 1080, 2000],
      {
        role: 'tappable',
        whole: 'Harbour Town North Coast Hill Village South Coast',
      },
    );
    const first = el('@first', 'Harbour Town North Coast', [0, 300, 1080, 260], {
      role: 'tappable',
    });
    const title = el('@title', 'Harbour', [40, 320, 200, 60], { role: 'text', flags: [] });
    expect(oneOf([frame, first])).toBe(first);
    expect(oneOf([first, frame, title])).toBe(first);
    // two rows it holds are two targets, the frame none
    const second = el('@second', 'Hill Village South Coast', [0, 560, 1080, 260], {
      role: 'tappable',
    });
    expect(oneOf([frame, first, second])).toBeUndefined();
    // a control and a control inside it of the same words stay one, the outer
    const inner = el('@inner', 'Harbour Town North Coast', [20, 310, 400, 60], { role: 'switch' });
    expect(oneOf([first, inner])).toBe(first);
  });

  it('is the only row of a list whose frame takes a touch: the middle of the frame is clear of it', () => {
    // a search with one result, whose words are all the frame's words
    const only = 'Harbour Town North Coast';
    const frame = el('@frame', only, [0, 328, 1080, 2072], { role: 'tappable' });
    const row = el('@row', only, [0, 328, 1080, 260], { role: 'tappable' });
    expect(oneOf([frame, row])).toBe(row);
    expect(oneOf([row, frame])).toBe(row);
    // one that has the frame's middle too is reached by a touch on either
    const card = el('@card', only, [0, 328, 1080, 1400], { role: 'tappable' });
    expect(oneOf([frame, card])).toBe(frame);
  });

  it('is the text of an icon and the text beside it that say the same on one line, as a search box holds them', () => {
    const icon = el('@icon', 'Search', [60, 330, 90, 90], { role: 'image', flags: [] });
    const words = el('@words', 'Search', [170, 345, 740, 60], { role: 'text', flags: [] });
    expect(oneOf([icon, words])).toBe(words);
  });

  it('is none of an icon and a text on other lines, or of two texts beside each other', () => {
    const icon = el('@icon', 'Search', [60, 330, 90, 90], { role: 'image', flags: [] });
    const below = el('@below', 'Search', [170, 600, 740, 60], { role: 'text', flags: [] });
    const words = el('@words', 'Search', [170, 345, 300, 60], { role: 'text', flags: [] });
    const again = el('@again', 'Search', [500, 345, 300, 60], { role: 'text', flags: [] });
    expect(oneOf([icon, below])).toBeUndefined();
    expect(oneOf([words, again])).toBeUndefined();
  });
});

describe('where a touch on an element goes', () => {
  it('is its middle where nothing smaller has it', () => {
    const save = el('@save', 'Save', [0, 0, 200, 60]);
    expect(touchPoint(save, [save])).toEqual({ point: { x: 100, y: 30 } });
  });

  it('is clear of a smaller control of other words at its middle, along its long side', () => {
    const player = el('@player', 'Now playing', [0, 800, 400, 80]);
    const pause = el('@pause', 'Pause', [170, 810, 60, 60]);
    expect(touchPoint(player, [player, pause])).toEqual({
      point: { x: 100, y: 840 },
      why: 'clear',
      other: pause,
    });
    const tall = el('@tall', 'Now playing', [0, 0, 80, 400]);
    const middle = el('@middle', 'Pause', [10, 170, 60, 60]);
    expect(touchPoint(tall, [tall, middle]).point).toEqual({ x: 40, y: 100 });
  });

  it("is at the middle of a tab, with no word of a row's control that lies under its bar there", () => {
    // a row's control scrolled under a floating bar of tabs, within a tab's box: the bar takes the touch
    const bar = el('@bar', 'Tabs', [0, 790, 400, 84], { role: 'other', flags: [] });
    const tab = el('@tab', 'Settings', [110, 795, 94, 54], { parent: 0 });
    const cell = el('@cell', 'A post', [0, 600, 400, 260], { role: 'cell' });
    const under = el('@under', 'Share', [130, 800, 60, 30], { parent: 2 });
    expect(touchPoint(tab, [bar, tab, cell, under])).toEqual({ point: { x: 157, y: 822 } });
    // and so where the bar is no line of its own, the tab hung from nothing listed and the control from its row
    const loose = { ...tab, parent: undefined };
    expect(touchPoint(loose, [bar, loose, cell, under])).toEqual({ point: { x: 157, y: 822 } });
    // one of the bar's own is the tab's neighbour there, and is kept clear of
    const own = { ...under, parent: 0 };
    expect(touchPoint(tab, [bar, tab, cell, own])).toMatchObject({ why: 'clear', other: own });
  });

  it('stays at the middle where no point is clear, and says whose it is', () => {
    const bar = el('@bar', 'Player', [0, 0, 400, 80]);
    const wide = el('@wide', 'Pause', [0, 10, 400, 30]);
    expect(touchPoint(bar, [bar, wide])).toEqual({
      point: { x: 200, y: 40 },
      why: 'covered',
      other: wide,
    });
  });

  it('stays at the middle where a control drawn over it has it, and says whose it is', () => {
    // a row scrolled under a bar of tabs, which comes after the list in the tree's order, so it is drawn over it
    const row = el('@row', 'Orders', [0, 2150, 1080, 200], { order: 3 });
    const tab = el('@tab', 'Account', [400, 2200, 400, 200], { order: 7 });
    expect(touchPoint(row, [row, tab])).toEqual({
      point: { x: 540, y: 2250 },
      why: 'covered',
      other: tab,
    });
    // a field takes the touch as a control does; the last drawn of several is on top
    const field = el('@field', 'Search', [300, 2210, 600, 100], {
      order: 9,
      role: 'textField',
      flags: [],
    });
    expect(touchPoint(row, [row, tab, field]).other).toBe(field);
    // drawn before it, inside it, taking no touch, or the row again in its very box, it says nothing
    for (const c of [
      { ...tab, order: 1 },
      { ...tab, parent: 0 },
      { ...tab, flags: [] },
      { ...tab, rect: row.rect },
    ])
      expect(touchPoint(row, [row, c]).why).toBeUndefined();
    // a list with no order says nothing of what is on top
    const bare = { ...row, order: undefined };
    expect(touchPoint(bare, [bare, tab]).why).toBeUndefined();
  });

  it("is said of the rows Health's search bar is drawn over, as an iPhone 17 simulator on iOS 26.5 reads them", () => {
    const { elements } = JSON.parse(
      readFileSync(new URL('fixtures/health-search.json', import.meta.url), 'utf8'),
    ) as { elements: ScreenElement[] };
    const covered = elements.flatMap((e) => {
      const { why, other } = touchPoint(e, elements);
      return why && other ? [`${e.role} ${e.label} ${why} by ${other.role} ${other.label}`] : [];
    });
    expect(covered).toEqual([
      'text Tab Bar covered by textField Health',
      'cell Symptoms covered by textField Health',
      'image figure.arms.open.and.exclamationmark.magnifyingglass covered by button Summary',
      'text Symptoms covered by textField Health',
      'image Forward covered by textField Health',
    ]);
  });

  it('is not said to be under a row its list has scrolled out there, whose whole box iOS gives', () => {
    // an app's own header given before its list, with a row that reaches up behind it, as an iPhone reads them
    const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
    const tree = (listTop: number): UiElement[] => [
      { type: 'Window', rect: box(0, 0, 428, 926) },
      {
        type: 'Button',
        ref: '@b',
        label: 'Back',
        clickable: true,
        rect: box(12, 53, 41, 44),
        parent: 0,
      },
      {
        type: 'CollectionView',
        scrollable: true,
        rect: box(0, listTop, 428, 926 - listTop),
        parent: 0,
      },
      {
        type: 'Cell',
        ref: '@r',
        label: 'A row',
        clickable: true,
        rect: box(10, -107, 199, 405),
        parent: 2,
      },
      {
        type: 'Cell',
        ref: '@s',
        label: 'Another',
        clickable: true,
        rect: box(10, 310, 199, 405),
        parent: 2,
      },
    ];
    const back = (elements: UiElement[]) => {
      const list = [
        el('@b', 'Back', [12, 53, 41, 44]),
        el('@r', 'A row', [10, -107, 199, 405], { role: 'cell' }),
        el('@s', 'Another', [10, 310, 199, 405], { role: 'cell' }),
      ];
      const family = withFamily(list, elements);
      const [button] = family;
      return button && touchPoint(button, family, drawnIn(elements));
    };
    expect(back(tree(104))).toEqual({ point: { x: 33, y: 75 } });
    // a list that reaches up there does take it
    expect(back(tree(0))).toMatchObject({ why: 'covered', other: { ref: '@r' } });
  });

  it("is said to be another window's of the app, as the bubble over chosen text is one, by the windows' order", () => {
    // a phone's tree gives the bubble's window first, and a tap on the button under it pressed Select all
    const node = (over: Partial<Tree['nodes'][number]>) => ({
      p: -1,
      w: 0,
      c: 'View',
      f: 17,
      ...over,
    });
    const windows = (bubble: number, page: number): Tree['windows'] => [
      {
        type: 1,
        pkg: 'dev.app',
        layer: bubble,
        b: [118, 662, 672, 762],
        active: false,
        focused: false,
      },
      { type: 1, pkg: 'dev.app', layer: page, b: [0, 0, 720, 1600], active: true, focused: true },
    ];
    const under = (bubble: number, page: number) => {
      const elements = elementsOf({
        windows: windows(bubble, page),
        nodes: [
          node({ b: [118, 662, 672, 762] }),
          node({ p: 0, t: 'Select all', b: [360, 662, 577, 762] }),
          node({ w: 1, b: [0, 0, 720, 1600] }),
          node({ w: 1, p: 2, t: 'Listen live', b: [32, 664, 688, 754] }),
        ],
        hash: '',
        truncated: false,
        elapsedMs: 1,
      } as Tree);
      const list = withFamily(
        [
          el('n1', 'Select all', [360, 662, 217, 100]),
          el('n3', 'Listen live', [32, 664, 656, 90], { flags: ['clickable', 'web'] }),
        ],
        elements,
      );
      return touchPoint(must(list[1], 'the button'), list, drawnIn(elements));
    };
    expect(under(3, 0)).toMatchObject({ why: 'covered', other: { label: 'Select all' } });
    expect(under(0, 3)).toEqual({ point: { x: 360, y: 709 } });
  });

  describe('of a card half under the tab bar at the end of an iPhone screen', () => {
    // as three shops' apps give it: the screens the bar changes between come before the bar among its siblings
    const box = (y: number, height: number, x = 0, width = 428) => ({ x, y, width, height });
    const node = (ref: string, type: string, parent: number, rect: Rect): UiElement => ({
      ref,
      type,
      parent,
      rect,
      visible: true,
    });
    const BAR = box(843, 83);
    const right = (y: number, height: number) => box(y, height, 216, 204);
    const touched = (
      ref: string,
      card: Rect,
      { bar = BAR, type = 'TabBar', like = box(card.y, 24, 390, 24), held = false } = {},
    ) => {
      const elements: UiElement[] = [
        { ref: 'app', type: 'Application', rect: box(0, 926) },
        node('all', 'Other', 0, box(0, 926)),
        node('pages', 'Other', 1, box(0, 926)),
        node('bar', held ? 'Other' : type, 1, held ? box(0, 926) : bar),
        node('panel', 'Other', 1, box(600, 326)),
        node('card', 'Cell', 2, card),
        node('cart', 'Button', held ? 10 : 3, box(bar.y + 1, 48, 173, 82)),
        node('mail', 'Button', held ? 10 : 3, box(bar.y + 1, 48, 344, 82)),
        node('close', 'Button', 4, box(840, 60, 20, 120)),
        node('like', 'Button', 5, like),
        ...(held ? [node('its', type, 3, bar)] : []),
      ];
      const shown = ['card', 'cart', 'mail', 'close', 'like'].map((r) => {
        const { x, y, width, height } = must(elements.find((e) => e.ref === r)?.rect, r);
        return el(r, r, [x, y, width, height]);
      });
      const list = withFamily(shown, elements);
      const meant = list.find((e) => e.ref === ref);
      return touchPoint(must(meant, ref), list, drawnIn(elements));
    };

    it('is in the part above the bar, and the tab nearest its middle is said', () => {
      // a bar that floats, as iOS 26 draws it, stands in a view of its own
      for (const held of [false, true])
        expect(touched('card', right(738, 348), { held })).toMatchObject({
          point: { x: 318, y: 791 },
          why: 'clear',
          other: { ref: 'mail' },
        });
    });

    it('is clear of a control of the card at the middle of that part', () => {
      const like = box(776, 30, 303, 30);
      expect(touched('card', right(738, 348), { like })).toMatchObject({
        point: { x: 267, y: 791 },
        why: 'clear',
        other: { ref: 'mail' },
      });
    });

    it('stays where the middle is above the bar, where only an edge of the card is, and on what is no page of it', () => {
      expect(touched('card', right(640, 300))).toEqual({ point: { x: 318, y: 790 } });
      expect(touched('card', right(838, 120)).point).toEqual({ x: 318, y: 898 });
      expect(touched('cart', right(738, 348)).point).toEqual({ x: 214, y: 868 });
      expect(touched('close', right(738, 348)).point).toEqual({ x: 80, y: 870 });
    });

    it('stays with a bar at the top, one gone past the end, and a toolbar as large as the screen', () => {
      const middle = { x: 318, y: 912 };
      for (const how of [
        { bar: box(24, 83) },
        { bar: box(926, 83) },
        { bar: box(0, 926), type: 'Toolbar' },
      ])
        expect(touched('card', right(738, 348), how).point).toEqual(middle);
    });
  });

  it('is the own switch of a switch row, whose middle is its label', () => {
    const row = el('@row', 'Dark mode', [0, 0, 400, 60], { role: 'switch' });
    const own = el('@own', '', [320, 10, 60, 40], { role: 'switch' });
    expect(touchPoint(row, [row, own])).toEqual({
      point: { x: 350, y: 30 },
      why: 'own',
      other: own,
    });
  });

  it('is the own switch that stands out of its row, as an iOS 26 Settings row holds it', () => {
    const row = el('@row', 'Increase Contrast', [36, 541, 330, 28], { role: 'switch' });
    const words = el('@words', 'Increase Contrast', [36, 544, 135, 21]);
    const own = el('@own', '0', [305, 541, 63, 28], { role: 'switch' });
    expect(touchPoint(row, [row, words, own])).toEqual({
      point: { x: 337, y: 555 },
      why: 'own',
      other: own,
    });
    // the cell around them is touched on that switch too, the innermost of the two it holds
    const cell = el('@cell', 'Increase Contrast 0', [20, 528, 362, 53], { role: 'cell' });
    expect(touchPoint(cell, [cell, row, words, own])).toEqual({
      point: { x: 337, y: 555 },
      why: 'own',
      other: own,
    });
    // a cell of two switches that stand apart has no one switch of its own
    const left = el('@left', '0', [40, 541, 63, 28], { role: 'switch' });
    expect(touchPoint(cell, [cell, left, own]).why).toBeUndefined();
    // the switch of the next row is not this row's
    const next = el('@next', '0', [305, 657, 63, 28], { role: 'switch' });
    expect(touchPoint(row, [row, next]).why).toBeUndefined();
  });

  it('is the middle of a control whose smaller one says words of its own', () => {
    const card = el('@card', 'Order 42 Details', [0, 0, 400, 80]);
    const inner = el('@inner', 'Details', [170, 10, 60, 60]);
    expect(touchPoint(card, [card, inner])).toEqual({ point: { x: 200, y: 40 } });
    const cut = el('@cut', 'Order 42…', [0, 0, 400, 80], { whole: 'Order 42 Details' });
    expect(touchPoint(cut, [cut, inner]).why).toBeUndefined();
  });

  it("says the app's own bar over a web link, and nothing of what the page itself lays over it", () => {
    const link = el('@link', 'republic', [108, 814, 62, 23], {
      flags: ['web', 'clickable'],
      role: 'link',
      order: 109,
    });
    const field = el('@field', 'Address', [80, 806, 187, 20], {
      flags: [],
      role: 'textField',
      order: 124,
    });
    expect(touchPoint(link, [link, field])).toEqual({
      point: { x: 139, y: 826 },
      why: 'covered',
      other: field,
    });
    const inPage: typeof field = { ...field, flags: ['web'] };
    expect(touchPoint(link, [link, inPage]).why).toBeUndefined();
  });

  it('is the middle of what is not a listed control: plain words, a web element, one not of the list', () => {
    const pause = el('@pause', 'Pause', [170, 10, 60, 60]);
    const words = el('@words', 'Now playing', [0, 0, 400, 80], { flags: [] });
    expect(touchPoint(words, [words, pause]).why).toBeUndefined();
    const web = el('@web', 'Now playing', [0, 0, 400, 80], { flags: ['web', 'clickable'] });
    expect(touchPoint(web, [web, pause]).why).toBeUndefined();
    const player = el('@player', 'Now playing', [0, 0, 400, 80]);
    expect(touchPoint({ ...player }, [player, pause]).why).toBeUndefined();
  });

  it("is the middle of a web page's button and field two lines high, which wrap over no line", () => {
    // on an iOS 27.2 simulator a button 40 high in a page of lines 20 high was touched 5 from its right end
    const line = (y: number) =>
      el(`@${String(y)}`, 'Line', [0, y, 80, 20], { role: 'text', flags: ['web'] });
    for (const role of ['button', 'textField']) {
      const e = el('@e', 'Fast delivery', [0, 176, 402, 40], { role, flags: ['web', 'clickable'] });
      expect(landing(e, [line(276), line(452), e])).toEqual({ x: 201, y: 196 });
    }
  });

  it("is the end of a wrapped web link's first line", () => {
    const web = (label: string, box: [number, number, number, number]) =>
      el(`@${label}`, label, box, { role: 'text', flags: ['web', 'clickable'] });
    const page = [
      web('built during', [162, 1776, 630, 50]),
      web('Justinian I', [788, 1776, 189, 50]),
    ];
    const link = web('Hagia Sophia', [43, 1712, 903, 115]);
    expect(landing(link, [...page, link])).toEqual({ x: 934, y: 1737 });
    expect(touchPoint(link, [...page, link])).toEqual({ point: { x: 934, y: 1737 } });
    // a link that has the end too is said, and moves it to no strip of the box, where the text between the lines is
    const at = web('Istanbul', [900, 1712, 60, 50]);
    const drawn = {
      later: () => undefined,
      sides: (): [Rect, Rect] => [at.rect, { x: 43, y: 1700, width: 990, height: 200 }],
    };
    expect(touchPoint(link, [...page, at, link], drawn)).toEqual({
      point: { x: 934, y: 1737 },
      why: 'covered',
      other: at,
    });
  });
});

describe('the element of a ref', () => {
  const save = el('@save', 'Save', [0, 0, 200, 60]);
  const screen = {
    list: [save],
    elements: [
      {
        type: 'android.widget.FrameLayout',
        ref: '@box',
        rect: { x: 0, y: 100, width: 300, height: 201 },
      },
      { type: 'Other', ref: '@nowhere' },
    ],
  };

  it('is the listed one, else one the list leaves out, at its middle and with no words', () => {
    expect(byRef(screen, '@save')).toBe(save);
    expect(byRef(screen, '@box')).toMatchObject({
      ref: '@box',
      label: '',
      x: 150,
      y: 201,
      flags: [],
    });
    expect(byRef(screen, '@nowhere')).toBeUndefined();
    expect(byRef(screen, '@gone')).toBeUndefined();
  });
});

describe("an element's name at a touch", () => {
  it('is its ref and its words', () => {
    expect(refName('@a1', 'Play "now"')).toBe('@a1 "Play \\"now\\""');
  });

  it('says the words it was shown with where they are not its words now', () => {
    expect(withShownWords('@a1 "Close 720p60"', '@a1', 'Play 02:37')).toBe(
      '@a1 "Close 720p60" (shown as "Play 02:37")',
    );
  });

  it('is left as it is with the same words, with a note after them, and with nothing shown', () => {
    expect(withShownWords('@a1 "Play"', '@a1', 'Play')).toBe('@a1 "Play"');
    expect(
      withShownWords('@a1 "Play" at 10,20, clear of @b "Pause" at its middle', '@a1', 'Play'),
    ).toBe('@a1 "Play" at 10,20, clear of @b "Pause" at its middle');
    expect(withShownWords('@a1 "Play"', '@a1', undefined)).toBe('@a1 "Play"');
    // words that only begin the same are other words
    expect(withShownWords('@a1 "Player"', '@a1', 'Play')).toBe('@a1 "Player" (shown as "Play")');
  });
});

describe('the read a touch is compared with', () => {
  it('is the one its selector was found on, where the touch names a read at all', () => {
    expect(comparedWith({ before: 'old', read: 'tree' }, 'new')).toEqual({
      before: 'new',
      read: 'tree',
    });
    expect(comparedWith({ before: 'old' }, 'new', 'new')).toEqual({ before: 'new' });
  });

  it('stays the one before the call for a ref or a point, for targets of two reads, and with none named', () => {
    const opts = { before: 'old' };
    expect(comparedWith(opts, undefined)).toBe(opts);
    expect(comparedWith(opts)).toBe(opts);
    expect(comparedWith(opts, 'new', 'newer')).toBe(opts);
    expect(comparedWith(opts, 'new', undefined)).toBe(opts);
    expect(comparedWith({}, 'new')).toEqual({});
  });
});
