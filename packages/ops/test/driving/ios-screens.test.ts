import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iosScreen } from '@appdyno/driver-apple';
import type { ActParams, Tree } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { connect } from './shared.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-driving-')));
});

/** A screen of the fixture app read on an iPhone 17 simulator with iOS 27.2. */
const recorded = (name: string) =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, `../../../driver-apple/test/fixtures/ios-screens/${name}.json`),
      'utf8',
    ),
  ) as Tree;

const APP = { defaults: { app: 'dev.appdyno.fixture' } };

/** iOS's notifications prompt over the fixture, as the runner reads it: the app's window, and the alert's. */
const prompt = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../driver-apple/test/fixtures/ios-notification-prompt.json'),
    'utf8',
  ),
) as Tree;

/** The form with its keyboard: the app's first window, its own, and two more the keyboard's. */
const keyboardUp = recorded('form-letters-keyboard');

/** The same form with no keyboard and no field focused: the keyboard's windows left out. */
function keyboardDown(t: Tree): Tree {
  const gone = new Set<number>();
  t.nodes.forEach((n, i) => {
    if ((n.c === 'Window' && i > 1) || gone.has(n.p)) gone.add(i);
  });
  const at = new Map<number, number>();
  const nodes = t.nodes.flatMap((n, i) => {
    if (gone.has(i)) return [];
    at.set(i, at.size);
    return [{ ...n, p: n.p < 0 ? n.p : (at.get(n.p) ?? -1), f: n.c === 'TextField' ? 149 : n.f }];
  });
  return { ...t, nodes, hash: `${t.hash}-down` };
}

/** The fixture app on an iOS simulator, showing recorded trees: a tap on a field brings the keyboard up. */
class Simulator extends FakeDevice {
  constructor(public fixture: Tree) {
    super('DC5E9228-0F8D-44E1-9657-97880485E857');
    Object.defineProperty(this, 'platform', { value: 'ios' });
    Object.defineProperty(this, 'platformScreen', { value: iosScreen });
    this.hello = {
      ...this.hello,
      platform: 'ios',
      osVersion: '27.2',
      model: 'iPhone 17',
      screen: { w: 402, h: 874, density: 3, rotation: 0 },
    };
    delete this.hello.sdk;
  }
  override act(action: ActParams, opts: Parameters<FakeDevice['act']>[1] = {}) {
    if (action.kind === 'tap' && action.y > 160 && action.y < 200) this.fixture = keyboardUp;
    return super.act(action, opts);
  }
}

describe('an iOS screen', () => {
  it('lists the keyboard as one element, and no key, prediction or bar of it', async () => {
    const { call } = await connect(new Simulator(keyboardUp), APP);
    const r = await call('read_screen');
    // the keys from 590 to 816, and the globe and dictation under them to the screen's bottom
    expect(r.text).toContain('@keyboard keyboard "" 201,732');
    expect(r.text).not.toMatch(/"q"|"return"|inputView|Typing Predictions|Dictate|Next keyboard/);
    expect(r.data.elements).toBe(10);
  });

  it('lists no keyboard that has slid below the screen as it closes', async () => {
    const closing = structuredClone(keyboardUp);
    for (const n of closing.nodes) if (n.c === 'Keyboard') n.b = [0, 900, 402, 1126];
    const { call } = await connect(new Simulator(closing), APP);
    expect((await call('read_screen')).text).not.toContain('@keyboard');
  });

  it('says a tap that opened the keyboard changed the screen, by one line', async () => {
    const d = new Simulator(keyboardDown(keyboardUp));
    const { call } = await connect(d, APP);
    const name = /(@\w+) "Your name"/.exec((await call('read_screen')).text)?.[1];
    const r = await call('tap_screen', { ref: name });
    expect(r.data.changed).toBe(true);
    expect(r.text).not.toContain('no change seen');
    expect(r.text).toContain('\n+ @keyboard keyboard "" 201,732');
    expect(r.text.split('\n').filter((l) => l.startsWith('+ '))).toHaveLength(1);
  });

  it('refuses a touch on the keyboard, saying what types and what closes it', async () => {
    const d = new Simulator(keyboardUp);
    const { call } = await connect(d, APP);
    await call('read_screen');
    for (const args of [{ ref: '@keyboard' }, { selector: { role: 'keyboard' } }]) {
      const r = await call('tap_screen', args);
      expect(r.data.code).toBe('INVALID_ARGUMENT');
      expect(r.text).toContain('type_text types, press_key enter presses its return key');
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
  });

  it("answers a system alert, by alert or by a tap on it, with the app's screen, not the home screen's card of it while the app comes back", async () => {
    const app: Tree = {
      ...prompt,
      windows: prompt.windows.slice(0, 1),
      nodes: prompt.nodes.filter((n) => n.w === 0),
      hash: 'app',
    };
    // as the runner read it after "Allow", 5 of 5: the home screen app in front, showing the app's card alone
    const card: Tree = {
      windows: [
        {
          type: 1,
          pkg: 'com.apple.springboard',
          layer: 0,
          b: [0, 0, 402, 874],
          active: true,
          focused: true,
        },
      ],
      nodes: [
        { p: -1, w: 0, c: 'Other', id: 'AppSwitcherContentView', b: [0, 0, 402, 874], f: 17 },
        { p: 0, w: 0, c: 'StaticText', d: 'appdyno fixture', b: [150, 427, 252, 447], f: 17 },
      ],
      truncated: false,
      elapsedMs: 5,
      hash: 'card',
    };
    // and as a runner told no app reads it: the home screen app's alone, the selected app running under it
    const alone: Tree = {
      ...prompt,
      windows: prompt.windows.map((w, i) => (i ? w : { ...w, pkg: 'com.apple.springboard' })),
    };
    // by alert, and by a plain tap on its Allow (3 of 3 answered with the card, on an iPad and an iPhone)
    const answers = [
      ['answer_alert', { answer: 'Allow' }, 'answered the system alert: "Allow"'],
      ['tap_screen', { x: 275, y: 518 }, 'tapped 275,518'],
    ] as const;
    for (const before of [prompt, alone])
      for (const [tool, args, said] of answers) {
        const d = new Simulator(before);
        const act = d.act.bind(d);
        d.act = (action, opts) => {
          d.fixture = card;
          return act(action, opts);
        };
        const tree = d.tree.bind(d);
        let cards = 0;
        d.tree = () => {
          if (d.fixture === card && ++cards > 2) d.fixture = app;
          return tree();
        };
        const { call } = await connect(d, APP);
        const r = await call(tool, { ...args, read: 'full' });
        expect(r.text).toContain(`${said}\nforeground: dev.appdyno.fixture`);
        expect(r.text).not.toMatch(/WARNING|AppSwitcherContentView/);
      }
  });

  it('sends nothing under a system alert, by any tool, step or key, and names the alert; a touch on it, and home, go', async () => {
    const d = new Simulator(prompt);
    const { call } = await connect(d, APP);
    const under = { selector: { text: 'Allow notifications' } };
    for (const [tool, args] of [
      ['tap_screen', under],
      ['tap_screen', { ...under, count: 2 }],
      ['tap_screen', { ...under, holdMs: 800 }],
      ['tap_screen', { x: 200, y: 700 }],
      ['swipe_screen', { direction: 'up', x: 200, y: 700 }],
      ['type_text', { text: 'x', ...under }],
      ['press_key', { key: 'enter' }],
      ['press_key', { key: 'escape' }],
      ['run_steps', { steps: [{ tool: 'tap_screen', ...under }] }],
    ] as const) {
      const r = await call(tool, args);
      expect(r.data.code, `${tool} ${JSON.stringify(args)}`).toBe('NOT_FOUND');
      expect(r.text).toContain(
        'would reach a system alert, not the app, so nothing was sent: the system asks: “appdyno fixture” Would Like to Send You Notifications',
      );
      expect(r.text).toContain('(Don’t Allow, Allow): answer it with answer_alert');
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
    expect(d.typed).toEqual([]);
    // Allow by its place on the alert, and home, which reaches no alert
    expect((await call('tap_screen', { x: 275, y: 518 })).error).toBe(false);
    expect((await call('press_key', { key: 'home' })).error).toBe(false);
    expect(d.calls.filter((c) => c.name === 'act').map((c) => c.args[0])).toEqual([
      { kind: 'tap', x: 275, y: 518 },
      { kind: 'key', key: 'home' },
    ]);
  });

  it("refuses an app's element whose middle lies under the alert's button, and lets that button go by its ref", async () => {
    // the app's row where the alert's Don't Allow is drawn over it
    const row = { p: 14, w: 0, c: 'Button', d: 'Products', b: [57, 494, 197, 542], f: 19 };
    const d = new Simulator({ ...prompt, nodes: [...prompt.nodes, row] as Tree['nodes'] });
    const { call } = await connect(d, APP);
    for (const r of [
      await call('tap_screen', { selector: { text: 'Products' } }),
      await call('type_text', { text: 'x', selector: { text: 'Products' } }),
    ]) {
      expect(r.data.code).toBe('NOT_FOUND');
      expect(r.text).toContain('would reach a system alert, not the app, so nothing was sent');
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
    expect(d.typed).toEqual([]);
    expect((await call('tap_screen', { selector: { text: 'Don’t Allow' } })).error).toBe(false);
    expect(d.calls.filter((c) => c.name === 'act').map((c) => c.args[0])).toEqual([
      { kind: 'tap', x: 127, y: 518 },
    ]);
  });

  it('answers an alert the home screen app shows alone, the app under it gone, and still sends nothing off it', async () => {
    const d = new Simulator(recorded('location-prompt-home'));
    const { call } = await connect(d, APP);
    for (const r of [
      await call('tap_screen', { x: 200, y: 700 }),
      await call('press_key', { key: 'enter' }),
    ]) {
      expect(r.data.code).toBe('NOT_FOUND');
      expect(r.text).toContain(
        'would reach a system alert, not the app, so nothing was sent: the system asks: Allow “appdyno fixture” to use your location?',
      );
    }
    expect(d.calls.filter((c) => c.name === 'act')).toEqual([]);
    const r = await call('answer_alert', { answer: 'deny' });
    expect(r.text).toContain('answered the system alert: "Don’t Allow"');
    expect((await call('tap_screen', { x: 201, y: 442 })).error).toBe(false);
    expect(d.calls.filter((c) => c.name === 'act').map((c) => c.args[0])).toEqual([
      { kind: 'tap', x: 201, y: 554 },
      { kind: 'tap', x: 201, y: 442 },
    ]);
    // an app's own alert under the system's, in the app's window, is no place on the system's
    const own = { p: 14, w: 0, c: 'Alert', d: 'Sure?', b: [0, 600, 402, 800], f: 17 };
    const under = new Simulator({ ...prompt, nodes: [...prompt.nodes, own] as Tree['nodes'] });
    const refused = await (await connect(under, APP)).call('tap_screen', { x: 200, y: 700 });
    expect(refused.data.code).toBe('NOT_FOUND');
  });

  it('refuses typing with no field focused and no keyboard, before any key is sent', async () => {
    const d = new Simulator(keyboardDown(keyboardUp));
    const { call } = await connect(d, APP);
    const r = await call('type_text', { text: 'hello' });
    expect(r.data.code).toBe('NO_FOCUS');
    expect(r.data.dispatched).toBe(false);
    expect(r.text).toContain('tap the field first (or give type_text a ref)');
    expect(d.typed).toEqual([]);
    d.fixture = keyboardUp;
    // focused by the app since the last read: read again before it is refused
    expect((await call('type_text', { text: 'hello' })).error).toBe(false);
    expect(d.typed).toEqual(['hello']);
  });

  it('leaves out what lies under the status bar or the navigation bar, as a touch there scrolls the list to its top', async () => {
    const d = new Simulator(recorded('list-under-status-bar'));
    const { call } = await connect(d, APP);
    const r = await call('read_screen');
    // the row at -24 to 41 is under the status bar, and the one at 41 to 105 under the navigation bar, at 62 to 116
    expect(r.text).not.toMatch(/Product 3[34]/);
    expect(r.text).toContain('"Product 35 In basket: 0 Add" 137');
    expect(r.text).toContain('@v181 button "Back" 38,84');
    // the first Add is the first a touch reaches
    expect((await call('read_screen', { selector: { text: 'Add', index: 0 } })).text).toMatch(
      /^@\w+ button "Add" 339,137 /,
    );
    expect((await call('tap_screen', { selector: { text: 'Add', index: 0 } })).error).toBe(false);
    expect(d.calls.filter((c) => c.name === 'act').map((c) => c.args[0])).toEqual([
      expect.objectContaining({ kind: 'tap', x: 339, y: 137 }),
    ]);
  });

  it("touches a switch row on its own switch, as SwiftUI's Toggle takes no touch on its label", async () => {
    // Ice Cubes' Display Settings, as a simulator read it: the row's switch, and its control named by its value
    const toggle: Tree = {
      windows: [
        {
          type: 1,
          pkg: APP.defaults.app,
          layer: 0,
          b: [0, 0, 402, 874],
          active: true,
          focused: true,
        },
      ],
      nodes: [
        { p: -1, w: 0, c: 'Application', b: [0, 0, 402, 874], f: 17 },
        { p: 0, w: 0, c: 'Window', b: [0, 0, 402, 874], f: 17 },
        { p: 1, w: 0, c: 'Switch', d: 'Match System', t: '1', b: [16, 415, 386, 467], f: 51 },
        { p: 2, w: 0, c: 'Switch', d: '1', t: '1', b: [310, 427, 373, 455], f: 51 },
      ],
      truncated: false,
      elapsedMs: 3,
      hash: 'toggle',
    };
    const d = new Simulator(toggle);
    const { call } = await connect(d, APP);
    const r = await call('tap_screen', { selector: { text: 'Match System', role: 'switch' } });
    expect(r.done).toMatch(/^tapped @\w+ "Match System" by its own switch @\w+ "1"$/);
    expect(d.calls.filter((c) => c.name === 'act').map((c) => c.args[0])).toEqual([
      expect.objectContaining({ kind: 'tap', x: 342, y: 441 }),
    ]);
  });
});

describe('a sheet over an iOS app', () => {
  it('is said in a read as what hides the app under it, and a pad of keys is not', async () => {
    const read = async (tree: Tree) => {
      const { call } = await connect(new Simulator(tree), APP);
      return (await call('read_screen')).text;
    };
    expect(await read(recorded('sheet'))).toContain(
      '\na sheet is open over the app: "Choose a plan"; what is under it is not listed until it closes',
    );
    expect(await read(recorded('number-pad-popover-landscape'))).not.toContain('not listed');
    expect(await read(keyboardUp)).not.toContain('not listed');
  });

  it(
    'is said first where a touch finds no target, as a read lists nothing of the app under it',
    fakeTimed(async () => {
      const { call } = await connect(new Simulator(recorded('sheet')), APP);
      const r = await call('tap_screen', { selector: { id: 'next_button' }, read: 'none' });
      expect(r.text).toContain(
        'NOT_FOUND: a sheet is open over the app: "Choose a plan"; close it (swipe it down, or a tap outside) or act in it; no element matches id="next_button" after 1500 ms',
      );
    }),
  );
});
