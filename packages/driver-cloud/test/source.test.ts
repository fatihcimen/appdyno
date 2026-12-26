import { NODE_FLAGS, Tree } from '@appdyno/protocol';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { androidTree } from '../src/source-android.js';
import { iosTree } from '../src/source-ios.js';
import {
  ANDROID_HOME,
  ANDROID_WELCOME,
  ANDROID_WINDOWS,
  IOS_ALERT,
  IOS_HOME,
} from '@appdyno/testing/cloud-pages.js';

const F = NODE_FLAGS;
const named = (t: Tree, word: string) =>
  must(
    t.nodes.find((n) => [n.id, n.t, n.d].some((s) => s === word || s?.endsWith(`/${word}`))),
    word,
  );

describe("an Android page source as this tool's tree", () => {
  const t = androidTree(ANDROID_HOME(), ANDROID_WINDOWS, 5);

  it('is a tree the protocol takes, breadth first, each node under its parent and in its window', () => {
    expect(Tree.parse(t)).toEqual(t);
    expect(t.windows.map((w) => [w.type, w.pkg, w.layer, w.active])).toEqual([
      [1, 'com.example.shop', 0, true],
      [2, 'com.google.android.inputmethod.latin', 1, false],
    ]);
    // the two roots first, as this tool's own agent sends them
    expect(t.nodes.slice(0, 2).map((n) => [n.p, n.w])).toEqual([
      [-1, 0],
      [-1, 1],
    ]);
    expect(named(t, 'q')).toMatchObject({ p: 1, w: 1 });
    expect(named(t, 'Sign in')).toMatchObject({ p: 0, w: 0, z: 2 });
  });

  it("reads words, ids, places and flags as the accessibility service has them, a field's hint as a hint", () => {
    expect(named(t, 'Shop & go')).toMatchObject({
      c: 'android.widget.TextView',
      b: [40, 200, 700, 280],
      f: F.visible | F.enabled | F.heading,
    });
    const field = named(t, 'name');
    expect(field.t).toBeUndefined();
    expect(field).toMatchObject({
      h: 'Your name',
      f: F.visible | F.enabled | F.clickable | F.focusable | F.focused | F.editable,
    });
    expect(named(t, 'Remember me').f & (F.checkable | F.checked | F.notImportant)).toBe(
      F.checkable | F.checked | F.notImportant,
    );
    expect(named(t, 'below').f & F.visible).toBe(0);
  });

  it('has a hash of the layout: the same for other words in one place, another for another screen', () => {
    const again = androidTree(ANDROID_HOME('Ada'), ANDROID_WINDOWS, 5);
    expect(named(again, 'name').t).toBe('Ada');
    expect(again.hash).toBe(t.hash);
    expect(androidTree(ANDROID_WELCOME('Ada'), ANDROID_WINDOWS, 5).hash).not.toBe(t.hash);
  });

  it('tells the windows by their packages where the device did not say them', () => {
    const alone = androidTree(ANDROID_HOME(), [], 5);
    expect(alone.windows.map((w) => [w.type, w.pkg, w.active])).toEqual([
      [1, 'com.example.shop', true],
      [2, 'com.google.android.inputmethod.latin', false],
    ]);
  });
});

describe("an iOS page source as this tool's tree", () => {
  const t = iosTree(IOS_HOME, 'com.example.other', 5);

  it('is of the app its root names, its element types as this tool has them', () => {
    expect(Tree.parse(t)).toEqual(t);
    expect(t.windows).toMatchObject([{ type: 1, pkg: 'com.example.shop', b: [0, 0, 402, 874] }]);
    expect(t.nodes.slice(0, 3).map((n) => [n.c, n.p])).toEqual([
      ['Application', -1],
      ['Window', 0],
      ['StaticText', 1],
    ]);
  });

  it('keeps an identifier apart from a label, where the source gives the label for both', () => {
    const { id, t: value, d } = named(t, 'Shop & go');
    expect({ id, value, d }).toEqual({ id: undefined, value: undefined, d: 'Shop & go' });
    expect(named(t, 'sign-in')).toMatchObject({ c: 'Button', d: 'Sign in' });
    expect(named(t, 'name-field')).toMatchObject({ h: 'Your name' });
    expect(named(t, 'name-field').t).toBeUndefined();
  });

  it('reads what is selected, off, checked, hidden as it is typed, and past the screen', () => {
    const all = named(t, 'All');
    expect(all.f & (F.selected | F.enabled)).toBe(F.selected);
    expect(all.t).toBeUndefined();
    expect(named(t, 'remember').f & (F.checkable | F.checked)).toBe(F.checkable | F.checked);
    expect(named(t, 'pass').f & (F.password | F.editable)).toBe(F.password | F.editable);
    expect(named(t, 'below').f & F.visible).toBe(0);
  });

  it("reads a prompt of the system's under the app the device says is in front", () => {
    const up = iosTree(IOS_ALERT, 'com.apple.springboard', 5);
    expect(up.windows[0]?.pkg).toBe('com.apple.springboard');
    expect(named(up, 'Allow Once').c).toBe('Button');
  });
});
