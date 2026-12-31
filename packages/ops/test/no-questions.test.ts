import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppManager } from '@appdyno/core';
import { DeviceError, type Tree, type WireNode } from '@appdyno/protocol';
import { describe, expect, it, vi } from 'vitest';
import { DATA_LOSS, type DataLoss, type Policy } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { servedFolder } from '@appdyno/testing/served-folder.js';
import { middle, onDevice, recorded } from './power-device.js';

// an Xcode project is built on a Mac: this file holds what a Mac does, on any host
asHost('darwin');

const folder = mkdtempSync(join(tmpdir(), 'appdyno-no-questions-'));
const pushed = servedFolder();

/** A server started with nothing said of asking, whose client could ask: a question is a fault, and answered no. */
const asked = (policy: Partial<Policy> = {}, virtual = true) => ({
  virtual,
  policy: { asks: undefined, ...policy } as Partial<Policy>,
  answer: 'decline' as const,
});

const HOME = 'android-system-en';

/** A device whose drivers only write down what they were asked. */
function drivers(device: FakeDevice, grantResets = false) {
  const done: string[] = [];
  const record =
    <T>(what: string, answer?: T) =>
    () => (done.push(what), Promise.resolve(answer));
  Object.assign(device, {
    apps: {
      opener: () => Promise.resolve(undefined),
      links: () => Promise.resolve([{ url: 'dev://', kind: 'scheme' }]),
      grantResets,
      appState: () => Promise.resolve('stopped'),
      uninstall: record('uninstall'),
      clearData: record('clear'),
      replaceData: record('replace'),
      data: {
        prefs: () =>
          Promise.resolve({
            files: [{ name: 'p', prefs: [{ key: 'k', type: 'string', value: 'v' }] }],
            unread: [],
          }),
        setPref: record('prefs'),
      },
      buildAndInstall: record('build', 'dev.built'),
      launchWith: record('launch'),
      permission: (_: string, grant: boolean) => record(grant ? 'grant' : 'revoke')(),
    },
    events: { resetKeychain: record('keychain', 3) },
  });
  return done;
}

/** Each act that loses data: its call, what the driver is asked, and what the answer says of its cost. */
const LOSES: [DataLoss, string, Record<string, unknown>, string, string | undefined][] = [
  [
    'manage_app uninstall',
    'manage_app',
    { action: 'uninstall' },
    'uninstall',
    'uninstalling dev.app cannot be undone: what it kept there goes with it',
  ],
  [
    'manage_app clear',
    'manage_app',
    { action: 'clear' },
    'clear',
    'clearing the data of dev.app cannot be undone',
  ],
  [
    'transfer_files push',
    'transfer_files',
    { action: 'push', path: pushed },
    'replace',
    'replacing the data of dev.app cannot be undone',
  ],
  ['manage_app revoke', 'manage_app', { action: 'revoke', service: 'camera' }, 'revoke', undefined],
  [
    'manage_app grant',
    'manage_app',
    { action: 'grant', service: 'camera' },
    'grant',
    'a grant here resets camera to ask: dev.app asks for it again',
  ],
  [
    'set_device keychain',
    'set_device',
    { name: 'keychain', value: 'reset' },
    'keychain',
    'emptying the keychain cannot be undone',
  ],
  [
    'transfer_files prefs',
    'transfer_files',
    { action: 'prefs', key: 'k', value: null },
    'prefs',
    undefined,
  ],
];

describe('what loses data, with nothing said of asking', () => {
  it('is every act of the table', () => {
    expect(LOSES.map(([act]) => act).sort()).toEqual(Object.keys(DATA_LOSS).sort());
  });

  it.each(LOSES)(
    '%s is done at once on a simulator and on a phone, and its answer says what it cost',
    async (_, tool, args, what, cost) => {
      for (const virtual of [true, false]) {
        const { call, asked: questions, device } = await onDevice(HOME, asked({}, virtual));
        const done = drivers(device, true);
        const r = await call(tool, args);
        expect(r.error, r.text).toBe(false);
        expect(done).toEqual([what]);
        expect(questions).toEqual([]);
        if (cost) expect(r.text.split('\n')).toContain(cost);
      }
    },
  );

  it.each(LOSES)(
    '%s that failed says nothing of what cannot be undone, as nothing was',
    async (_, tool, args, what, cost) => {
      const { call, device } = await onDevice(HOME, asked());
      drivers(device, true);
      const fails = () => Promise.reject(new DeviceError('INTERNAL', `${what} failed`));
      Object.assign(device.apps, { uninstall: fails, clearData: fails, replaceData: fails });
      Object.assign(device.apps, {
        permission: fails,
        data: { ...device.apps.data, setPref: fails },
      });
      Object.assign(device.events, { resetKeychain: fails });
      const r = await call(tool, args);
      expect(r.error, r.text).toBe(true);
      expect(r.text).toContain(`${what} failed`);
      if (cost) expect(r.text).not.toContain(cost);
    },
  );

  it.each([
    ['manage_app', { action: 'uninstall' }],
    ['manage_app', { action: 'clear' }],
    ['transfer_files', { action: 'push', path: pushed }],
  ])('%s %j of an app that is not there says so, and does nothing', async (tool, args) => {
    const { call, device } = await onDevice(HOME, asked());
    const done = drivers(device);
    Object.assign(device.apps, { appState: () => Promise.resolve('not_installed') });
    const r = await call(tool, { ...args, app: 'com.nope' });
    expect(r).toMatchObject({ error: true, code: 'NOT_FOUND' });
    expect(r.text).toBe(
      'NOT_FOUND: com.nope is not installed on emulator-5580\nhint: manage_app list names the installed apps',
    );
    expect(done).toEqual([]);
  });

  it('replaces what an App Group holds, which is no app and so not looked for as one', async () => {
    const { call, device } = await onDevice(HOME, asked());
    const done = drivers(device);
    Object.assign(device.apps, { appState: () => Promise.resolve('not_installed') });
    const r = await call('transfer_files', { action: 'push', path: pushed, app: 'group.dev.app' });
    expect(r.error, r.text).toBe(false);
    expect(done).toEqual(['replace']);
  });

  it.each(LOSES)(
    '%s is refused on a phone with no question where the flag names simulators and emulators alone',
    async (act, tool, args, what) => {
      const phone = await onDevice(HOME, asked({ allowDataLoss: 'virtual' }, false));
      const done = drivers(phone.device, true);
      const r = await phone.call(tool, args);
      expect(r).toMatchObject({ error: true, code: 'POLICY_DENIED' });
      expect(r.text).toContain(`${act} is off on a real phone`);
      expect(r.hint).toContain('--allow-data-loss all');
      expect([done, phone.asked]).toEqual([[], []]);
      const simulator = await onDevice(HOME, asked({ allowDataLoss: 'virtual' }));
      const did = drivers(simulator.device, true);
      expect((await simulator.call(tool, args)).error).toBe(false);
      expect(did).toEqual([what]);
    },
  );

  it('is refused by a locked server, however its policy was made', async () => {
    const { call, device, asked: questions } = await onDevice(HOME, asked({ locked: true }));
    const done = drivers(device);
    const r = await call('manage_app', { action: 'clear' });
    expect(r.code).toBe('POLICY_DENIED');
    expect([done, questions]).toEqual([[], []]);
  });
});

describe('what runs on this Mac, or by itself on the device', () => {
  it("builds a project at once, and says that the project's own scripts ran here", async () => {
    const { call, device, asked: questions } = await onDevice(HOME, asked({ writeDirs: [folder] }));
    const done = drivers(device);
    const r = await call('manage_app', { action: 'build_and_run', path: folder });
    expect(r.error, r.text).toBe(false);
    expect(done).toEqual(['build', 'launch']);
    expect(r.text).toContain("a build runs the project's own scripts on this Mac");
    expect(questions).toEqual([]);
  });

  it('opens a link that acts by itself, and says who took it', async () => {
    const { call, device, asked: questions } = await onDevice(HOME, asked({}, false));
    drivers(device);
    const r = await call('open_link', { url: 'shortcuts://run-shortcut?name=x', read: 'none' });
    expect(r.error, r.text).toBe(false);
    expect(r.text).toContain(
      'dev.app does not say it opens shortcuts: links, so the system takes it',
    );
    expect(device.calls.filter((c) => c.name === 'openUrl')).toHaveLength(1);
    expect(questions).toEqual([]);
  });
});

/** A screen of one window of `pkg`. */
const screen = (pkg: string, nodes: (Partial<WireNode> & { b: WireNode['b'] })[]): Tree => ({
  windows: [{ type: 1, pkg, layer: 0, b: [0, 0, 1080, 2400], active: true, focused: true }],
  nodes: [
    { p: -1, w: 0, c: 'Application', b: [0, 0, 1080, 2400], f: 17 },
    ...nodes.map((n) => ({ p: 0, w: 0, c: 'Button', f: 19, ...n })),
  ],
  truncated: false,
  elapsedMs: 1,
  hash: pkg,
});
const at = (d: string, y: number, more: Partial<WireNode> = {}) => ({
  d,
  b: [16, y, 1000, y + 80] as WireNode['b'],
  ...more,
});

describe('the four acts left to a person', () => {
  const power = recorded('android-power-en');

  it('are refused on a real phone with no question, and nothing is sent', async () => {
    const { call, sent, asked: questions } = await onDevice(power, asked({}, false));
    for (const label of ['Emergency', 'Power off', 'Restart']) {
      const r = await call('tap_screen', middle(power, label));
      expect(r.code, label).toBe('POLICY_DENIED');
      expect(r.text).toContain('is left to a person on a real phone: nothing was done');
      expect(r.hint).toContain('press_key back or home leaves this screen');
      expect(r.hint).toContain('--allow-power');
    }
    const link = await call('open_link', { url: 'tel:112', read: 'none' });
    expect(link.code).toBe('POLICY_DENIED');
    expect([sent(), questions]).toEqual([[], []]);
  });

  it('go as any touch on a simulator or an emulator, which costs no look, and on a phone by --allow-power all', async () => {
    for (const o of [asked(), asked({ allowPower: 'all' }, false)]) {
      const { call, sent, device, asked: questions } = await onDevice(power, o);
      const opener = vi.fn(() => Promise.resolve('com.maker.contacts'));
      device.apps = { opener } as unknown as AppManager;
      const r = await call('tap_screen', middle(power, 'Restart'));
      expect(r.error, r.text).toBe(false);
      expect(sent()).toHaveLength(1);
      expect(opener).not.toHaveBeenCalled();
      expect(questions).toEqual([]);
    }
  });

  it('are refused by a locked server on an emulator too', async () => {
    const { call, sent } = await onDevice(power, asked({ locked: true }));
    const r = await call('tap_screen', middle(power, 'Restart'));
    expect(r.code).toBe('POLICY_DENIED');
    expect(r.text).toContain('--locked');
    expect(sent()).toEqual([]);
  });

  it('hold the call buttons of a contacts or messages app, and nothing else there', async () => {
    const card = screen('com.apple.MobileAddressBook', [
      at('message', 100),
      at('call', 200),
      at('video', 300),
      at('mobile, +90 555 010 20 30', 400, { d: undefined, t: undefined }),
      at('Kate Bell', 500),
      at('Ara', 600, { c: 'SearchField', f: 19 }),
    ]);
    card.nodes.push({
      p: 4,
      w: 0,
      c: 'StaticText',
      b: [16, 400, 1000, 480],
      f: 1,
      t: '+90 555 010 20 30',
    });
    const people = await onDevice(card, asked({}, false));
    const tap = async (y: number) => (await people.call('tap_screen', { x: 200, y: y + 40 })).code;
    expect([await tap(200), await tap(300), await tap(400)]).toEqual(
      Array(3).fill('POLICY_DENIED'),
    );
    expect(people.sent()).toEqual([]);
    expect([await tap(100), await tap(500), await tap(600)]).toEqual(Array(3).fill(undefined));

    // a conversation whose words say to call is opened as any
    const messages = await onDevice(
      screen('com.apple.MobileSMS', [
        at('Kate Bell, call me later, Yesterday', 100),
        at('+90 555 010 20 30, Your code is 123456', 200),
        at('FaceTime Video', 300),
      ]),
      asked({}, false),
    );
    const open = async (y: number) =>
      (await messages.call('tap_screen', { x: 200, y: y + 40 })).code;
    expect([await open(100), await open(200), await open(300)]).toEqual([
      undefined,
      undefined,
      'POLICY_DENIED',
    ]);
  });

  it('are told by its words where an element is pressed by name, which has no look at the screen', async () => {
    const press = vi.fn((name: string) => Promise.resolve({ caption: name }));
    const device = Object.assign(new FakeDevice('00008110-0000000000000000'), {
      virtual: false,
      inspector: { elements: () => Promise.resolve([]), press },
    });
    const { call, asked: questions } = await onDevice(HOME, { ...asked({}, false), device });
    for (const name of ['Power', 'Erase iPhone', 'Call', 'Yeniden Başlat']) {
      const r = await call('inspect_app', { action: 'ax_press', name });
      expect(r.code, name).toBe('POLICY_DENIED');
      expect(r.hint).toContain('tap_element looks at the screen');
    }
    expect(press).not.toHaveBeenCalled();
    expect((await call('inspect_app', { action: 'ax_press', name: 'Add' })).text).toBe(
      'pressed Add',
    );
    expect(questions).toEqual([]);
  });
});
