import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  elementsOf,
  screenElements,
  windowRect,
  withStableRefs,
  type UiElement,
} from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { iosScreen, keyboardCloser } from '../src/platform-screen.js';

const root: UiElement = {
  type: 'Window',
  ref: '@e1',
  rect: { x: 0, y: 0, width: 402, height: 874 },
};

describe('the audit', () => {
  it('is asked of contrast only what the runner has, as a type it has not refuses all of it', () => {
    const runner = readFileSync(join(import.meta.dirname, '../../../ios/Runner/DeviceAudit.swift'));
    expect(iosScreen.contrastAudits.length).toBeGreaterThan(0);
    for (const type of iosScreen.contrastAudits) expect(String(runner)).toContain(`("${type}", .`);
  });
});

describe('system alerts', () => {
  /** An app screen with its own "Tamam" button and a system Alert (the home screen app's) over it. */
  const promptOver = (buttons: string[], alertPkg = 'com.apple.springboard'): UiElement[] => [
    { ...root, pkg: 'com.example.app' },
    {
      type: 'Button',
      label: 'Tamam',
      ref: '@e2',
      parent: 0,
      pkg: 'com.example.app',
      rect: { x: 0, y: 0, width: 50, height: 50 },
    },
    {
      type: 'Alert',
      label: 'Konum',
      ref: '@e3',
      pkg: alertPkg,
      rect: { x: 50, y: 300, width: 300, height: 200 },
    },
    ...buttons.map((label, i): UiElement => ({
      type: 'Button',
      label,
      ref: `@b${i}`,
      parent: 2,
      pkg: alertPkg,
      rect: { x: 50, y: 400 + i * 50, width: 300, height: 44 },
    })),
  ];

  it('answers an iOS system alert by the words the caller gives (Turkish here)', () => {
    // words are matched on the folded label (fold: no accents, dotless ı as i)
    const tr = {
      allow: /^(izin ver|uygulamayi kullanirken izin ver|bir kez izin ver)$/,
      deny: /^izin verme$/,
    };
    const els = promptOver(['Uygulamayı Kullanırken İzin Ver', 'İzin Verme']);
    expect(iosScreen.alertButton(els, 'allow', tr)).toEqual({
      label: 'Uygulamayı Kullanırken İzin Ver',
      x: 200,
      y: 422,
    });
    expect(iosScreen.alertButton(els, 'deny', tr)?.label).toBe('İzin Verme');
    expect(iosScreen.alertButton(els.slice(0, 2), 'allow')).toBeUndefined();
  });

  it('answers an iOS system alert in English by default and by place in any language', () => {
    expect(iosScreen.alertButton(promptOver(['Don’t Allow', 'Allow']), 'allow')?.label).toBe(
      'Allow',
    );
    // two buttons (notifications, tracking): deny first, allow last
    const two = promptOver(['Nicht erlauben', 'Erlauben']);
    expect(iosScreen.alertButton(two, 'allow')?.label).toBe('Erlauben');
    expect(iosScreen.alertButton(two, 'deny')?.label).toBe('Nicht erlauben');
    // three (location): once, while using, don't; allow is the least of them, as in English
    const three = promptOver([
      'Einmal erlauben',
      'Beim Verwenden der App erlauben',
      'Nicht erlauben',
    ]);
    expect(iosScreen.alertButton(three, 'allow')?.label).toBe('Einmal erlauben');
    expect(iosScreen.alertButton(three, 'deny')?.label).toBe('Nicht erlauben');
    const english = promptOver(['Allow Once', 'Allow While Using App', 'Don’t Allow']);
    expect(iosScreen.alertButton(english, 'allow')?.label).toBe('Allow Once');
    expect(iosScreen.alertButton(english, 'deny')?.label).toBe('Don’t Allow');
    const turkish = promptOver([
      'Bir Kez İzin Ver',
      'Uygulamayı Kullanırken İzin Ver',
      'İzin Verme',
    ]);
    expect(iosScreen.alertButton(turkish, 'allow')?.label).toBe('Bir Kez İzin Ver');
    // three (photos): a picker, full access, don't; the picker grants nothing by itself, in any language
    for (const photos of [
      ['Limit Access…', 'Allow Full Access', 'Don’t Allow'],
      ['Zugriff beschränken …', 'Vollen Zugriff erlauben', 'Nicht erlauben'],
      ['Erişimi Sınırla...', 'Tam Erişime İzin Ver', 'İzin Verme'],
    ]) {
      const over = promptOver(photos);
      expect(iosScreen.alertButton(over, 'allow')?.label).toBe(photos[1]);
      expect(iosScreen.alertButton(over, 'deny')?.label).toBe(photos[2]);
    }
    // a location prompt's precise switch comes last, and twice: seen on an iPhone in Turkish
    const precise = promptOver([
      'Bir Kez İzin Ver',
      'Uygulamayı Kullanırken İzin Ver',
      'İzin Verme',
      'Tam Konum: Açık',
      'Tam Konum: Açık',
    ]);
    expect(iosScreen.alertButton(precise, 'deny')?.label).toBe('İzin Verme');
    expect(iosScreen.alertButton(precise, 'allow')?.label).toBe('Bir Kez İzin Ver');
  });

  it('has a button that holds itself once more, as those of the contacts prompt do, as one', () => {
    /** Each button of an alert with another in it, of the same words at the same place: iOS 27.2. */
    const twice = (labels: string[]) => {
      const over = promptOver(labels);
      const inner = over.flatMap((e, i) => (e.parent === 2 ? [{ ...e, parent: i }] : []));
      return [...over, ...inner];
    };
    const tree: Tree = { windows: [], nodes: [], hash: '', truncated: false, elapsedMs: 0 };
    const contacts = twice(['Don’t Allow', 'Continue']);
    const labels = iosScreen.systemAlert(tree, contacts)?.buttons.map((b) => b.label);
    expect(labels).toEqual(['Don’t Allow', 'Continue']);
    expect(iosScreen.alertButton(contacts, 'deny')?.label).toBe('Don’t Allow');
    // by its place in any language, where there are two
    const turkish = twice(['İzin Verme', 'Devam']);
    expect(iosScreen.alertButton(turkish, 'deny')?.label).toBe('İzin Verme');
    expect(iosScreen.alertButton(turkish, 'allow')?.label).toBe('Devam');
    // of more, one may be a location prompt's precise switch: none is taken by its place
    const three = twice(['Bir Kez İzin Ver', 'İzin Verme', 'Tam Konum: Açık']);
    expect(iosScreen.alertButton(three, 'deny')).toBeUndefined();
    // two of one label that stand apart are two still, and neither is guessed at
    const apart = promptOver(['Allow', 'Allow', 'Not now']);
    expect(iosScreen.alertButton(apart, 'allow')).toBeUndefined();
  });

  it("never answers an app's own alert on iOS", () => {
    expect(
      iosScreen.alertButton(promptOver(['Don’t Allow', 'Allow'], 'com.example.app'), 'allow'),
    ).toBeUndefined();
  });

  it('reads what is inside the alert, and nothing without one', () => {
    const tree = { windows: [], nodes: [] } as unknown as Tree;
    expect(iosScreen.systemAlert(tree, promptOver(['Allow']))).toEqual({
      texts: [],
      buttons: [{ label: 'Allow', x: 200, y: 422 }],
    });
    expect(iosScreen.systemAlert(tree, [root])).toBeUndefined();
  });

  // as Settings' sign-in had them on iOS 26.5 and 27.2: no alert, and words an agent may type into
  it('wants a person for the Apple Account sign-in by its ids, in a system app alone', () => {
    const tree = { windows: [], nodes: [] } as unknown as Tree;
    const signIn = (pkg: string): UiElement[] => [
      { ...root, pkg },
      { type: 'Other', identifier: 'AUTH_SIGN_IN_CHOICE_VIEW', pkg, parent: 0 },
      { type: 'StaticText', label: 'Sign in Manually', pkg, parent: 1 },
    ];
    expect(iosScreen.personPrompt(tree, signIn('com.apple.Preferences'))).toBe('an Apple Account');
    expect(iosScreen.personPrompt(tree, signIn('com.example.app'))).toBeUndefined();
  });
});

describe('what the screen shows', () => {
  const nodes = (c: string) => ({ nodes: [{ c }] }) as unknown as Tree;

  it('has a keyboard when its element is up', () => {
    expect(iosScreen.keyboardOpen(nodes('Keyboard'))).toBe(true);
    expect(iosScreen.keyboardOpen(nodes('Button'))).toBe(false);
  });

  it('finds the keyboard by its element', () => {
    const open = { nodes: [{ c: 'Keyboard', b: [0, 590, 402, 816] }] } as unknown as Tree;
    expect(iosScreen.keyboardArea(open)).toEqual({ x: 0, y: 590, width: 402, height: 226 });
    expect(iosScreen.keyboardArea(nodes('Button'))).toBeUndefined();
  });

  it("takes in the keyboard switch and dictation under the keys, to the screen's bottom", () => {
    // iOS 27.2: the keys' element ends at 816, the globe and the microphone stand below it in the keyboard's window
    const docked = {
      nodes: [
        { c: 'Application', b: [0, 0, 402, 874] },
        { c: 'Keyboard', b: [0, 590, 402, 816] },
        { c: 'Button', d: 'Next keyboard', b: [8, 806, 77, 874] },
      ],
    } as unknown as Tree;
    expect(iosScreen.keyboardArea(docked)).toEqual({ x: 0, y: 590, width: 402, height: 284 });
    // a keyboard that floats, narrower than the screen, is its element alone
    const floating = {
      nodes: [
        { c: 'Application', b: [0, 0, 1024, 1366] },
        { c: 'Keyboard', b: [300, 700, 620, 950] },
      ],
    } as unknown as Tree;
    expect(iosScreen.keyboardArea(floating)).toEqual({ x: 300, y: 700, width: 320, height: 250 });
  });

  it('leaves a status band as tall as it gets', () => {
    expect(iosScreen.statusBand(nodes('Button'))).toBe(64);
  });
});

describe('what a tester sees of a tree', () => {
  const ios = { port: iosScreen };
  const seen = (els: UiElement[]) =>
    screenElements(withStableRefs([root, ...els], ios), ios).map((e) => e.label || e.id);
  const bar = (height: number): UiElement => ({
    type: 'StatusBar',
    label: '12:00',
    ref: '@s',
    rect: { x: 0, y: 0, width: 402, height },
  });

  it('leaves out a root in the status bar band, and only there', () => {
    expect(seen([bar(50)])).toEqual([]);
    expect(seen([bar(51)])).toEqual(['12:00']);
  });

  it('lists an Other named only by its id', () => {
    const other: UiElement = {
      type: 'Other',
      identifier: 'card',
      ref: '@o',
      parent: 0,
      rect: { x: 10, y: 100, width: 200, height: 44 },
    };
    expect(seen([other])).toEqual(['card']);
  });

  it("lists no bar named by its kind alone, nor a page's rule, and lists one with words of its own", () => {
    const el = (
      type: string,
      label: string,
      y: number,
      more: Partial<UiElement> = {},
    ): UiElement => ({
      type,
      label,
      ref: `@${String(y)}`,
      parent: 0,
      rect: { x: 0, y, width: 402, height: 40 },
      ...more,
    });
    expect(
      seen([
        el('TabBar', 'Tab Bar', 800),
        el('Toolbar', 'Toolbar', 100, { identifier: 'Toolbar' }),
        // the same two of an app in Turkish
        el('TabBar', 'Sekme Çubuğu', 750),
        el('Toolbar', 'Araç Çubuğu', 150, { identifier: 'Toolbar' }),
        el('Other', 'separator', 300, { rect: { x: 16, y: 300, width: 370, height: 2 } }),
        el('Toolbar', 'Editing tools', 200),
        el('StaticText', 'separator', 400),
      ]),
    ).toEqual(['Editing tools', 'separator']);
  });

  it('lists no nameless row a gap high that holds nothing, and one that holds words', () => {
    const row = (y: number, height: number): UiElement => ({
      type: 'Cell',
      ref: `@c${String(y)}`,
      parent: 0,
      clickable: true,
      rect: { x: 0, y, width: 402, height },
    });
    const words: UiElement = {
      type: 'StaticText',
      label: 'Gentle rain',
      ref: '@t',
      parent: 3,
      rect: { x: 16, y: 304, width: 200, height: 20 },
    };
    const list = screenElements(
      withStableRefs([root, row(116, 20), row(136, 128), row(300, 24), words], ios),
      ios,
    );
    // the gap between two posts goes; a tall nameless row and a short one with words stay
    expect(list.map((e) => `${e.role} ${String(e.rect.y)}`)).toEqual([
      'cell 136',
      'cell 300',
      'text 304',
    ]);
  });

  it('takes the width of a bar for the screen when no root tells it', () => {
    const offset: UiElement = { ...root, rect: { x: 50, y: 0, width: 300, height: 874 } };
    const nav: UiElement = {
      type: 'NavigationBar',
      ref: '@n',
      parent: 0,
      rect: { x: 0, y: 40, width: 402, height: 44 },
    };
    expect(windowRect([offset, nav], iosScreen)).toEqual({
      x: 0,
      y: -1e9,
      width: 402,
      height: 2e9,
    });
    expect(windowRect([offset], iosScreen)).toBeUndefined();
  });

  it('has no navigation bar beside a window in landscape', () => {
    const wide: UiElement = { ...root, rect: { x: 60, y: 0, width: 800, height: 400 } };
    expect(windowRect([wide], iosScreen)).toBeUndefined();
  });
});

describe('what covers the app', () => {
  const bar = (y: number, x = 0): UiElement => ({
    type: 'NavigationBar',
    ref: `@n${y}`,
    parent: 0,
    rect: { x, y, width: 402, height: 54 },
  });

  it('is the navigation bar at the top, under the status bar, and no bar further down', () => {
    expect(iosScreen.topBars?.([root, bar(62)])).toEqual([1]);
    // landscape hides the status bar; a sheet's bar, or one beside a sidebar, says nothing of it
    expect(iosScreen.topBars?.([root, bar(0)])).toEqual([]);
    expect(iosScreen.topBars?.([root, bar(300)])).toEqual([]);
    expect(iosScreen.topBars?.([root, bar(62, 320)])).toEqual([]);
  });

  it('is the keyboard, in the windows past the first that hold it', () => {
    const t = JSON.parse(
      readFileSync(join(import.meta.dirname, 'fixtures/ios-screens/form-number-pad.json'), 'utf8'),
    ) as Tree;
    const els = t.nodes.map((n, i): UiElement => ({
      type: n.c,
      ...(n.d && { label: n.d }),
      ...(n.id && { identifier: n.id }),
      ref: `@n${i}`,
      rect: { x: n.b[0], y: n.b[1], width: n.b[2] - n.b[0], height: n.b[3] - n.b[1] },
      ...(n.p >= 0 && { parent: n.p }),
    }));
    // the app's own bar above the keys, in the window that holds them, as a Done over a number pad
    els.push({
      type: 'Button',
      label: 'Done',
      ref: '@done',
      parent: 9,
      clickable: true,
      rect: { x: 330, y: 528, width: 60, height: 40 },
    });
    const listed = screenElements(els, { port: iosScreen }).map((e) => e.label || e.id || '');
    expect(listed).toContain('Send');
    expect(listed).toContain('Done');
    expect(listed.filter((l) => /^\d$|Delete|Dictate|inputView|LayoutStar/.test(l))).toEqual([]);
  });
});

describe('a list cut to the box that holds it', () => {
  type Box = [x: number, y: number, right: number, bottom: number];
  const rectOf = ([x, y, right, bottom]: Box) => ({ x, y, width: right - x, height: bottom - y });
  const cut = (holder: Box, list: Box, screen: Box = [0, 0, 402, 874]) => {
    const els: UiElement[] = [
      { ...root, rect: rectOf(screen) },
      { type: 'Other', ref: '@h', parent: 0, rect: rectOf(holder) },
      { type: 'CollectionView', ref: '@l', parent: 1, scrollable: true, rect: rectOf(list) },
    ];
    return iosScreen.cutLists?.(els).get(2);
  };

  it("is a menu's, longer than its panel, upright and in landscape", () => {
    // read on iOS 27.2: a touch on the row past the panel's end closed the menu
    expect(cut([132, 157, 382, 677], [132, 157, 382, 1031])).toEqual(rectOf([132, 157, 382, 677]));
    expect(cut([299, 23, 549, 350], [299, 23, 549, 425], [0, 0, 874, 402])).toEqual(
      rectOf([299, 23, 549, 350]),
    );
  });

  it('is none that fills its holder, begins above it, or runs on to the end of the screen under its safe area', () => {
    expect(cut([0, 62, 402, 874], [0, 62, 402, 874])).toBeUndefined();
    expect(cut([0, 62, 402, 840], [0, 62, 402, 874])).toBeUndefined();
    expect(cut([0, 116, 402, 791], [0, 0, 402, 900])).toBeUndefined();
    expect(cut([0, 116, 402, 300], [0, 116, 1206, 400])).toBeUndefined();
    expect(cut([0, 116, 402, 116], [0, 116, 402, 400])).toBeUndefined();
  });
});

describe('what comes and goes over the app', () => {
  /** The fixture under one window of the home screen app, which holds a view of class `c` and of id `id`. */
  const over = (
    c: string,
    id?: string,
    b: Tree['windows'][number]['b'] = [0, 0, 402, 874],
  ): Tree => ({
    windows: [
      {
        type: 1,
        pkg: 'dev.appdyno.fixture',
        layer: 0,
        b: [0, 0, 402, 874],
        active: true,
        focused: true,
      },
      { type: 3, pkg: 'com.apple.springboard', layer: 1, b, active: false, focused: false },
    ],
    nodes: [
      { p: -1, w: 0, c: 'Application', b: [0, 0, 402, 874], f: 1 },
      { p: -1, w: 1, c, ...(id && { id }), b, f: 1 },
    ],
    truncated: false,
    elapsedMs: 1,
    hash: 'h',
  });

  it("is the home screen app's alert over the app, as a notification prompt came, and never the app", () => {
    const t = JSON.parse(
      readFileSync(join(import.meta.dirname, 'fixtures/ios-notification-prompt.json'), 'utf8'),
    ) as Tree;
    expect(t.windows.map((_, i) => iosScreen.systemOverlay?.(t, i))).toEqual([false, true]);
    expect(iosScreen.systemOverlay?.(over('Sheet'), 1)).toBe(true);
  });

  it('is Control Center and the power-off slider, by the ids the runner finds them by', () => {
    expect(iosScreen.systemOverlay?.(over('Other', 'cc-root-folder-view'), 1)).toBe(true);
    expect(iosScreen.systemOverlay?.(over('Other', 'actionSlider'), 1)).toBe(true);
  });

  it('is no status bar of the home screen app over the app, nor an alert of the app', () => {
    expect(iosScreen.systemOverlay?.(over('StatusBar', undefined, [0, 0, 402, 54]), 1)).toBe(false);
    const own = over('Alert');
    own.windows[1] = { ...own.windows[1], pkg: 'dev.appdyno.fixture' } as Tree['windows'][number];
    expect(own.windows.map((_, i) => iosScreen.systemOverlay?.(own, i))).toEqual([false, false]);
  });
});

describe('closing the keyboard', () => {
  /**
   * A web form's field in focus with the keyboard up, and the bar over it, as a simulator in Turkish read it: Önceki,
   * Sonraki side by side, Bitti apart at the end. `x`: each button's left edge.
   */
  const form = (bar: { d: string; x: number }[], web = true): Tree => ({
    hash: 'k',
    truncated: false,
    elapsedMs: 1,
    windows: [
      {
        type: 1,
        pkg: 'com.apple.mobilesafari',
        layer: 0,
        b: [0, 0, 402, 874],
        active: true,
        focused: true,
      },
    ],
    nodes: [
      { p: -1, w: 0, c: 'Application', b: [0, 0, 402, 874], f: 17 },
      { p: 0, w: 0, c: web ? 'WebView' : 'ScrollView', b: [0, 0, 402, 874], f: 17 | 256 },
      { p: 1, w: 0, c: 'TextField', d: 'E-mail address:', b: [61, 222, 340, 247], f: 17 | 128 | 8 },
      { p: 0, w: 0, c: 'Button', d: 'Bitti', b: [340, 20, 390, 60], f: 19 },
      { p: 0, w: 0, c: 'Toolbar', d: 'Araç Çubuğu', id: 'Toolbar', b: [0, 508, 402, 556], f: 17 },
      ...bar.map(({ d, x }) => ({
        p: 4,
        w: 0,
        c: 'Button',
        d,
        b: [x, 513, x + 40, 551] as [number, number, number, number],
        f: 19,
      })),
      { p: 0, w: 0, c: 'Keyboard', b: [0, 583, 402, 816], f: 17 },
    ],
  });
  const tr = [
    { d: 'Önceki', x: 21 },
    { d: 'Sonraki', x: 75 },
    { d: 'Bitti', x: 341 },
  ];

  it("touches the Done of the bar over the keyboard, which a web form's touch beside its fields does not close", () => {
    expect(
      keyboardCloser(
        form([
          { d: 'Previous', x: 21 },
          { d: 'Next', x: 75 },
          { d: 'Done', x: 341 },
        ]),
      ),
    ).toEqual({
      x: 361,
      y: 532,
    });
    // a Done far from the keyboard is the app's own, as a navigation bar's: not touched for it
    expect(keyboardCloser(form(tr.slice(0, 2)))).not.toEqual({ x: 365, y: 40 });
  });

  it('finds that Done in any language by its place: at the end, apart from the two side by side', () => {
    expect(keyboardCloser(form(tr))).toEqual({ x: 361, y: 532 });
    // a bar from right to left
    const rtl = [
      { d: 'تم', x: 21 },
      { d: 'التالي', x: 287 },
      { d: 'السابق', x: 341 },
    ];
    expect(keyboardCloser(form(rtl))).toEqual({ x: 41, y: 532 });
    // the bar of an app's own over a field that is no web page's: its last button may be a Send
    expect(keyboardCloser(form(tr, false))).not.toEqual({ x: 361, y: 532 });
    // a button of the page itself in the band over the keyboard, at its far right, is none of the bar's
    const page = form(tr);
    page.nodes.push({ p: 1, w: 0, c: 'Button', d: 'Gönder', b: [350, 520, 400, 570], f: 19 });
    expect(keyboardCloser(page)).toEqual({ x: 361, y: 532 });
  });
});

describe('what the app shows over its screen', () => {
  const over = (name: string) => {
    const t = JSON.parse(
      readFileSync(join(import.meta.dirname, `fixtures/ios-screens/${name}.json`), 'utf8'),
    ) as Tree;
    return iosScreen.overlay?.(t, elementsOf(t));
  };

  it("is the app's own alert, which a button answers", () => {
    expect(over('dialog-alert')).toEqual({
      kind: 'alert',
      rect: { x: 41, y: 375, width: 320, height: 152 },
      close: 'answer it with one of its buttons',
    });
  });

  it('is a sheet, beside the region a tap outside it closes it by', () => {
    expect(over('sheet')).toEqual({
      kind: 'sheet',
      rect: { x: 8, y: 415, width: 386, height: 451 },
      close: 'close it (swipe it down, or a tap outside) or act in it',
    });
  });

  it('is none over a whole screen, with its keyboard up or not', () => {
    expect(over('form-letters-keyboard')).toBeUndefined();
    expect(over('list-under-status-bar')).toBeUndefined();
  });

  it('knows the home screen by its app', () => {
    expect(iosScreen.homeScreen?.('com.apple.springboard')).toBe(true);
    expect(iosScreen.homeScreen?.('dev.appdyno.fixture')).toBe(false);
  });
});
