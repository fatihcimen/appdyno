import { describe, expect, it } from 'vitest';
import { must } from '../src/must.js';
import {
  buildScreen,
  diffScreens,
  diffText,
  elementLine,
  elementsOf,
  fold,
  oneOf,
  personNeeded,
  refHash,
  renderFolded,
  screenElements,
  selectIn,
  withStableRefs,
  type UiElement,
} from '../src/screen/index.js';
import type { WireNode } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { plainScreen } from './plain-screen.js';

const ios = { port: plainScreen, appId: 'com.example.app' };
const button = (label: string, y: number, ref: string, identifier?: string): UiElement => ({
  type: 'Button',
  label,
  ref,
  parent: 0,
  ...(identifier && { identifier }),
  rect: { x: 10, y, width: 200, height: 44 },
});
const root: UiElement = {
  type: 'Window',
  ref: '@e1',
  rect: { x: 0, y: 0, width: 402, height: 874 },
};
const refs = (els: UiElement[]) =>
  Object.fromEntries(screenElements(withStableRefs(els, ios), ios).map((e) => [e.label, e.ref]));

describe('stable refs', () => {
  it('name the same element after a re-read that numbered it differently', () => {
    const a = refs([root, button('Kampanyalar', 100, '@e2'), button('Sepete ekle', 160, '@e3')]);
    const b = refs([
      root,
      button('Yeni', 40, '@e2'),
      button('Kampanyalar', 100, '@e3'),
      button('Sepete ekle', 160, '@e4'),
    ]);
    expect(a['Sepete ekle']).toMatch(/^@[a-z0-9]{4}$/);
    expect(b['Sepete ekle']).toBe(a['Sepete ekle']);
    expect(b.Kampanyalar).toBe(a.Kampanyalar);
  });

  it('keep an element with a unique id when its text changes; identical ones get an ordinal', () => {
    const before = refs([root, button('₺39,90', 100, '@e2', 'basket_total')]);
    const after = refs([root, button('₺45,90', 100, '@e2', 'basket_total')]);
    expect(after['₺45,90']).toBe(before['₺39,90']);
    const twins = screenElements(
      withStableRefs([root, button('Ekle', 100, '@e2'), button('Ekle', 160, '@e3')], ios),
      ios,
    ).map((e) => e.ref);
    expect(twins[1]).toBe(`${String(twins[0])}-2`);
  });

  it('keep a field with no id while its placeholder comes and its text is typed, by what is around it', () => {
    const bar: UiElement = {
      ...root,
      type: 'Other',
      ref: '@e2',
      parent: 0,
      rect: { x: 0, y: 100, width: 402, height: 50 },
    };
    const field = (words: Partial<UiElement>): UiElement[] => [
      root,
      bar,
      {
        type: 'Button',
        label: 'search purple',
        ref: '@e3',
        parent: 1,
        rect: { x: 0, y: 100, width: 50, height: 50 },
      },
      {
        type: 'TextField',
        ref: '@e4',
        parent: 1,
        editable: true,
        rect: { x: 60, y: 100, width: 300, height: 50 },
        ...words,
      },
    ];
    const refOf = (words: Partial<UiElement>) =>
      screenElements(withStableRefs(field(words), ios), ios).find((e) => e.role === 'textField')
        ?.ref;
    const empty = refOf({});
    expect(empty).toMatch(/^@[a-z0-9]{4}$/);
    expect(refOf({ placeholder: 'Search in locals' })).toBe(empty);
    expect(refOf({ label: 'kahve', placeholder: 'Search in locals' })).toBe(empty);
  });

  it('two identities with the same short form both take the long form, whatever their order', () => {
    const short = new Map<string, string>();
    let pair: [string, string] | undefined;
    for (let n = 0; !pair; n++) {
      const label = `x${n}`;
      const h = refHash(`button"${label}"`).slice(-4);
      const before = short.get(h);
      if (before !== undefined) pair = [before, label];
      else short.set(h, label);
    }
    const of = (labels: string[]) =>
      refs([root, ...labels.map((l, i) => button(l, 100 + i * 60, `@e${i + 2}`))]);
    const ab = of(pair);
    expect(ab[pair[0]]).toMatch(/^@[a-z0-9]{7}$/);
    expect(ab[pair[1]]).toMatch(/^@[a-z0-9]{7}$/);
    expect(ab[pair[0]]).not.toBe(ab[pair[1]]);
    expect(of([pair[1], pair[0]])).toEqual(ab);
  });

  it('give identical buttons in cards the card name, kept across a scroll', () => {
    const card = (name: string, y: number, base: number): UiElement[] => [
      {
        type: 'android.widget.LinearLayout',
        ref: `n${base}`,
        parent: 0,
        rect: { x: 0, y, width: 1080, height: 120 },
      },
      {
        type: 'android.widget.TextView',
        text: name,
        ref: `n${base + 1}`,
        parent: base,
        rect: { x: 20, y, width: 500, height: 100 },
      },
      {
        type: 'android.widget.Button',
        text: 'Ekle',
        ref: `n${base + 2}`,
        parent: base,
        clickable: true,
        rect: { x: 800, y, width: 200, height: 100 },
      },
    ];
    const win: UiElement = {
      type: 'android.widget.FrameLayout',
      ref: 'n0',
      rect: { x: 0, y: 0, width: 1080, height: 2400 },
    };
    const android = { port: plainScreen };
    const read = (els: UiElement[]) => screenElements(withStableRefs(els, android), android);
    const a = read([win, ...card('Süt', 200, 1), ...card('Yumurta', 400, 4)]);
    const b = read([win, ...card('Yumurta', 200, 1), ...card('Ekmek', 400, 4)]);
    const ekle = (l: typeof a, ctx: string) =>
      must(
        l.find((e) => e.label === 'Ekle' && e.refContext === ctx),
        ctx,
      ).ref;
    expect(ekle(a, 'Yumurta')).toBe(ekle(b, 'Yumurta'));
    expect(ekle(a, 'Süt')).not.toBe(ekle(a, 'Yumurta'));
    expect(
      elementLine(
        must(
          a.find((e) => e.refContext === 'Süt'),
          'Süt',
        ),
      ),
    ).toMatch(/ — Süt$/);
  });
});

describe('screen diff', () => {
  const list = (els: UiElement[]) => screenElements(withStableRefs([root, ...els], ios), ios);
  it('lists added, removed and changed elements by ref', () => {
    const prev = list([
      button('A', 100, '@e2'),
      button('B', 160, '@e3', 'total'),
      button('C', 220, '@e4'),
    ]);
    const next = list([
      button('A', 100, '@e2'),
      button('B2', 160, '@e3', 'total'),
      button('D', 280, '@e4'),
    ]);
    const d = diffScreens(prev, next);
    expect(d.added.map((e) => e.label)).toEqual(['D']);
    expect(d.removed.map((e) => e.label)).toEqual(['C']);
    expect(d.changed.map((c) => [c.was.label, c.now.label])).toEqual([['B', 'B2']]);
    expect(diffText(d, next.length)).toBe(
      [
        // each action's answer has this line: how an element is written is said by the whole screen it differs from
        'screen changed: +1 -1 ~1 (3 elements)',
        `+ ${elementLine(must(d.added[0], 'an added'))}`,
        `- ${must(d.removed[0], 'a removed').ref} "C"`,
        `~ ${elementLine(must(d.changed[0], 'a changed').now)} (was "B")`,
      ].join('\n'),
    );
    expect(diffText(diffScreens(next, next), 3)).toBe('screen unchanged (3 elements)');
  });

  it('gives up on a diff as long as the screen (another screen)', () => {
    const prev = list([button('A', 100, '@e2'), button('B', 160, '@e3')]);
    const next = list([
      button('X', 100, '@e2'),
      button('Y', 160, '@e3'),
      button('Z', 220, '@e4'),
      button('W', 280, '@e5'),
    ]);
    expect(diffText(diffScreens(prev, next), next.length)).toBeUndefined();
  });
});

describe('wire tree to screen', () => {
  it('lists no view that holds what is listed for its focus alone, as a Flutter app with the keyboard up', () => {
    // Saber's note in its text mode: the app's view has the focus, and its page has it too
    const focused = 1 | 4 | 8 | 16;
    const tree = wireTree([
      { c: 'android.widget.FrameLayout', b: [0, 0, 1080, 2400], f: focused },
      {
        p: 1,
        c: 'android.view.View',
        d: 'Type something here…',
        b: [0, 367, 1080, 1134],
        f: focused,
      },
      { p: 1, c: 'android.widget.Button', d: 'Pages', b: [828, 147, 954, 273], f: 1 | 2 | 4 | 16 },
    ]);
    const lines = (t: typeof tree) =>
      buildScreen(t, { port: plainScreen }).list.map(
        (e) => `${e.role} ${e.label} ${e.flags.join(',')}`,
      );
    expect(lines(tree)).toEqual(['text Type something here… focused', 'button Pages clickable']);
    // one that holds nothing listed is where the focus is
    const alone = wireTree([{ c: 'android.view.View', b: [0, 367, 1080, 1134], f: focused }]);
    expect(lines(alone)).toEqual(['view  focused']);
  });

  it('names an empty field by its placeholder and keeps flags', () => {
    const tree = wireTree([
      {
        c: 'android.widget.EditText',
        h: 'Telefon',
        id: 'dev.app:id/phone',
        b: [0, 100, 1000, 200],
        f: 1 | 4 | 8 | 16 | 128,
      },
    ]);
    const s = buildScreen(tree, { port: plainScreen });
    expect(s.list).toHaveLength(1);
    expect(s.list[0]).toMatchObject({
      role: 'textField',
      label: 'Telefon',
      id: 'phone',
      flags: ['focused'],
    });
    expect(s.window).toEqual({ w: 1080, h: 2400 });
  });

  it('says what a field with a name of its own holds beside the name, and in a change, but no password', () => {
    const field = (t: string, f = 0) =>
      wireTree([
        {
          c: 'android.widget.EditText',
          d: 'Username',
          t,
          b: [0, 100, 1000, 200],
          f: 1 | 4 | 16 | f,
        },
      ]);
    const list = (t: string, f = 0) => buildScreen(field(t, f), { port: plainScreen }).list;
    const [empty] = list('');
    const [typed] = list('ada.example');
    expect(elementLine(must(typed, 'the field'))).toBe(
      `${must(typed, 'the field').ref} textField "Username" ="ada.example" 500,150`,
    );
    expect(typed?.ref).toBe(empty?.ref);
    // typing changes the screen an answer shows, where the name alone stayed the same
    expect(
      diffScreens([must(empty, 'the field')], [must(typed, 'the field')]).changed,
    ).toHaveLength(1);
    expect(selectIn([must(typed, 'the field')], { text: 'Username' })).toHaveLength(1);
    expect(list('hunter2', 512)[0]?.value).toBeUndefined();
    // what was typed is said where the name holds it, as "Nat" in "Native field"; the name itself is nothing typed
    expect(list('User')[0]?.value).toBe('User');
    expect(list('Username')[0]?.value).toBeUndefined();
    // an empty field's value is its placeholder on iOS: it holds nothing
    const hint = 'name@example.com';
    const empty2 = wireTree([
      {
        c: 'TextField',
        d: 'E-mail',
        t: hint,
        h: hint,
        b: [0, 100, 1000, 200],
        f: 1 | 4 | 16 | 128,
      },
    ]);
    expect(buildScreen(empty2, { port: plainScreen }).list[0]?.value).toBeUndefined();
  });

  it('keeps the name of a field named by its placeholder alone once it is filled, apart from what it holds', () => {
    // NetNewsWire's Add Feed, iOS 27.2: the URL field has no label, only its placeholder
    const list = (t: string | undefined, f = 0) =>
      buildScreen(
        wireTree([
          {
            c: 'TextField',
            h: 'URL',
            ...(t !== undefined && { t }),
            b: [16, 170, 386, 216],
            f: 1 | 4 | 16 | 128 | f,
          },
        ]),
        { port: plainScreen },
      ).list;
    const [empty] = list(undefined);
    const [typed] = list('https://xkcd.com/atom.xml');
    expect(elementLine(must(empty, 'the field'))).toBe(
      `${must(empty, 'the field').ref} textField "URL" 201,193`,
    );
    expect(elementLine(must(typed, 'the field'))).toBe(
      `${must(typed, 'the field').ref} textField "URL" ="https://xkcd.com/atom.xml" 201,193`,
    );
    expect(selectIn([must(typed, 'the field')], { text: 'URL' })).toHaveLength(1);
    // a password says its name, never what it holds
    expect(list('hunter2', 512)[0]).toMatchObject({ label: 'URL' });
    expect(list('hunter2', 512)[0]?.value).toBeUndefined();
    // a field with neither name nor placeholder is still named by what it holds
    const bare = buildScreen(
      wireTree([{ c: 'TextField', t: 'kahve', b: [16, 170, 386, 216], f: 1 | 4 | 16 | 128 }]),
      { port: plainScreen },
    ).list[0];
    expect(bare).toMatchObject({ label: 'kahve' });
    expect(bare?.value).toBeUndefined();
  });

  it("carries Android's heading flag on an element, and none where it says nothing", () => {
    const els = elementsOf(wireTree([{ t: 'Names', f: 1 | 16 | 16384 }, { t: 'Body' }]));
    expect(els[1]).toMatchObject({ text: 'Names', heading: true });
    expect(els[2]).not.toHaveProperty('heading');
  });

  it('names a field by the label it draws inside it, filled or not, apart from what it holds', () => {
    // a Compose text field: its label is a text inside it, and the field says only what was typed; a button that clears
    // it and a counter inside it are no part of its name
    const list = (t: string | undefined) =>
      buildScreen(
        wireTree([
          {
            c: 'android.widget.EditText',
            ...(t !== undefined && { t }),
            b: [40, 600, 1040, 760],
            f: 1 | 2 | 4 | 16 | 128,
          },
          {
            p: 1,
            c: 'android.widget.TextView',
            t: 'Delivery note',
            b: [80, 620, 360, 660],
            f: 1 | 16,
          },
          { p: 1, c: 'android.widget.Button', d: 'Clear', b: [900, 640, 1000, 740], f: 1 | 2 | 16 },
          { p: 1, c: 'android.widget.TextView', t: '0/80', b: [880, 700, 1000, 740], f: 1 | 16 },
        ]),
        { port: plainScreen },
      ).list;
    const field = (t: string | undefined) => must(list(t)[0], 'the field');
    expect(elementLine(field(undefined))).toMatch(
      /^@\w+ textField "Delivery note" 540,680 clickable/,
    );
    const typed = list('Ring the bell twice');
    expect(elementLine(must(typed[0], 'the field'))).toMatch(
      /^@\w+ textField "Delivery note" ="Ring the bell twice" 540,680 clickable/,
    );
    // a selector by the label reaches the field, and a check of its text reads what it holds
    expect(oneOf(selectIn(typed, { text: 'Delivery note' }))?.ref).toBe(
      must(typed[0], 'the field').ref,
    );
    expect(typed.map((e) => e.label)).toEqual(['Delivery note', 'Delivery note', 'Clear', '0/80']);
    // a read says the label once, in the field's line
    expect(renderFolded(typed)).not.toMatch(/text "Delivery note"/);
  });

  it("lists no nameless control that takes a named one's very box beside it in the tree", () => {
    // a toolbar whose touchable is drawn apart from the button a screen reader names, as React Native draws one
    const tree = wireTree([
      { c: 'android.view.ViewGroup', b: [0, 1800, 1080, 1920], f: 1 | 16 },
      { p: 1, c: 'android.view.ViewGroup', b: [0, 1800, 160, 1920], f: 1 | 16 },
      { p: 1, c: 'android.widget.Button', d: 'Share', b: [0, 1800, 160, 1920], f: 1 | 2 | 16 },
      { p: 2, c: 'android.view.ViewGroup', b: [0, 1800, 160, 1920], f: 1 | 2 | 16 },
      { p: 1, c: 'android.view.ViewGroup', b: [160, 1800, 320, 1920], f: 1 | 2 | 16 },
    ]);
    expect(
      buildScreen(tree, { port: plainScreen }).list.map((e) => `${e.role} ${e.label}`),
    ).toEqual(['button Share', 'tappable ']);
  });

  it("reads no words in an icon font's characters, and names a control by the rest", () => {
    // icon glyphs in Unicode's private use areas, as an icon font draws them; U+F8FF, Apple's logo, is a word
    const tree = wireTree([
      { c: 'android.widget.TextView', t: '\ue001', b: [40, 300, 120, 360], f: 1 | 16 },
      { c: 'android.widget.TextView', t: '\u{F0001}', b: [40, 400, 120, 460], f: 1 | 16 },
      {
        c: 'android.widget.Button',
        d: '\u{F0002} Add photo',
        b: [0, 900, 160, 1020],
        f: 1 | 2 | 16,
      },
      { c: 'android.widget.TextView', t: 'Lists', b: [200, 300, 520, 360], f: 1 | 16 },
      { c: 'android.widget.TextView', t: '\uf8ff', b: [600, 300, 680, 360], f: 1 | 16 },
    ]);
    expect(
      buildScreen(tree, { port: plainScreen }).list.map((e) => `${e.role} ${e.label}`),
    ).toEqual(['button Add photo', 'text Lists', 'text \uf8ff']);
  });

  it("carries Android's drawing order on an element, and none where it says nothing", () => {
    const els = elementsOf(wireTree([{ t: 'Under', z: 1 }, { t: 'Over', z: 2 }, { t: 'Compose' }]));
    expect(els.map((e) => e.z)).toEqual([undefined, 1, 2, undefined]);
    expect(els[3]).not.toHaveProperty('z');
  });

  it('lists what takes typing as a field, whatever its type is called', () => {
    const tree = wireTree([
      { c: 'TextView', d: 'Delivery instructions', b: [0, 100, 1000, 200], f: 1 | 4 | 16 | 128 },
    ]);
    expect(buildScreen(tree, { port: plainScreen }).list[0]?.role).toBe('textField');
  });

  it('says a web element has the focus only where it is a field, as XCUI says every one of a page has it', () => {
    const tree = wireTree([
      { c: 'WebView', b: [0, 100, 1080, 2000] },
      { p: 1, c: 'Link', d: 'Bosphorus', b: [0, 200, 300, 260], f: 1 | 2 | 8 | 16 },
      { p: 1, c: 'TextField', h: 'Search', b: [0, 300, 1000, 380], f: 1 | 8 | 16 | 128 },
    ]);
    const flags = buildScreen(tree, { port: plainScreen }).list.map((e) => [e.label, e.flags]);
    expect(flags).toEqual([
      ['Bosphorus', ['clickable', 'web']],
      ['Search', ['focused', 'web']],
    ]);
  });

  it('lists a named control once, not the nameless icon inside it at the same point', () => {
    const tree = wireTree([
      {
        c: 'android.widget.FrameLayout',
        d: 'More options',
        b: [960, 840, 1074, 950],
        f: 1 | 2 | 16,
      },
      { p: 1, c: 'android.widget.ImageButton', b: [980, 860, 1054, 930], f: 1 | 16 },
      // a field inside a named row stays, nameless as it is
      { c: 'android.widget.LinearLayout', d: 'Name', b: [0, 300, 1080, 400], f: 1 | 2 | 16 },
      { p: 3, c: 'android.widget.EditText', b: [0, 300, 1080, 400], f: 1 | 4 | 16 | 128 },
    ]);
    const list = buildScreen(tree, { port: plainScreen }).list.map((e) => `${e.role} "${e.label}"`);
    expect(list).toContain('tappable "More options"');
    expect(list.filter((l) => l.endsWith('""')).map((l) => l.split(' ')[0])).toEqual(['textField']);
  });

  it('gives a ref to a nameless control inside a named one, which the list leaves out', () => {
    const tree = wireTree([
      { c: 'android.view.View', b: [60, 640, 880, 790], f: 1 | 2 | 16 },
      { p: 1, c: 'android.widget.TextView', t: 'Headlines', b: [260, 690, 700, 740] },
      { p: 1, c: 'android.view.View', b: [740, 650, 860, 780], f: 1 | 2 | 16 },
      { p: 3, c: 'android.view.View', d: 'Headlines', b: [760, 680, 830, 750] },
      { p: 3, c: 'android.widget.CheckBox', b: [750, 665, 850, 765], f: 1 | 16 },
    ]);
    const s = buildScreen(tree, { port: plainScreen });
    const box = s.elements.find((e) => e.type === 'android.widget.CheckBox');
    expect(box?.ref).toMatch(/^@[a-z0-9]{4}/);
    expect(s.list.map((e) => e.ref)).not.toContain(box?.ref);
  });

  it('says each name a row holds once, where it joins them', () => {
    const tree = wireTree([
      { c: 'android.view.View', b: [60, 640, 880, 790], f: 1 | 2 | 16 },
      { p: 1, c: 'android.widget.TextView', t: 'Headlines', b: [260, 690, 700, 740] },
      { p: 1, c: 'android.view.View', d: 'Headlines', b: [760, 680, 830, 750] },
      { c: 'android.widget.LinearLayout', b: [0, 250, 1080, 380], f: 1 | 2 | 16 },
      { p: 4, c: 'android.widget.ImageView', d: 'Search Wikipedia', b: [40, 280, 110, 350] },
      { p: 4, c: 'android.widget.TextView', t: 'Search Wikipedia', b: [130, 280, 800, 350] },
      { p: 4, c: 'android.widget.ImageView', d: 'Voice input search', b: [940, 280, 1010, 350] },
      // what the app itself names twice stays as it says it, and so do words apart
      { c: 'android.widget.Button', d: 'More More', b: [0, 1000, 1080, 1100], f: 1 | 2 | 16 },
      { c: 'android.widget.LinearLayout', b: [0, 1200, 1080, 1300], f: 1 | 2 | 16 },
      ...['Wins', '1', 'Losses', '1'].map((t, n) => ({
        p: 9,
        t,
        b: [n * 200, 1220, n * 200 + 150, 1280] as [number, number, number, number],
      })),
      // a value is no name: equal ones side by side, as a score, are each a value of their own
      ...['3', 'A', '€5'].flatMap((t, r) => {
        const at = 14 + r * 3;
        const y = 1400 + r * 200;
        return [
          { c: 'android.widget.LinearLayout', b: [0, y, 1080, y + 100], f: 1 | 2 | 16 },
          { p: at, t, b: [0, y + 20, 150, y + 80] },
          { p: at, t, b: [200, y + 20, 350, y + 80] },
        ] as Partial<WireNode>[];
      }),
    ]);
    const labels = buildScreen(tree, { port: plainScreen }).list.map((e) => e.label);
    expect(labels).toContain('Search Wikipedia Voice input search');
    expect(labels).toContain('More More');
    expect(labels).toContain('Wins 1 Losses 1');
    expect(labels).toContain('3 3');
    expect(labels).toContain('A A');
    expect(labels).toContain('€5 €5');
    expect(labels.filter((l) => l.includes('Headlines Headlines'))).toEqual([]);
  });

  it('matches a selector past the cut of a long label, and the cut label a flow kept', () => {
    const words =
      'The area around Petra has been inhabited from as early as 7000 BC, and the Nabataeans might have settled in what would become the capital city of their kingdom';
    const tree = wireTree([{ c: 'android.view.View', d: words, b: [0, 300, 1080, 600] }]);
    const { list } = buildScreen(tree, { port: plainScreen });
    const label = must(list[0], 'the paragraph').label;
    expect(label).toMatch(/…$/);
    expect(label.length).toBeLessThan(words.length);
    for (const text of ['Nabataeans', 'capital city', '7000 BC', label, words])
      expect(selectIn(list, { text }).map((e) => e.label)).toEqual([label]);
  });

  it('names a row by its own words before a panel named by every row inside it', () => {
    const rows = [
      'Bosphorus Airways v. Ireland, a case of the European Court',
      'Bosporus Narrow strait in northwestern Turkey',
    ];
    // a clickable panel with no words of its own, named by what it holds, the rows clickable in it
    const tree = wireTree([
      { c: 'android.view.ViewGroup', b: [0, 200, 1080, 1600], f: 1 | 2 | 16 },
      { p: 1, t: 'Navigate up', b: [0, 200, 100, 300] },
      { p: 1, t: 'Bosphorus Clear query Wikipedia languages EN', b: [100, 200, 1080, 300] },
      { p: 1, t: must(rows[0], 'a row'), b: [0, 400, 1080, 600], f: 1 | 2 | 16 },
      { p: 1, t: must(rows[1], 'a row'), b: [0, 600, 1080, 800], f: 1 | 2 | 16 },
    ]);
    const { list } = buildScreen(tree, { port: plainScreen });
    expect(selectIn(list, { text: 'Bosporus Narrow strait' }).map((e) => e.label)).toEqual([
      rows[1],
    ]);
  });

  it('matches words however many spaces stand between them', () => {
    const tree = wireTree([{ t: 'from as early as 7000  BCE', b: [0, 300, 1080, 400] }]);
    const { list } = buildScreen(tree, { port: plainScreen });
    expect(selectIn(list, { text: '7000 BC' })).toHaveLength(1);
  });

  it('takes no dialog for the screen', () => {
    const tree = wireTree([]);
    must(tree.nodes[0], 'the root').b = [54, 900, 1026, 1500];
    expect(buildScreen(tree, { port: plainScreen }).window).toBeUndefined();
  });

  it('leaves out an element mostly off the screen (a pager page)', () => {
    const tree = wireTree([
      { t: 'görünen', b: [0, 100, 500, 200] },
      { t: 'diğer sayfa', b: [2000, 100, 2500, 200] },
    ]);
    expect(buildScreen(tree, { port: plainScreen }).list.map((e) => e.label)).toEqual(['görünen']);
  });

  it('leaves out what a row wholly off the screen holds, where the tree places it on the screen', () => {
    // iOS 27.2: a table's rows below the screen, their texts at the top of it, called visible
    const cell = (y: number, ref: string): UiElement => ({
      type: 'Cell',
      ref,
      parent: 1,
      clickable: true,
      rect: { x: 0, y, width: 300, height: 52 },
    });
    const text = (label: string, parent: number, y: number, ref: string): UiElement => ({
      type: 'StaticText',
      label,
      ref,
      parent,
      rect: { x: 0, y, width: 120, height: 23 },
    });
    const els: UiElement[] = [
      root,
      { type: 'Table', ref: '@t', parent: 0, rect: { x: 0, y: 55, width: 300, height: 819 } },
      cell(787, '@c1'),
      cell(1008, '@c2'),
      text('Harbours', 2, 806, '@x1'),
      text('Lighthouses', 3, 62, '@x2'),
    ];
    const listed = screenElements(els, ios).map((e) => e.label);
    expect(listed).toContain('Harbours');
    expect(listed.filter((l) => l.includes('Lighthouses'))).toEqual([]);
  });

  it('lists what runs out of a page element that was scrolled off the screen, and nothing of a page off it', () => {
    // a body one screen tall, as `height: 100%` makes it: the article it holds goes on below its box
    const page = (top: number) =>
      wireTree([
        { c: 'android.webkit.WebView', b: [0, top, 1080, top + 2000] },
        { p: 1, c: 'android.view.View', b: [0, -7900, 1080, -5900], f: 16 },
        { p: 2, t: 'Climate', b: [40, 900, 600, 960] },
      ]);
    const names = (top: number) =>
      buildScreen(page(top), { port: plainScreen }).list.map((e) => e.label);
    expect(names(100)).toContain('Climate');
    expect(names(2500)).not.toContain('Climate');
  });

  it('says placeholders drawn while their words load as how many, and counts no lone symbol or icon font among them', () => {
    // a SwiftUI list loading on iOS 27.2: each word a run of one private-use glyph, U+100BB7
    const run = (n: number) => '\u{100BB7}'.repeat(n);
    const rows = [0, 1, 2].flatMap((r): Partial<WireNode>[] => [
      { c: 'android.widget.LinearLayout', b: [0, 300 + r * 200, 1080, 480 + r * 200], f: 19 },
      { p: 2 + r * 2, t: `${run(7)} ${run(12)}`, b: [40, 320 + r * 200, 900, 380 + r * 200] },
    ]);
    const tree = wireTree([
      { t: 'Latest', b: [0, 100, 1080, 200] },
      ...rows,
      // one glyph alone is no placeholder, as an SF Symbol a button's label carries
      { c: 'android.widget.Button', d: '\u{100184}', b: [900, 100, 1080, 200], f: 19 },
      // nor is a run of an icon font's glyph a placeholder, as a rating's five stars
      { c: 'android.widget.Button', d: '\uF005'.repeat(5), b: [0, 1000, 400, 1100], f: 19 },
    ]);
    const { list } = buildScreen(tree, { port: plainScreen });
    const text = renderFolded(list);
    expect(text).toContain('3 placeholders (loading)');
    expect(text).not.toContain(run(2));
    expect(text).toContain('Latest');
    // both are no words either, as every private-use character is: their buttons are nameless
    expect(list.some((e) => /[\u{E000}-\u{F8FE}\u{100000}-\u{10FFFD}]/u.test(e.label))).toBe(false);
    expect(list.filter((e) => e.loading)).toHaveLength(3);
  });
});

describe('names', () => {
  const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  it("names a bar by a field's name, not by what was typed in it, and a picture by its file's own name", () => {
    // the bar was named "Go back Harbour Clear", and the picture by its folder and its query
    const els: UiElement[] = [
      root,
      {
        type: 'android.widget.LinearLayout',
        ref: '@e2',
        parent: 0,
        clickable: true,
        identifier: 'dev.app:id/find_bar',
        rect: at(0, 100, 402, 60),
      },
      {
        type: 'android.widget.ImageButton',
        ref: '@e3',
        parent: 1,
        clickable: true,
        label: 'Go back',
        rect: at(0, 100, 60, 60),
      },
      {
        type: 'android.widget.EditText',
        ref: '@e4',
        parent: 1,
        editable: true,
        text: 'Harbour',
        placeholder: 'Find a stop',
        rect: at(60, 100, 280, 60),
      },
      {
        type: 'android.widget.ImageButton',
        ref: '@e5',
        parent: 1,
        clickable: true,
        label: 'Clear',
        rect: at(340, 100, 60, 60),
      },
      {
        type: 'android.widget.Image',
        ref: '@e6',
        parent: 0,
        label: 'https://img.example.org/w/120px-Harbour_map.svg.png?source=example.org',
        rect: at(0, 300, 402, 200),
      },
    ];
    const byRef = new Map(screenElements(els, ios).map((e) => [e.ref, e]));
    expect(byRef.get('@e2')?.label).toBe('Go back Find a stop Clear');
    expect(byRef.get('@e3')?.label).toBe('Go back');
    expect(byRef.get('@e6')?.label).toBe('120px-Harbour_map.svg.png');
  });
});

describe('fold', () => {
  it('matches text without a locale: case, accents, dotted and dotless i', () => {
    expect(fold('INFO')).toBe('info');
    expect(fold('İstanbul')).toBe('istanbul');
    expect(fold('ıslak')).toBe('islak');
    expect(fold('Gönder')).toBe('gonder');
  });
});

describe('what an alert wants of a person', () => {
  const alert = (...texts: string[]) => ({ texts, buttons: [] });

  it('names Face ID, a passcode and the rest, in either language it knows', () => {
    expect(personNeeded(alert('Do you want to use Face ID?'))).toBe('Face ID');
    expect(personNeeded(alert('Enter your passcode'))).toBe('a passcode');
    expect(personNeeded(alert('Parolanızı girin'))).toBe('a passcode');
    expect(personNeeded(alert('Sign in with your Apple Account'))).toBe('an Apple Account');
    expect(personNeeded({ texts: [], buttons: [{ label: 'Allow Paste', x: 0, y: 0 }] })).toBe(
      'Allow Paste',
    );
    expect(personNeeded(alert('Confirm your purchase'))).toBe('a purchase');
  });

  it('says nothing of an alert an agent can answer, or of none', () => {
    expect(personNeeded(alert('Allow "Maps" to use your location?'))).toBeUndefined();
    expect(personNeeded(undefined)).toBeUndefined();
  });

  it("names a sign-in by the system's own ids, whatever the words, and before them", () => {
    expect(personNeeded(undefined, ['com.google.android.gms:id/minute_maid'])).toBe(
      'a Google Account',
    );
    expect(personNeeded(undefined, ['AUTH_SIGN_IN_CHOICE_VIEW', 'AUTH_MANUAL_SIGN_IN_CELL'])).toBe(
      'an Apple Account',
    );
    // the ids as an emulator's Android 16 prompt had them, its words those of an app in Turkish
    const bio = ['com.android.systemui:id/biometric_icon'];
    expect(personNeeded(alert('Parolanızı onaylayın'), bio)).toBe('a fingerprint or a face');
    expect(personNeeded(undefined, ['com.google.android.gms:id/container'])).toBeUndefined();
  });
});

describe('rows not laid out yet', () => {
  /** A shop's card: its texts, as a list holds rows it has not placed yet, all at one spot near the top. */
  const card = (shop: number, at: (n: number) => UiElement['rect']): UiElement[] => [
    { type: 'Cell', ref: `@c${shop}`, parent: 0, rect: at(0) },
    ...['Kahve Seti', '540,00 TL', '2li'].map((label, n): UiElement => ({
      type: 'StaticText',
      label: `${label} ${shop}`,
      ref: `@t${shop}-${n}`,
      parent: 1 + shop * 4,
      rect: at(n + 1),
    })),
  ];
  const piled = (n: number) => ({ x: 9 + n, y: 200, width: 80, height: 15 });
  const placed = (shop: number) => (n: number) => ({
    x: 16,
    y: 300 + shop * 100 + n * 20,
    width: 300,
    height: 18,
  });

  it('are left out, where many unrelated elements share one point, and rows in their places stay', () => {
    const els = [root, ...card(0, placed(0)), ...[1, 2, 3, 4].flatMap((s) => card(s, piled))];
    const labels = screenElements(els, ios).map((e) => e.label);
    expect(labels).toContain('Kahve Seti 0');
    expect(labels.filter((l) => /[1-4]$/.test(l))).toEqual([]);
  });

  it('are not a row and what it holds, at one point', () => {
    const els = [root, ...card(0, piled)];
    expect(screenElements(els, ios).map((e) => e.label)).toContain('Kahve Seti 0');
  });
});

describe('what a navigation bar at the top covers', () => {
  const full = { x: 0, y: 0, width: 402, height: 874 };
  const under = (label: string, parent: number, y = 70): UiElement => ({
    ...button(label, y, `@${label.replace(/\W/g, '')}`),
    parent,
  });
  // the window; the navigation screen, with its bar, the bar's Back and its list; a sheet over it, another's
  const els: UiElement[] = [
    root,
    { type: 'Other', ref: '@nav', parent: 0, rect: full },
    {
      type: 'NavigationBar',
      ref: '@bar',
      parent: 1,
      rect: { x: 0, y: 62, width: 402, height: 54 },
    },
    { ...under('Back', 2), rect: { x: 16, y: 66, width: 44, height: 44 } },
    under('Row under the bar', 1),
    under('Row below the bar', 1, 130),
    { type: 'Other', ref: '@sheet', parent: 0, rect: { ...full, y: 59, height: 815 } },
    under('Close the sheet', 6),
  ];
  const withBar = { ...ios, port: { ...plainScreen, topBars: () => [2] } };

  it("leaves out what of the bar's own screen lies under it, and keeps the bar's own and a sheet's there", () => {
    expect(screenElements(els, withBar).map((e) => e.label)).toEqual([
      'Back',
      'Row below the bar',
      'Close the sheet',
    ]);
    expect(screenElements(els, ios).map((e) => e.label)).toContain('Row under the bar');
  });
});
