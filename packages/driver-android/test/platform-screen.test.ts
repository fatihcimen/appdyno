import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, describe, expect, it } from 'vitest';
import {
  must,
  buildScreen,
  elementsOf,
  screenElements,
  windowRect,
  withStableRefs,
  type UiElement,
} from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { wireTree } from '@appdyno/testing/fake-agent.js';
import { androidScreen } from '../src/platform-screen.js';

const window = (type: number, b: [number, number, number, number], pkg = 'dev.app') => ({
  type,
  pkg,
  layer: 1,
  b,
  active: true,
  focused: true,
});
const treeOf = (windows: Tree['windows']): Tree => ({
  windows,
  nodes: [],
  truncated: false,
  elapsedMs: 1,
  hash: 'h',
});

describe('system alerts', () => {
  it('finds the permission controller by its id, in any language', () => {
    const allow: UiElement = {
      type: 'android.widget.Button',
      ref: '@e5',
      identifier: 'com.google.android.permissioncontroller:id/permission_allow_button',
      text: 'İzin ver',
      rect: { x: 100, y: 1000, width: 800, height: 100 },
    };
    expect(androidScreen.alertButton([allow], 'allow')).toEqual({
      label: 'İzin ver',
      x: 500,
      y: 1050,
    });
  });

  it('allows the least the dialog offers, by id, whatever the order and the language', () => {
    const button = (id: string, text: string, y: number): UiElement => ({
      type: 'android.widget.Button',
      ref: `@${id}`,
      identifier: `com.google.android.permissioncontroller:id/permission_${id}_button`,
      text,
      rect: { x: 100, y, width: 800, height: 100 },
    });
    // a location dialog lists while using first, then only this time
    for (const [using, once, deny] of [
      ['While using the app', 'Only this time', 'Don’t allow'],
      ['Bei Nutzung der App', 'Nur dieses Mal', 'Nicht zulassen'],
      ['Uygulamayı kullanırken', 'Yalnızca bu defa', 'İzin verme'],
    ] as const) {
      const dialog = [
        button('allow_foreground_only', using, 1000),
        button('allow_one_time', once, 1200),
        button('deny', deny, 1400),
      ];
      expect(androidScreen.alertButton(dialog, 'allow')?.label).toBe(once);
      expect(androidScreen.alertButton(dialog, 'deny')?.label).toBe(deny);
      // with no only this time, while using; with neither, allow
      expect(androidScreen.alertButton(dialog.toSpliced(1, 1), 'allow')?.label).toBe(using);
      expect(
        androidScreen.alertButton([button('allow', 'Allow', 1000), ...dialog.slice(2)], 'allow')
          ?.label,
      ).toBe('Allow');
    }
    // photos: a picker grants nothing by itself, and all is the one that does
    const photos = [
      button('allow_selected', 'Select photos and videos', 1000),
      button('allow_all', 'Allow all', 1200),
      button('deny', 'Don’t allow', 1400),
    ];
    expect(androidScreen.alertButton(photos, 'allow')?.label).toBe('Allow all');
  });

  it('on Android only the permission controller, never a dialog button of the app or the system', () => {
    const win: UiElement = {
      type: 'android.widget.FrameLayout',
      ref: '@e1',
      rect: { x: 0, y: 0, width: 1080, height: 2400 },
    };
    const btn = (identifier: string, text: string): UiElement => ({
      type: 'android.widget.Button',
      ref: '@e2',
      text,
      identifier,
      parent: 0,
      rect: { x: 0, y: 1000, width: 200, height: 100 },
    });
    expect(
      androidScreen.alertButton([win, btn('android:id/button1', 'TAMAM')], 'allow'),
    ).toBeUndefined();
    expect(
      androidScreen.alertButton([win, btn('com.example:id/button1', 'İzin ver')], 'allow'),
    ).toBeUndefined();
    expect(
      androidScreen.alertButton(
        [win, btn('com.android.permissioncontroller:id/permission_deny_button', 'İzin verme')],
        'deny',
      ),
    ).toMatchObject({ label: 'İzin verme' });
  });

  it('reads the system dialog, leaving the app and the system bars out', () => {
    const tree = treeOf([
      window(1, [0, 0, 1080, 2400]),
      window(3, [0, 0, 1080, 80], 'com.android.systemui'),
      window(1, [0, 800, 1080, 1600], 'com.android.permissioncontroller'),
    ]);
    const el = (pkg: string, text: string, clickable: boolean): UiElement => ({
      type: 'android.widget.TextView',
      ref: `@${text}`,
      pkg,
      text,
      clickable,
      rect: { x: 0, y: 1000, width: 200, height: 100 },
    });
    expect(
      androidScreen.systemAlert(tree, [
        el('dev.app', 'mine', false),
        el('com.android.systemui', '12:00', false),
        el('com.android.permissioncontroller', 'Konum?', false),
        el('com.android.permissioncontroller', 'İzin ver', true),
      ]),
    ).toEqual({ texts: ['Konum?'], buttons: [{ label: 'İzin ver', x: 100, y: 1050 }] });
    expect(androidScreen.systemAlert(treeOf([window(1, [0, 0, 1080, 2400])]), [])).toBeUndefined();
  });

  it("leaves out a system window with no focus: a Samsung's edge panel handle, always there", () => {
    const { windows } = JSON.parse(
      readFileSync(join(import.meta.dirname, 'fixtures/install/samsung-warning.json'), 'utf8'),
    ) as Tree;
    const handle: UiElement = {
      type: 'android.widget.FrameLayout',
      ref: '@h',
      pkg: 'com.sec.android.app.launcher',
      label: 'Edge panels',
      rect: { x: 1038, y: 458, width: 42, height: 342 },
    };
    expect(androidScreen.systemAlert(treeOf(windows), [handle])).toBeUndefined();
    const focused = window(3, [100, 800, 980, 1400], 'com.example.maker.dialog');
    const asks = { ...handle, pkg: focused.pkg, label: 'Allow it?' };
    expect(androidScreen.systemAlert(treeOf([focused]), [asks])?.texts).toEqual(['Allow it?']);
  });
});

describe('what comes and goes over the app', () => {
  /** A read as recorded, alone or under `tree` beside what came with it. */
  const recorded = (name: string): Tree => {
    const d = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8')) as
      Tree | { tree: Tree };
    return 'tree' in d ? d.tree : d;
  };
  const overlays = (t: Tree) =>
    t.windows.flatMap((_, i) => (androidScreen.systemOverlay?.(t, i) ? [i] : []));
  /** A window of the System UI's over the app, holding views of `ids`. */
  const systemUi = (
    ids: string[],
    focused: boolean,
    b: Tree['windows'][number]['b'] = [0, 0, 1080, 2400],
  ) => {
    const t = wireTree([]);
    t.windows.push({ ...window(3, b, 'com.android.systemui'), active: false, focused });
    for (const id of ids)
      t.nodes.push({
        p: -1,
        w: 1,
        c: 'android.widget.FrameLayout',
        id: `com.android.systemui:id/${id}`,
        b,
        f: 1,
      });
    return t;
  };

  it("is no bar, keyboard or maker's handle, which are always there", () => {
    // the status bar of an emulator; a Samsung's status bar, edge panel handle and navigation bar
    expect(overlays(recorded('android-a11y/read.json'))).toEqual([]);
    expect(overlays(recorded('install/samsung-warning.json'))).toEqual([]);
    const keys = treeOf([
      window(1, [0, 0, 1080, 2400]),
      {
        ...window(2, [0, 1517, 1080, 2400], 'com.google.android.inputmethod.latin'),
        focused: false,
      },
    ]);
    expect(overlays(keys)).toEqual([]);
    expect(
      overlays(systemUi(['status_bar_container', 'status_bar', 'clock'], false, [0, 0, 1080, 128])),
    ).toEqual([]);
  });

  it("is the notification shade's window, by its views: a heads-up banner, the shade, quick settings", () => {
    // an Android 37 emulator's: a banner of Messages over the fixture, the shade's window at the banner's place alone,
    // beside the status bar; then the shade pulled down
    const banner = recorded('notifications/heads-up.json');
    expect(banner.windows[2]?.b).toEqual([42, 0, 1038, 443]);
    expect(overlays(banner)).toEqual([2]);
    expect(overlays(recorded('notifications/shade.json'))).toEqual([0]);
    expect(overlays(systemUi(['qs_frame'], true))).toEqual([1]);
    // its views alone tell it: unfocused, at a banner's place
    expect(overlays(systemUi(['notification_panel'], false, [42, 0, 1038, 443]))).toEqual([1]);
  });

  it("is no status bar that holds the shade's views, as up to Android 10, until it takes the focus", () => {
    const bar = [
      'status_bar_container',
      'status_bar',
      'notification_panel',
      'notification_stack_scroller',
    ];
    expect(overlays(systemUi(bar, false, [0, 0, 1080, 128]))).toEqual([]);
    expect(overlays(systemUi(bar, true))).toEqual([1]);
  });

  it('is a System UI panel that takes the focus, as the power menu, and a system dialog over the app', () => {
    expect(overlays(systemUi(['global_actions_container', 'global_actions_view'], true))).toEqual([
      1,
    ]);
    for (const pkg of ['com.google.android.permissioncontroller', 'android'])
      expect(
        overlays(treeOf([window(1, [0, 0, 1080, 2400]), window(1, [28, 995, 1052, 1508], pkg)])),
        pkg,
      ).toEqual([1]);
    const maker = treeOf([
      window(1, [0, 0, 1080, 2400]),
      window(3, [100, 800, 980, 1400], 'com.example.maker.dialog'),
    ]);
    expect(overlays(maker)).toEqual([1]);
  });

  it('is not the share sheet the app opened, nor the app', () => {
    expect(
      overlays(
        treeOf([
          window(1, [0, 0, 1080, 2400]),
          window(1, [0, 900, 1080, 2400], 'com.android.intentresolver'),
        ]),
      ),
    ).toEqual([]);
  });
});

describe('what wants a person', () => {
  /** Nodes of a focused window of `pkg`, by their ids, as an emulator's prompts had them. */
  const prompt = (pkg: string, ids: string[], texts: string[] = []) => {
    const tree: Tree = {
      ...treeOf([{ ...window(3, [0, 0, 1080, 2400], pkg) }]),
      nodes: [
        ...ids.map((id) => ({ p: -1, w: 0, c: 'android.view.View', id, b: [0, 0, 9, 9], f: 17 })),
        ...texts.map((t) => ({
          p: -1,
          w: 0,
          c: 'android.widget.TextView',
          t,
          b: [0, 0, 9, 9],
          f: 17,
        })),
      ] as Tree['nodes'],
    };
    return androidScreen.personPrompt(tree, elementsOf(tree));
  };

  it('a fingerprint or a face, by the system prompt in any language', () => {
    const ids = ['biometric_scrollview', 'biometric_icon'].map(
      (n) => `com.android.systemui:id/${n}`,
    );
    expect(prompt('com.android.systemui', ids)).toBe('a fingerprint or a face');
  });

  it('a credential first, as its page has a biometric id too', () => {
    const ids = ['biometric_scrollview', 'lockPassword'].map((n) => `com.android.systemui:id/${n}`);
    expect(prompt('com.android.systemui', ids)).toBe('a passcode');
    expect(prompt('com.android.settings', ['com.android.settings:id/password_entry'])).toBe(
      'a passcode',
    );
  });

  it("a credential in Android 17's prompt, which is the biometric one with a credential view in it", () => {
    const ids = ['biometric_prompt_constraint_layout', 'panel', 'compose_credential_view'].map(
      (n) => `com.android.systemui:id/${n}`,
    );
    expect(prompt('com.android.systemui', [...ids, 'cred_pin_pad'])).toBe('a passcode');
  });

  it('none on a page of the permission controller, whatever its words', () => {
    const pkg = 'com.google.android.permissioncontroller';
    expect(prompt(pkg, [], ['Set a screen lock password'])).toBeUndefined();
  });

  it('what a system alert asks, by its words', () => {
    expect(prompt('android', [], ['Enter the password'])).toBe('a passcode');
  });

  // as an Android 16 emulator showed it: an activity of Google Play services, in front of the app
  it("Google's sign-in, by its view's id in an app window", () => {
    const tree: Tree = {
      ...treeOf([{ ...window(1, [0, 0, 1080, 2400], 'com.google.android.gms') }]),
      nodes: ['container', 'minute_maid'].map((n) => ({
        p: -1,
        w: 0,
        c: 'android.widget.FrameLayout',
        id: `com.google.android.gms:id/${n}`,
        b: [0, 0, 9, 9],
        f: 17,
      })),
    };
    expect(androidScreen.personPrompt(tree, elementsOf(tree))).toBe('a Google Account');
  });
});

describe('what the screen shows', () => {
  it('has a keyboard when an input method window is up', () => {
    expect(androidScreen.keyboardOpen(treeOf([window(1, [0, 0, 1080, 2400])]))).toBe(false);
    expect(androidScreen.keyboardOpen(treeOf([window(2, [0, 1600, 1080, 2400])]))).toBe(true);
  });

  it('finds the keyboard by its window, as what is in it spans the screen', () => {
    expect(androidScreen.keyboardArea(treeOf([window(1, [0, 0, 1080, 2400])]))).toBeUndefined();
    expect(androidScreen.keyboardArea(treeOf([window(2, [0, 1600, 1080, 2400])]))).toEqual({
      x: 0,
      y: 1600,
      width: 1080,
      height: 800,
    });
  });

  it('takes the first app window that leaves room for the status bar, else a tall one by density', () => {
    expect(androidScreen.statusBand(treeOf([window(1, [0, 96, 1080, 2400])]), 420)).toBe(96);
    expect(androidScreen.statusBand(treeOf([window(1, [0, 0, 1080, 2400])]), 320)).toBe(112);
    expect(androidScreen.statusBand(treeOf([]))).toBe(56);
  });
});

describe('what a tester sees of a tree', () => {
  const app = { port: androidScreen, appId: 'dev.app' };
  const root: UiElement = {
    type: 'android.widget.FrameLayout',
    ref: 'n0',
    pkg: 'dev.app',
    rect: { x: 0, y: 0, width: 1080, height: 2400 },
  };
  const node = (text: string, identifier: string, over: Partial<UiElement> = {}): UiElement => ({
    type: 'android.widget.TextView',
    text,
    identifier,
    ref: `n-${text}`,
    parent: 0,
    pkg: must(identifier.split(':')[0], 'a package'),
    rect: { x: 0, y: 100, width: 500, height: 100 },
    ...over,
  });
  const seen = (els: UiElement[], opts: Parameters<typeof screenElements>[1] = app) =>
    screenElements(withStableRefs([root, ...els], opts), opts).map((e) => e.label);

  it("leaves out the system UI's nodes, and another app's while the app is in front", () => {
    const clock = node('12:00', 'com.android.systemui:id/clock');
    const other = node('reklam', 'other.app:id/ad');
    expect(seen([clock, other, node('kendi', 'dev.app:id/own')])).toEqual(['kendi']);
    // an app not on the screen has nothing to keep apart from
    expect(seen([clock, other], { port: androidScreen, appId: 'not.here' })).toEqual(['reklam']);
  });

  it("keeps what the app's own window holds of another package, as the bubble over chosen text", () => {
    // a phone's bubble (Copy, Select all) has the ids of its maker's editor: left out, the button under it was touched
    const copy = node('Copy', 'com.maker.editor:id/item_text', { pkg: 'dev.app' });
    const under = node('Read more', 'dev.app:id/more');
    expect(seen([under, copy])).toEqual(['Read more', 'Copy']);
  });

  it("keeps the framework's nodes, a system dialog's and a prompt's", () => {
    expect(seen([node('Tamam', 'android:id/button1')])).toEqual(['Tamam']);
    const dialog = node('İzin', 'other.app:id/allow', {
      pkg: 'com.google.android.permissioncontroller',
    });
    expect(seen([dialog])).toEqual(['İzin']);
    const prompt = node('Parmak', 'com.android.systemui:id/title', { prompt: true });
    expect(seen([prompt])).toEqual(['Parmak']);
  });

  it("keeps the app's node inside another's, and none inside the system UI", () => {
    const host = node('reklam', 'other.app:id/ad', { ref: 'n1' });
    const own = node('kendi', 'dev.app:id/own', { parent: 1 });
    expect(seen([host, own])).toEqual(['kendi']);
    const bar = node('saat', 'com.android.systemui:id/bar', { ref: 'n1' });
    expect(seen([bar, own])).toEqual([]);
  });

  it('does not list a nameless Other by its id', () => {
    const other = node('', 'dev.app:id/card', { type: 'Other' });
    expect(seen([other])).toEqual([]);
  });

  it('takes a wide root beside a navigation bar for the window, and no bar for one', () => {
    const wide: UiElement = { ...root, rect: { x: 128, y: 0, width: 2272, height: 1080 } };
    expect(windowRect([wide], androidScreen)).toEqual(wide.rect);
    const tall: UiElement = { ...root, rect: { x: 50, y: 0, width: 300, height: 874 } };
    const nav: UiElement = {
      type: 'NavigationBar',
      ref: 'n1',
      parent: 0,
      rect: { x: 0, y: 40, width: 402, height: 44 },
    };
    expect(windowRect([tall, nav], androidScreen)).toBeUndefined();
  });
});

describe('wire tree to screen', () => {
  it('drops the keyboard, overlays and the system bars, keeps system dialogs', () => {
    const tree = wireTree([{ t: 'Uygulama', b: [0, 100, 500, 200] }]);
    tree.windows.push(
      {
        type: 2,
        pkg: 'com.google.android.inputmethod.latin',
        layer: 5,
        b: [0, 1600, 1080, 2400],
        active: false,
        focused: false,
      },
      {
        type: 3,
        pkg: 'com.android.systemui',
        layer: 6,
        b: [0, 0, 1080, 80],
        active: false,
        focused: false,
      },
      {
        type: 1,
        pkg: 'com.google.android.permissioncontroller',
        layer: 7,
        b: [0, 800, 1080, 1600],
        active: true,
        focused: true,
      },
    );
    tree.nodes.push(
      { p: -1, w: 1, c: 'android.widget.FrameLayout', t: 'klavye', b: [0, 1600, 1080, 2400], f: 1 },
      { p: -1, w: 2, c: 'android.widget.TextView', t: '12:00', b: [0, 0, 100, 80], f: 1 },
      { p: -1, w: 3, c: 'android.widget.FrameLayout', b: [0, 800, 1080, 1600], f: 1 },
      {
        p: 4,
        w: 3,
        c: 'android.widget.Button',
        id: 'com.google.android.permissioncontroller:id/permission_allow_button',
        t: 'İzin ver',
        b: [100, 1000, 900, 1100],
        f: 1 | 2 | 16,
      },
    );
    const els = elementsOf(tree);
    expect(els.map((e) => e.text).filter(Boolean)).toEqual(['Uygulama', 'İzin ver']);
    expect(els.at(-1)?.parent).toBe(2);
    const s = buildScreen(tree, { port: androidScreen, appId: 'dev.app' });
    expect(s.foreground).toBe('com.google.android.permissioncontroller');
    expect(s.list.map((e) => e.label)).toContain('İzin ver');
  });

  it('keeps a system UI window that holds the focus: a biometric prompt is on the screen', () => {
    const tree = wireTree([]);
    tree.windows = [
      {
        type: 3,
        pkg: 'com.android.systemui',
        layer: 1,
        b: [0, 0, 1080, 2400],
        active: true,
        focused: true,
      },
    ];
    tree.nodes = [
      { p: -1, w: 0, c: 'android.widget.FrameLayout', b: [0, 0, 1080, 2400], f: 1 },
      {
        p: 0,
        w: 0,
        c: 'android.widget.TextView',
        id: 'com.android.systemui:id/title',
        t: 'Fixture sign-in',
        b: [100, 1500, 980, 1600],
        f: 1,
      },
      {
        p: 0,
        w: 0,
        c: 'android.widget.Button',
        id: 'com.android.systemui:id/button_negative',
        t: 'Cancel',
        b: [100, 2000, 400, 2100],
        f: 1 | 2 | 16,
      },
    ];
    const s = buildScreen(tree, { port: androidScreen, appId: 'dev.app' });
    expect(s.list.map((e) => e.label)).toEqual(['Fixture sign-in', 'Cancel']);
  });

  it('knows the screen in landscape, the app window beside a navigation bar on the left', () => {
    const tree = wireTree([], {
      windows: [
        { type: 1, pkg: 'dev.app', layer: 1, b: [128, 0, 2400, 1080], active: true, focused: true },
      ],
    });
    const [first] = tree.nodes;
    assert(first);
    first.b = [128, 0, 2400, 1080];
    expect(buildScreen(tree, { port: androidScreen }).window).toEqual({ w: 2400, h: 1080 });
  });
});

describe('what the app shows over its screen', () => {
  const STATUS = window(3, [0, 0, 1080, 142], 'com.android.systemui');
  const node = (id: string, b: [number, number, number, number], w = 0) => ({
    p: -1,
    w,
    c: 'android.view.View',
    id,
    b,
    f: 17,
  });
  const over = (windows: Tree['windows'], nodes: Tree['nodes'] = []) => {
    const t = { ...treeOf(windows), nodes };
    return androidScreen.overlay?.(t, elementsOf(t));
  };

  it("names Material's bottom sheet by its scrim and sheet, and where the sheet is", () => {
    const sheet = over(
      [window(1, [0, 142, 1080, 2361]), STATUS],
      [
        node('dev.app:id/touch_outside', [0, 142, 1080, 2361]),
        node('dev.app:id/design_bottom_sheet', [0, 1908, 1080, 2361]),
      ],
    );
    expect(sheet).toEqual({
      kind: 'bottom sheet',
      rect: { x: 0, y: 1908, width: 1080, height: 453 },
      close: 'close it (back, or a tap outside) or act in it',
    });
  });

  it('holds the page under the sheet out of a read where it is read beside the sheet coming in', () => {
    const page = { ...window(1, [0, 142, 1080, 2361]), layer: 0, active: false, focused: false };
    const sheet = { ...window(1, [0, 142, 1080, 2361]), layer: 2 };
    const t = {
      ...treeOf([page, sheet, STATUS]),
      nodes: [
        node('dev.app:id/container', [0, 142, 1080, 2361], 0),
        { ...node('dev.app:id/next_button', [32, 300, 1048, 426], 0), p: 0, f: 19, t: 'Next' },
        node('dev.app:id/touch_outside', [0, 142, 1080, 2361], 1),
        node('dev.app:id/design_bottom_sheet', [0, 1908, 1080, 2361], 1),
        { ...node('dev.app:id/plan', [48, 1956, 1032, 2019], 1), p: 3, t: 'Choose a plan' },
      ],
    };
    expect(androidScreen.heldBelow?.(t, elementsOf(t))).toEqual([0]);
    const s = buildScreen(t, { port: androidScreen, appId: 'dev.app' });
    expect(s.list.map((e) => e.label)).toEqual(['Choose a plan']);
    // with no sheet over it, the page is the screen
    const alone = {
      ...t,
      windows: [{ ...page, active: true }, STATUS],
      nodes: t.nodes.slice(0, 2),
    };
    expect(androidScreen.heldBelow?.(alone, elementsOf(alone))).toEqual([]);
  });

  it('names a dialog by its window, clear of the sides and below the status bar, the keyboard aside', () => {
    expect(over([window(1, [28, 995, 1052, 1508]), STATUS])?.kind).toBe('dialog');
    const keyboard = {
      ...window(2, [0, 1657, 1080, 2424], 'com.google.android.inputmethod.latin'),
      active: false,
    };
    expect(over([window(1, [243, 725, 836, 1074]), keyboard, STATUS])?.rect).toEqual({
      x: 243,
      y: 725,
      width: 593,
      height: 349,
    });
  });

  it('names a menu at a side of the screen, as a list under a field, and no half of a split screen', () => {
    expect(over([window(1, [0, 480, 700, 1100]), STATUS])?.kind).toBe('dialog');
    expect(over([window(1, [520, 160, 1080, 900]), STATUS])?.kind).toBe('dialog');
    const bar = window(3, [0, 0, 2560, 66], 'com.android.systemui');
    for (const half of [
      [0, 66, 1270, 1534],
      [1290, 66, 2560, 1534],
    ] as const)
      expect(over([window(1, [...half]), bar]), String(half)).toBeUndefined();
    // the lower one of two beside a third
    const others = [
      window(1, [0, 66, 1270, 1534], 'dev.other'),
      window(1, [1290, 66, 2560, 790], 'dev.third'),
    ];
    const lower = window(1, [1290, 810, 2560, 1534]);
    expect(over([lower, ...others.map((w) => ({ ...w, active: false })), bar])).toBeUndefined();
    // a panel with the app's own page still listed beside it, which takes touches
    const page = { ...window(1, [0, 0, 2560, 1600]), layer: 0, active: false };
    expect(over([lower, page, bar])).toBeUndefined();
  });

  it('names none over a whole screen, in split screen, beside the bars, or a system dialog or the share sheet', () => {
    for (const b of [
      [0, 0, 1080, 2424],
      [0, 142, 1080, 2361],
      [0, 1250, 1080, 2424],
      [130, 0, 2300, 1080],
    ] as const)
      expect(over([window(1, [...b]), STATUS]), String(b)).toBeUndefined();
    for (const pkg of [
      'com.google.android.permissioncontroller',
      'com.android.intentresolver',
      'android',
    ])
      expect(over([window(1, [28, 995, 1052, 1508], pkg), STATUS]), pkg).toBeUndefined();
    // a sheet's ids in a window that is not the app's active one, as a keyboard's
    const ime = { ...window(2, [0, 142, 1080, 2424], 'ime'), active: false };
    expect(
      over(
        [window(1, [0, 0, 1080, 2424]), ime],
        [
          node('ime:id/touch_outside', [0, 142, 1080, 2424], 1),
          node('ime:id/design_bottom_sheet', [0, 900, 1080, 2424], 1),
        ],
      ),
    ).toBeUndefined();
  });

  it('knows a launcher by its package', () => {
    for (const pkg of [
      'com.google.android.apps.nexuslauncher',
      'com.android.launcher3',
      'com.sec.android.app.launcher',
      'com.miui.home',
    ])
      expect(androidScreen.homeScreen?.(pkg), pkg).toBe(true);
    expect(androidScreen.homeScreen?.('dev.app')).toBe(false);
  });
});
