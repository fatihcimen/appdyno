import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Tree } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { IosSimulatorDevice } from '../src/index.js';
import { Simctl } from '../src/simctl.js';
import { openButton } from '../src/platform-screen.js';
import { helperSeesFront } from '../src/sim-open.js';
import type { DirectSim } from '../src/simdirect.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

const UDID = 'C8F701E7-9A02-4465-AC91-F4C85FBA788D';
const APP = 'dev.appdyno.fixture';
const HOME = 'com.apple.springboard';

/** A simulator tool that answers every call with nothing. */
const quiet = () => Object.assign(new Simctl({}), { exec: () => Promise.resolve('') });

const PROMPT = {
  words: ['Open in “appdyno fixture”?'],
  buttons: [
    { label: 'Cancel', x: 127, y: 474 },
    { label: 'Open', x: 275, y: 474 },
  ],
};

describe('the prompt iOS asks before a scheme first opens an app', () => {
  it('is answered by its button that opens, the second of two in any language', () => {
    expect(openButton(PROMPT, 'appdyno fixture')).toEqual({ x: 275, y: 474 });
    const tr = {
      ...PROMPT,
      buttons: [
        { label: 'İptal', x: 127, y: 474 },
        { label: 'Aç', x: 275, y: 474 },
      ],
    };
    expect(openButton(tr, 'appdyno fixture')).toEqual({ x: 275, y: 474 });
  });

  it("is not another alert, nor one naming another app: a permission's Allow is never touched", () => {
    const asks = { words: ['“Maps” Would Like to Use Your Location'], buttons: PROMPT.buttons };
    expect(openButton(asks, 'appdyno fixture')).toBeUndefined();
    expect(openButton(PROMPT, 'other app')).toBeUndefined();
    expect(openButton(undefined, 'appdyno fixture')).toBeUndefined();
  });

  it("is not the app's own permission prompt, which names it as well, with a line on why", () => {
    // as the helper read it over the fixture on an iOS 27.2 simulator
    const notifications = {
      words: [
        '“appdyno fixture” Would Like to Send You Notifications',
        'Notifications may include alerts, sounds, and icon badges. These can be configured in Settings.',
      ],
      buttons: [
        { label: 'Don’t Allow', x: 127, y: 518 },
        { label: 'Allow', x: 275, y: 518 },
      ],
    };
    expect(openButton(notifications, 'appdyno fixture')).toBeUndefined();
  });
});

describe("a link in a scheme of the app's own on a simulator", () => {
  const linked = (fronts: (string | undefined)[], schemes = ['appdyno-fixture']) => {
    const front = vi.fn(() => Promise.resolve(fronts.length > 1 ? fronts.shift() : fronts[0]));
    const read = vi.fn(() => Promise.resolve({ refused: 'alert', prompt: PROMPT }));
    const send = vi.fn(() => Promise.resolve(true));
    const direct = { reads: true, front, read, send, close: vi.fn() };
    const d = new IosSimulatorDevice(UDID, quiet(), direct as never);
    Object.assign(d, {
      opener: () => Promise.resolve({ schemes, name: 'appdyno fixture' }),
      keepDump: () => Promise.resolve(undefined),
    });
    return { d, send, read };
  };

  it('answers "Open in …?" and returns once the app is in front, where a cold app was the home screen', async () => {
    const { d, send } = linked([undefined, HOME, HOME, APP]);
    await d.openUrl('appdyno-fixture://open/list', APP);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ kind: 'tap', x: 275, y: 474 });
  });

  it(
    'touches nothing with the app in front already',
    fakeTimed(async () => {
      const { d, send, read } = linked([APP]);
      await d.openUrl('appdyno-fixture://open/list', APP);
      expect(read).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    }),
  );

  it(
    'answers "Open in …?" by the runner where the helper sends no touch',
    fakeTimed(async () => {
      // a simulator whose input service the helper cannot find: "Failed to find service …hid.digitizer"
      const { d, send } = linked([HOME, HOME, APP]);
      send.mockResolvedValue(false);
      const byRunner = vi.fn(() => Promise.resolve({}));
      Object.assign(d, { actByRunner: byRunner, callNow: () => Promise.resolve({}) });
      await d.openUrl('appdyno-fixture://open/list', APP);
      expect(byRunner).toHaveBeenCalledExactlyOnceWith(
        { kind: 'tap', x: 275, y: 474 },
        { settle: false, read: 'none' },
      );
    }),
  );

  it(
    'has the runner read the prompt before it touches it, as unread its touch went to the app under it and XCTest answered Cancel',
    fakeTimed(async () => {
      // the helper read the prompt, so the runner's last read had none: on a turned screen 0 of 4 opened the app
      const { d, send } = linked([HOME, HOME, APP]);
      send.mockResolvedValue(false);
      const asked: string[] = [];
      Object.assign(d, {
        callNow: (method: string) => Promise.resolve(asked.push(method) && {}),
        actByRunner: () => Promise.resolve(asked.push('act') && {}),
      });
      await d.openUrl('appdyno-fixture://open/list', APP);
      expect(asked).toEqual(['tree.get', 'act']);
    }),
  );

  it(
    'says no prompt was answered where no touch of it went through',
    fakeTimed(async () => {
      const { d, send } = linked([HOME, HOME, APP]);
      send.mockResolvedValue(false);
      Object.assign(d, {
        callNow: () => Promise.resolve({}),
        actByRunner: () => Promise.reject(new Error('the runner timed out')),
      });
      expect(await d.openUrl('appdyno-fixture://open/list', APP)).toBeUndefined();
    }),
  );

  it(
    'answers "Open in …?" that comes over the app in front a moment after the link',
    fakeTimed(async () => {
      // the first look came before the prompt: on the simulator it took the front 25 to 35 ms after the link
      const { d, send } = linked([APP, HOME, HOME, APP]);
      await d.openUrl('appdyno-fixture://open/list', APP);
      expect(send).toHaveBeenCalledExactlyOnceWith({ kind: 'tap', x: 275, y: 474 });
    }),
  );
});

describe('a link on a simulator the helper does not read, by the runner', () => {
  /** A read of an iOS 27.2 simulator by the runner, with the alert up. */
  const read = (name: string) =>
    JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', `${name}.json`), 'utf8')) as Tree;
  /** One window of `pkg` with a button of each label. */
  const screen = (pkg: string, ...labels: string[]): Tree => ({
    windows: [{ type: 1, pkg, layer: 0, b: [0, 0, 402, 874], active: true, focused: true }],
    nodes: labels.map((d, i) => ({
      p: -1,
      w: 0,
      c: 'Button',
      d,
      b: [16, 100 + 50 * i, 200, 140 + 50 * i],
      f: 19,
    })),
    truncated: false,
    elapsedMs: 0,
    hash: labels.join(),
  });
  const delayed = screen(APP, 'Back', 'Loaded');
  const late = screen(APP, 'Back', '0 ms', 'Clear');
  /** The reads a link meets: `before` it, then what `after` gives of the taps so far and the time since the link. */
  const linked = (before: Tree, after: (taps: number, ms: number) => Tree) => {
    const direct = { reads: false, front: () => Promise.resolve(undefined), close: vi.fn() };
    const d = new IosSimulatorDevice(UDID, quiet(), direct as never);
    const tap = vi.fn(() => Promise.resolve({}));
    let sent: number | undefined;
    const tree = () => {
      if (sent === undefined) {
        sent = Date.now();
        return Promise.resolve(before);
      }
      return Promise.resolve(after(tap.mock.calls.length, Date.now() - sent));
    };
    Object.assign(d, { target: () => Promise.resolve(), tree, tap });
    vi.spyOn(d.apps, 'listApps').mockResolvedValue([{ id: APP, name: 'appdyno fixture' }]);
    const open = async () => {
      const r = await d.openUrl('appdyno-fixture://open/late', APP);
      return { r, ms: Date.now() - (sent ?? 0) };
    };
    return { open, tap };
  };
  const prompt = read('ios-open-in-prompt');

  it(
    'answers "Open in …?" by the app\'s name, and never its own notification prompt',
    fakeTimed(async () => {
      const asks = linked(delayed, (taps) => (taps ? late : prompt));
      expect((await asks.open()).r).toEqual({ answered: 'appdyno fixture' });
      expect(asks.tap).toHaveBeenCalledExactlyOnceWith({ x: 275, y: 474 }, { settle: {} });
      const permission = linked(delayed, () => read('ios-notification-prompt'));
      await permission.open();
      expect(permission.tap).not.toHaveBeenCalled();
    }),
  );

  it(
    'answers a prompt that comes seconds after the link, and returns with its screen',
    fakeTimed(async () => {
      const slow = linked(delayed, (taps, ms) => (taps ? late : ms < 4_000 ? delayed : prompt));
      expect((await slow.open()).r).toEqual({ answered: 'appdyno fixture' });
      expect(slow.tap).toHaveBeenCalledOnce();
    }),
  );

  it(
    "keeps looking where the prompt's answer left the app's screen as it was, and says it answered",
    fakeTimed(async () => {
      const lost = linked(delayed, (taps) => (taps ? delayed : prompt));
      const { r, ms } = await lost.open();
      expect(r).toEqual({ answered: 'appdyno fixture' });
      expect(ms).toBeGreaterThanOrEqual(10_000);
      expect(lost.tap).toHaveBeenCalledOnce();
    }),
  );

  it(
    "returns once the app's screen moved, with no prompt to wait for, and not before a prompt could come",
    fakeTimed(async () => {
      const taken = linked(delayed, () => late);
      const { r, ms } = await taken.open();
      expect(r).toBeUndefined();
      expect(ms).toBeLessThan(2_000);
      expect(taken.tap).not.toHaveBeenCalled();
      // a screen that moved by itself at once, its prompt half a second after the link
      const early = linked(delayed, (taps, at) => (taps ? late : at < 500 ? late : prompt));
      expect((await early.open()).r).toEqual({ answered: 'appdyno fixture' });
    }),
  );
});

describe('an app launched on a simulator', () => {
  it('is in front once its window has grown to the screen, which the helper reads, not the runner', async () => {
    let growing = 3;
    const read = vi.fn(() =>
      Promise.resolve(
        growing-- > 0 ? { refused: 'window-not-full-screen' } : { tree: { nodes: [] } },
      ),
    );
    const direct = { reads: true, front: () => Promise.resolve(APP), read } as unknown as DirectSim;
    expect(await helperSeesFront(direct, APP, 1_000)).toBe(true);
    expect(read).toHaveBeenCalledTimes(4);
  });
});
