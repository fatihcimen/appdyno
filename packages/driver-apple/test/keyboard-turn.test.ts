import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildScreen } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { iosScreen, keyboardCloser } from '../src/platform-screen.js';

/** Reads of the fixture's form on an iPad Air 11-inch simulator, iOS 26.5, its phone field holding the focus. */
const read = (name: string) =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, `fixtures/ios-screens/${name}.json`), 'utf8'),
  ) as Tree;
const ios = { port: iosScreen, appId: 'dev.appdyno.fixture' };
/** Where the form's Send button is in landscape, above the keys. */
const SEND = { x: 36, y: 297 };
const covers = (r: { x: number; y: number; width: number; height: number }, p = SEND) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

describe('a keyboard under an app turned wide', () => {
  it('is where the screen shows it, at the bottom, whichever way the iPad is turned', () => {
    // the keyboard's window as iOS gives it: upright, its keys at x 3 to 367 or 453 to 817 and y 0 to 1180
    for (const name of ['keyboard-landscape-left', 'keyboard-landscape-right']) {
      const area = iosScreen.keyboardArea(read(name));
      expect(area, name).toEqual({ x: 0, y: 453, width: 1180, height: 367 });
      expect(covers(area ?? { x: 0, y: 0, width: 0, height: 0 }), name).toBe(false);
      // its hide key, at the bottom right of the keys, is where a touch closes it
      const { x, y } = keyboardCloser(read(name));
      expect([Math.floor(x), y], name).toEqual([1109, 758]);
      const keyboard = buildScreen(read(name), ios).list.find((e) => e.role === 'keyboard');
      expect([keyboard?.x, keyboard?.y], name).toEqual([590, 637]);
    }
  });

  it("leaves the app's own as tall, a list's content, where it is", () => {
    const t = read('keyboard-landscape-left');
    // a list's content in a pane 800 wide, as tall as the app is wide, holding a row
    t.nodes.push(
      { p: 0, w: 0, c: 'ScrollView', b: [0, -180, 800, 1000], f: 17 },
      { p: t.nodes.length, w: 0, c: 'Cell', b: [0, 100, 800, 160], f: 19 },
    );
    expect(iosScreen.keyboardArea(t)).toEqual({ x: 0, y: 453, width: 1180, height: 367 });
    // and with no keyboard there, there is no keyboard to place
    const none = {
      ...t,
      nodes: t.nodes.map((n) =>
        /keyboard$/i.test(n.c) || n.id === 'UIKeyboardLayoutStar Preview'
          ? { ...n, c: 'Other', id: 'gone' }
          : n,
      ),
    };
    expect(iosScreen.keyboardArea(none)).toBeUndefined();
    // a keyboard given where it stands, beside such a list, is taken as given
    const given = {
      nodes: [
        { p: -1, w: 0, c: 'Application', b: [0, 0, 1180, 820], f: 17 },
        { p: 0, w: 0, c: 'ScrollView', b: [0, -180, 800, 1000], f: 17 },
        { p: 0, w: 0, c: 'Keyboard', b: [0, 453, 1180, 820], f: 17 },
      ],
    } as unknown as Tree;
    expect(iosScreen.keyboardArea(given)).toEqual({ x: 0, y: 453, width: 1180, height: 367 });
  });

  it('that slid away as it closed is gone, and stands over nothing', () => {
    const going = read('keyboard-landscape-going');
    expect(iosScreen.keyboardArea(going)?.y).toBeGreaterThanOrEqual(820);
    expect(buildScreen(going, ios).list.some((e) => e.role === 'keyboard')).toBe(false);
  });

  it('stands as it did in portrait', () => {
    expect(iosScreen.keyboardArea(read('keyboard-portrait-ipad'))).toEqual({
      x: 0,
      y: 898,
      width: 820,
      height: 282,
    });
  });
});

describe("an iPad's number pad in a popover", () => {
  const pad = read('number-pad-popover-landscape');

  it('is a keyboard that is open, and says it hides the app, with what closes it', () => {
    expect(iosScreen.keyboardOpen(pad)).toBe(true);
    const els = buildScreen(pad, ios).elements;
    expect(iosScreen.overlay?.(pad, els)).toMatchObject({
      kind: 'number pad',
      close:
        'the app under it is not read: closing the keyboard closes it, as a tap beside it does',
    });
  });

  it('closes by a tap beside it, whichever way it stands, and no touch is refused for a place nothing tells', () => {
    // the popover's box turned either way the iPad may stand: x 19 to 286 and y 209 to 470, or x 894 to 1161 and y 350 to 611
    expect(keyboardCloser(pad)).toEqual({ x: 590, y: 697 });
    expect(iosScreen.keyboardArea(pad)).toBeUndefined();
  });
});
