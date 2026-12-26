import { iosScreen } from '@appdyno/driver-apple';
import type { Tree, WireNode, WireWindow } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { tree, type Node } from '@appdyno/testing/fake-screens.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

const FIELD: Node = {
  c: 'android.widget.EditText',
  id: 'dev.app:id/url_input',
  h: 'URL',
  b: [40, 200, 1040, 330],
  f: 1 | 4 | 16 | 128,
};
/** What an app drawn edge to edge, as Android 15 has every app drawn, puts under the status bar and the navigation bar. */
const UNDER_STATUS: Node = {
  c: 'android.widget.Button',
  id: 'dev.app:id/menu',
  t: 'Menu',
  b: [40, 30, 300, 110],
  f: 19,
};
const UNDER_NAV: Node = {
  c: 'android.widget.Button',
  id: 'dev.app:id/next',
  t: 'Next',
  b: [40, 2290, 1040, 2390],
  f: 19,
};

const SYSTEM_UI = 'com.android.systemui';
const systemWindow = (layer: number, b: WireWindow['b']): WireWindow => ({
  type: 3,
  pkg: SYSTEM_UI,
  layer,
  b,
  active: false,
  focused: false,
});
const STATUS_BAR = systemWindow(2, [0, 0, 1080, 128]);
const NAV_BAR = systemWindow(2, [0, 2274, 1080, 2400]);
/**
 * The notification shade's window as it shows a heads-up banner of Messages over the app, at the banner's place alone,
 * as an Android 37 emulator read it.
 */
const BANNER = systemWindow(3, [42, 0, 1038, 443]);
/** How long a touch waits for such a window to go. */
const WAIT_MS = 8_000;

/** `window` added to `t`, its views the System UI's by `ids` inside one another, and `said` in the last. */
function add(t: Tree, window: WireWindow, ids: string[], said?: string) {
  const w = t.windows.push(window) - 1;
  for (const [i, id] of ids.entries()) {
    const p = i === 0 ? -1 : t.nodes.length - 1;
    t.nodes.push({
      p,
      w,
      c: 'android.widget.FrameLayout',
      id: `${SYSTEM_UI}:id/${id}`,
      b: window.b,
      f: 17,
    });
  }
  if (said) {
    const words: WireNode = {
      p: t.nodes.length - 1,
      w,
      c: 'android.widget.TextView',
      t: said,
      b: window.b,
      f: 17,
    };
    t.nodes.push(words);
  }
}

/** The app's `nodes` under its bars, and a heads-up banner over them for the first `shown` reads of the screen. */
class Bannered extends FakeDevice {
  reads = 0;
  constructor(
    private readonly nodes: Node[],
    private readonly shown: number,
  ) {
    super();
  }
  override tree() {
    this.reads++;
    return super.tree();
  }
  override current(): Tree {
    const t = tree(this.nodes);
    add(t, STATUS_BAR, ['status_bar_container', 'status_bar']);
    add(t, NAV_BAR, ['navigation_bar_frame']);
    if (this.reads <= this.shown) {
      add(
        t,
        BANNER,
        ['legacy_window_root', 'notification_panel', 'notification_stack_scroller', 'qs_frame'],
        '41 new messages',
      );
      t.hash = `${t.hash}+banner`;
    }
    return t;
  }
}

/** The same call on `nodes` with no system window anywhere: what a touch takes with nothing to wait for. */
const alone = (nodes: Node[], name: 'type_text' | 'tap_screen', id: string) => {
  const plain = new FakeDevice();
  plain.fixture = tree(nodes);
  return made(plain, name, id);
};

/** What a call on the element of `id` did on `device`, and how long it took on the fake clock. */
async function made(device: FakeDevice, name: 'type_text' | 'tap_screen', id = 'url_input') {
  const { call } = await connect(device);
  const from = Date.now();
  const r = await call(name, {
    selector: { id },
    ...(name === 'type_text' && { text: 'http://10.0.2.2/plain', replace: true }),
    read: 'none',
  });
  const touched = device.calls.filter(
    (c) =>
      c.name === 'typeText' || (c.name === 'act' && (c.args[0] as { kind: string }).kind === 'tap'),
  );
  return {
    r,
    ms: Date.now() - from,
    touched,
    reads: device.calls.filter((c) => c.name === 'tree').length,
  };
}

/** A refusal of `name` for a banner that stood over its element: nothing sent, after one wait. */
async function refused(device: FakeDevice, name: 'type_text' | 'tap_screen', id?: string) {
  const { r, ms, touched } = await made(device, name, id);
  expect(r.error).toBe(true);
  expect(r.text).toMatch(
    new RegExp(
      `^STALE: ${name === 'type_text' ? 'typing' : 'a touch'} at \\d+,\\d+ would land on a system window of com\\.android\\.systemui \\(a banner, a panel or a dialog\\) at 42,0 to 1038,443, over @\\w+ .*which stood there for 8 s: no touch was sent`,
    ),
  );
  expect(r.text).toContain('read the screen and try again');
  // said once, as the refusal's own words
  expect(r.text.match(/no touch was sent/g)).toHaveLength(1);
  expect(touched).toEqual([]);
  // nothing at all: no key that closes a keyboard, and one wait alone
  expect(device.calls.filter((c) => c.name === 'act' || c.name === 'key')).toEqual([]);
  expect(ms).toBeGreaterThanOrEqual(WAIT_MS);
  expect(ms).toBeLessThan(2 * WAIT_MS);
}

describe('a touch aimed at an element under a system window', () => {
  it(
    'waits for a heads-up banner over the field to go, and types once it has',
    fakeTimed(async () => {
      const quick = await alone([FIELD], 'type_text', 'url_input');
      const device = new Bannered([FIELD], 3);
      const { r, ms, touched, reads } = await made(device, 'type_text');
      expect(r.error ? r.text : '').toBe('');
      expect(device.typed).toEqual(['http://10.0.2.2/plain']);
      expect(touched).toHaveLength(1);
      // the banner stood for three reads: the touch went after reads of the screen it was gone from, inside the wait
      expect(reads).toBeGreaterThan(quick.reads);
      expect(ms).toBeGreaterThan(quick.ms);
      expect(ms - quick.ms).toBeLessThan(WAIT_MS);
    }),
  );

  it(
    'refuses a typing and a touch that the banner still covers after 8 s, and sends neither',
    fakeTimed(async () => {
      for (const name of ['type_text', 'tap_screen'] as const)
        await refused(new Bannered([FIELD], Number.POSITIVE_INFINITY), name);
    }),
  );

  it(
    'takes no wait and no read more where nothing covers the element, the bars beside it',
    fakeTimed(async () => {
      const quick = await alone([FIELD], 'type_text', 'url_input');
      const device = new Bannered([FIELD], 0);
      const { r, ms, reads } = await made(device, 'type_text');
      expect(r.error ? r.text : '').toBe('');
      expect(device.typed).toEqual(['http://10.0.2.2/plain']);
      expect(reads).toBe(quick.reads);
      expect(ms).toBe(quick.ms);
    }),
  );

  it(
    'taps a button an edge-to-edge app draws under the status bar or the navigation bar with no wait',
    fakeTimed(async () => {
      for (const [button, id] of [
        [UNDER_STATUS, 'menu'],
        [UNDER_NAV, 'next'],
      ] as const) {
        const quick = await alone([FIELD, button], 'tap_screen', id);
        const device = new Bannered([FIELD, button], 0);
        const { r, ms, touched, reads } = await made(device, 'tap_screen', id);
        expect(r.error ? r.text : '').toBe('');
        expect(touched).toHaveLength(1);
        expect(reads).toBe(quick.reads);
        expect(ms).toBe(quick.ms);
      }
    }),
  );

  it(
    'still waits for a heads-up banner over a button under the status bar, and refuses it there',
    fakeTimed(async () => {
      await refused(
        new Bannered([FIELD, UNDER_STATUS], Number.POSITIVE_INFINITY),
        'tap_screen',
        'menu',
      );
    }),
  );
});

/**
 * A simulator's app with a button where the status bar is, and with `bar` the home screen app's status bar read as a
 * window over it, as a runner that read it would give it.
 */
class StatusBarOver extends FakeDevice {
  constructor(bar: boolean) {
    super('DC5E9228-0F8D-44E1-9657-97880485E857');
    Object.defineProperty(this, 'platform', { value: 'ios' });
    Object.defineProperty(this, 'platformScreen', { value: iosScreen });
    this.hello = {
      ...this.hello,
      platform: 'ios',
      screen: { w: 402, h: 874, density: 3, rotation: 0 },
    };
    delete this.hello.sdk;
    const app: Tree = {
      windows: [
        { type: 1, pkg: 'dev.app', layer: 0, b: [0, 0, 402, 874], active: true, focused: true },
      ],
      nodes: [
        { p: -1, w: 0, c: 'Application', t: 'App', b: [0, 0, 402, 874], f: 17 },
        { p: 0, w: 0, c: 'Button', id: 'menu', d: 'Menu', b: [16, 10, 120, 44], f: 19 },
      ],
      truncated: false,
      elapsedMs: 3,
      hash: 'ios-status-bar',
    };
    if (bar) {
      app.windows.push({
        type: 3,
        pkg: 'com.apple.springboard',
        layer: 1,
        b: [0, 0, 402, 54],
        active: false,
        focused: false,
      });
      app.nodes.push(
        { p: -1, w: 1, c: 'StatusBar', b: [0, 0, 402, 54], f: 1 },
        { p: 2, w: 1, c: 'StaticText', t: '9:41', b: [40, 14, 90, 40], f: 1 },
      );
    }
    this.fixture = app;
  }
}

describe('a touch on iOS', () => {
  it(
    'is not held by a status bar over its point',
    fakeTimed(async () => {
      const quick = await made(new StatusBarOver(false), 'tap_screen', 'menu');
      const { r, ms, touched, reads } = await made(new StatusBarOver(true), 'tap_screen', 'menu');
      expect(r.error ? r.text : '').toBe('');
      expect(touched).toHaveLength(1);
      expect(reads).toBe(quick.reads);
      expect(ms).toBe(quick.ms);
    }),
  );
});
