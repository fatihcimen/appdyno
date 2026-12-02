import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrontApp, Input, namedKeyboard } from '../bare.js';
import type { DtxClient, DtxMessage } from '../dtx.js';
import type { PhoneHid } from '../phone-hid.js';

const notice = (pid: number, state: string): DtxMessage => ({
  id: 1,
  channel: -2,
  reply: false,
  selector: 'applicationStateNotification:',
  args: [{ pid, appName: 'An app', state_description: state }],
});

type Listed = {
  pid: number;
  bundleIdentifier: string;
  isApplication: boolean;
  foregroundRunning?: true;
};

/**
 * What an iPhone 13 Pro Max on iOS 27.2 listed with the fixture in front and a field of its form taking the keyboard,
 * its fields as the phone gives them (pids made up, paths left out): the home screen and the keyboard's interface marked
 * in front with the app, and the keyboard's sticker service, which started running after the fixture, not marked.
 */
const KEYBOARD_UP: Listed[] = [
  {
    pid: 101,
    bundleIdentifier: 'com.apple.springboard',
    isApplication: false,
    foregroundRunning: true,
  },
  { pid: 102, bundleIdentifier: 'com.apple.InputUI', isApplication: true, foregroundRunning: true },
  { pid: 103, bundleIdentifier: 'com.apple.StickerKit.StickerPickerService', isApplication: true },
  { pid: 104, bundleIdentifier: 'com.apple.chrono.WidgetRenderer-Default', isApplication: true },
  {
    pid: 105,
    bundleIdentifier: 'dev.appdyno.fixture',
    isApplication: true,
    foregroundRunning: true,
  },
];
/** The same phone on its home screen: no app marked but the two that always are. */
const HOME = KEYBOARD_UP.map((p) =>
  p.pid === 105 ? { pid: p.pid, bundleIdentifier: p.bundleIdentifier, isApplication: true } : p,
);

/** The instruments' connection as the front app reads it: the notices it pushes and its list of processes. */
function fakeHub(processes: Listed[]) {
  const asked: string[] = [];
  let listed = processes;
  const dtx = {
    onPush: (_m: DtxMessage) => undefined,
    callOn: (_channel: number, selector: string) => {
      asked.push(selector);
      return Promise.resolve(listed);
    },
  };
  const front = new FrontApp(dtx as unknown as DtxClient);
  const now = (p: Listed[]) => (listed = p);
  return { front, push: (m: DtxMessage) => dtx.onPush(m), asked, now };
}

describe("the app in front, by the phone's own list", () => {
  it('is the app the list marks in front, not the keyboard nor its sticker service that ran after it', async () => {
    const { front, push } = fakeHub(KEYBOARD_UP);
    push(notice(104, 'Running'));
    push(notice(105, 'Running'));
    push(notice(103, 'Running'));
    expect(await front.bundle()).toBe('dev.appdyno.fixture');
  });

  it('is none on the home screen, and the app again once it is back', async () => {
    const { front, push, now } = fakeHub(HOME);
    expect(await front.bundle()).toBeUndefined();
    now(KEYBOARD_UP);
    push(notice(105, 'Running'));
    expect(await front.bundle()).toBe('dev.appdyno.fixture');
  });

  // as the same phone listed it with Developer's Hang Detection on, on its home screen and in any app
  it('is none on the home screen where the hang detection’s banner is marked in front', async () => {
    const hud: Listed = {
      pid: 107,
      bundleIdentifier: 'com.apple.HangHUD',
      isApplication: true,
      foregroundRunning: true,
    };
    const { front, push, now } = fakeHub([...HOME, hud]);
    expect(await front.bundle()).toBeUndefined();
    now([...KEYBOARD_UP, hud]);
    push(notice(105, 'Running'));
    expect(await front.bundle()).toBe('dev.appdyno.fixture');
  });

  it('asks the list again only once a notice says an app changed', async () => {
    const { front, push, asked } = fakeHub(KEYBOARD_UP);
    await front.bundle();
    await front.bundle();
    expect(asked).toEqual(['runningProcesses']);
    push(notice(103, 'Suspended'));
    await front.bundle();
    expect(asked).toEqual(['runningProcesses', 'runningProcesses']);
  });

  it('takes, of two marked in front, the later to start running', async () => {
    const two: Listed[] = [
      ...KEYBOARD_UP,
      {
        pid: 106,
        bundleIdentifier: 'com.apple.Preferences',
        isApplication: true,
        foregroundRunning: true,
      },
    ];
    const { front, push } = fakeHub(two);
    push(notice(106, 'Running'));
    push(notice(105, 'Running'));
    expect(await front.bundle()).toBe('dev.appdyno.fixture');
  });
});

describe('input to a phone with nothing installed', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is opened again after a quiet the phone drops a connection in, each way on its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let opened = 0;
    const closed: number[] = [];
    const input = new Input(() => {
      const n = ++opened;
      return Promise.resolve({
        hid: { send: () => Promise.resolve() } as unknown as PhoneHid,
        close: () => closed.push(n),
      });
    });
    const touch = { kind: 'touch', p: 0, x: 0.5, y: 0.5 } as const;
    const key = { kind: 'key', page: 7, usage: 4, state: 1 } as const;
    await input.send(touch);
    await input.send(key);
    expect(opened).toBe(1);
    vi.advanceTimersByTime(10_000);
    await input.send(touch);
    expect(opened).toBe(1);
    // a finger 20 s after the one before went nowhere on the phone; the keys' connection opens again with it
    vi.advanceTimersByTime(20_000);
    await input.send(touch);
    expect(opened).toBe(2);
    expect(closed).toEqual([1]);
    await input.send(key);
    expect(opened).toBe(2);
    // a screen gone dark
    input.fresh();
    await input.send(key);
    expect(opened).toBe(3);
  });
});

describe('the keyboard lockdown names', () => {
  // as an iPhone 13 Pro Max on 24B156 listed them, its lists cut short: asked for Keyboard alone, it said US QWERTY,
  // the first of its three keyboards, and the phone typed by Turkish Q
  const held = {
    Language: 'tr-TR',
    Locale: 'tr_TR',
    SupportedKeyboards: ['emoji', 'en_US', 'tr_TR'],
  };
  const [turkish, us] = ['tr_TR@sw=Turkish-Q;hw=Automatic', 'en_US@sw=QWERTY;hw=Automatic'];

  it("is the international values' own where they hold one, whatever the key alone answers", () => {
    expect(namedKeyboard({ ...held, Keyboard: turkish }, us)).toBe(turkish);
  });

  it('is the answer to the key alone where the values hold none', () => {
    expect(namedKeyboard(held, us)).toBe(us);
    expect(namedKeyboard(undefined, us)).toBe(us);
  });

  it('is none where neither names one', () => {
    expect(namedKeyboard(held, undefined)).toBeUndefined();
    expect(namedKeyboard({ Keyboard: 3 }, { Keyboard: us })).toBeUndefined();
  });
});
