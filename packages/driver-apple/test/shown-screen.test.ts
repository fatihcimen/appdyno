import { must } from '@appdyno/core';
import type { Hello, Tree } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { IosPhoneDevice } from '../src/phone.js';
import { HOME_SCREEN_APP } from '../src/platform-screen.js';
import { ownScreen } from '../src/shown-screen.js';

type Frame = [number, number, number, number];
const read = (b: Frame, home = false) =>
  ({
    windows: [{ type: 1, pkg: home ? HOME_SCREEN_APP : 'app', layer: 0, b }],
    nodes: [],
    hash: '',
  }) as unknown as Tree;
/** The two displays of an iPhone Duo, as its reads gave them: the cover, and the inner one upright. */
const COVER: Frame = [0, 0, 466, 678];
const INNER: Frame = [0, 0, 669, 951];
const hello = (w: number, h: number, model = 'iPhone') =>
  ({ model, screen: { w, h, density: 3, rotation: 0 } }) as Hello;

describe('the screen a read shows', () => {
  it("is the hello's, whichever way an app stands on it", () => {
    const duo = hello(466, 678);
    expect(ownScreen(duo, undefined)).toEqual({ w: 466, h: 678 });
    expect(ownScreen(duo, read(COVER))).toEqual({ w: 466, h: 678 });
    // on its side, and an app that has not drawn yet
    expect(ownScreen(duo, read([0, 0, 678, 466]))).toEqual({ w: 466, h: 678 });
    expect(ownScreen(duo, read([0, 0, 0, 0]))).toEqual({ w: 466, h: 678 });
  });

  it("is an iPhone Duo's other display once it was opened or closed since the hello", () => {
    expect(ownScreen(hello(466, 678), read(INNER))).toEqual({ w: 669, h: 951 });
    expect(ownScreen(hello(466, 678), read([0, 0, 951, 669]))).toEqual({ w: 669, h: 951 });
    expect(ownScreen(hello(669, 951), read(COVER))).toEqual({ w: 466, h: 678 });
  });

  it("is never an iPad app's, which may stand smaller than its screen", () => {
    const pad = hello(1024, 1366, 'iPad');
    expect(ownScreen(pad, read([0, 0, 800, 900]))).toEqual({ w: 1024, h: 1366 });
  });
});

describe("the system's own drags on an iPhone Duo opened since its runner started", () => {
  const phone = (shows: Frame, rotation = 0) => {
    const device = new IosPhoneDevice('00001234-0123456789ABCDEF', { profile: '/p' });
    const paths: { x: number; y: number }[][] = [];
    let home = false;
    Object.assign(device, {
      helloInfo: hello(466, 678),
      call: (method: string) =>
        Promise.resolve({
          result: method === 'orientation.get' ? { rotation } : read(home ? COVER : shows, home),
        }),
      // the home screen app says the cover's frame on either display
      target: (id: string) => Promise.resolve(void (home = id === HOME_SCREEN_APP)),
      keepDump: () => Promise.resolve(),
      act: (a: { pointers: { x: number; y: number }[][] }) => {
        const path = must(a.pointers[0], 'a finger');
        paths.push(path.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })));
        return Promise.resolve({});
      },
    });
    return { device, paths };
  };

  it('go over the inner display, from its corner and its foot', async () => {
    const { device, paths } = phone(INNER);
    await device.tree();
    await device.openView('control_center');
    await device.key('appSwitch');
    expect(paths).toMatchObject([
      [
        { x: 562, y: 11 },
        { x: 562, y: 523 },
      ],
      [
        { x: 335, y: 947 },
        { x: 335, y: 523 },
        { x: 335, y: 523 },
      ],
    ]);
  });

  it('and over it on its side', async () => {
    const { device, paths } = phone([0, 0, 951, 669], 1);
    await device.tree();
    await device.openView('notification_center');
    expect(paths).toMatchObject([
      [
        { x: 285, y: 0 },
        { x: 285, y: 435 },
      ],
    ]);
  });
});
