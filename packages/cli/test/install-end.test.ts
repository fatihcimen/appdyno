import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { asHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it, vi } from 'vitest';
import { CLIENTS, type Client } from '../src/clients.js';
import type { Found } from '../src/install-end.js';
import { install, type InstallOptions } from '../src/install.js';

asHost('darwin');

const SIMULATOR: Found = {
  platform: 'ios',
  serial: '9BE770B3-66F2-43E9-B090-800C3E20E1CD',
  state: 'booted',
  ready: true,
  name: 'iPhone 17 Pro',
};
const EMULATOR: Found = {
  platform: 'android',
  serial: 'emulator-5554',
  state: 'device',
  ready: true,
};

/** One whose entry is all it has, and one with a setting beside the entry. */
const PLAIN = must(
  CLIENTS.find((c) => c.format === 'jsonc' && !c.dock),
  'a plain client',
);
const SET = must(
  CLIENTS.find((c) => c.allows && 'entry' in c.allows && c.format !== 'toml'),
  'a client with a setting in its entry',
);

/** A home with these clients in it, none of which has the entry yet. */
function homeOf(...clients: Client[]) {
  const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
  for (const { files, format } of clients) {
    const file = join(home, must(files[0], 'its file'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, format === 'toml' ? '' : '{}\n');
  }
  return home;
}

/** What `install` said last, from the line that names what it did. */
async function ended(home: string, o: Partial<InstallOptions> = {}) {
  const out: string[] = [];
  await install({ home, env: {}, yes: true, out: (l) => out.push(l), err: () => undefined, ...o });
  const at = out.findIndex((l) => /^(Added to|Changed for|Removed from) /.test(l));
  return at < 0 ? [] : out.slice(at).join('\n').split('\n');
}

/** What a person can ask first, in the words the Mac app has them, each a line to copy. */
const asks = (on: string) => [
  `   On ${on}, open my app, go through its main screens and tell me what breaks.`,
  `   On ${on}, sign in and watch the requests of my app. If one fails, tell me what the server said.`,
  '   Record what you just did as a test, and run it once.',
];

/** For whoever has no app to try it on. */
const SAMPLE =
  '   No app at hand? npx -y appdyno demo installs a small shop with a bug left in, and says what to ask.';

const running =
  (...devices: Found[]) =>
  () =>
    Promise.resolve(devices);

describe('the end of an install', () => {
  it('names the clients to reopen, and what to ask of the device that runs', async () => {
    const home = homeOf(PLAIN, SET);
    expect(await ended(home, { devices: running(SIMULATOR) })).toEqual([
      `Added to ${PLAIN.name} and ${SET.name}.`,
      '1. Quit and reopen them.',
      '2. iPhone 17 Pro is running. Ask:',
      ...asks('iPhone 17 Pro'),
      SAMPLE,
      'See it happen: npx -y appdyno hub',
    ]);
  });

  it('offers the sample app, but not on an iPhone, which takes none, nor beside the app that has it', async () => {
    const iphone = { ...SIMULATOR, serial: '00001234-0123456789ABCDEF', state: 'usb' };
    expect(await ended(homeOf(PLAIN), { devices: running(EMULATOR) })).toContain(SAMPLE);
    expect(await ended(homeOf(PLAIN), { devices: running() })).toContain(SAMPLE);
    expect(await ended(homeOf(PLAIN), { devices: running(iphone) })).not.toContain(SAMPLE);
    const server = {
      command: '/Applications/Appdyno.app/Contents/Resources/bin/appdyno',
      args: [],
    };
    expect(await ended(homeOf(PLAIN), { devices: running(EMULATOR), server })).not.toContain(
      SAMPLE,
    );
  });

  it.each<[string, Found[], string, string]>([
    ['an emulator', [EMULATOR], 'An Android emulator is running', 'the emulator'],
    [
      'an iPhone',
      [
        {
          platform: 'ios',
          serial: '00001234-0123456789ABCDEF',
          state: 'usb',
          ready: true,
          model: 'iPhone',
        },
      ],
      'An iPhone is connected',
      'the iPhone',
    ],
    [
      'an Android phone',
      [{ platform: 'android', serial: 'R5CT1', state: 'device', ready: true }],
      'An Android phone is connected',
      'the phone',
    ],
    [
      'a simulator before a phone',
      [{ platform: 'android', serial: 'R5CT1', state: 'device', ready: true }, SIMULATOR],
      'iPhone 17 Pro is running',
      'iPhone 17 Pro',
    ],
    [
      'one of two emulators, by its serial',
      [EMULATOR, { ...EMULATOR, serial: 'emulator-5556' }],
      'An Android emulator is running',
      'emulator-5554',
    ],
  ])('asks of %s', async (_, devices, runs, on) => {
    const lines = await ended(homeOf(PLAIN), { devices: running(...devices) });
    expect(lines.slice(1, 6)).toEqual(['1. Quit and reopen it.', `2. ${runs}. Ask:`, ...asks(on)]);
  });

  it('says how to start a device where none runs, or none can be listed', async () => {
    const none = [
      "2. No device is running. Start one: `open -a Simulator`, or an emulator in Android Studio's Device Manager. Then ask:",
      ...asks('my device'),
    ];
    const asleep = { ...SIMULATOR, ready: false };
    for (const devices of [running(), running(asleep), () => Promise.reject(new Error('no adb'))])
      expect((await ended(homeOf(PLAIN), { devices })).slice(2, 6)).toEqual(none);
  });

  it('ends the same where the client is to ask before each tool, once it has the entry', async () => {
    const [added, reopen] = await ended(homeOf(PLAIN), { askEachTool: true });
    expect([added, reopen]).toEqual([`Added to ${PLAIN.name}.`, '1. Quit and reopen it.']);
  });

  it("sends the app's own copy to the app", async () => {
    const server = {
      command: '/Applications/Appdyno.app/Contents/Resources/bin/appdyno',
      args: ['mcp'],
    };
    expect((await ended(homeOf(PLAIN), { server })).at(-1)).toBe(
      'See it happen in the Appdyno app.',
    );
  });

  it('names no prompt for a removal or a changed setting, and lists no device for one', async () => {
    const home = homeOf(SET);
    const devices = vi.fn(running(SIMULATOR));
    await ended(home);
    expect(await ended(home, { askEachTool: true, devices })).toEqual([
      `Changed for ${SET.name}. Quit and reopen it.`,
    ]);
    expect(await ended(home, { remove: true, devices })).toEqual([
      `Removed from ${SET.name}. Quit and reopen it.`,
    ]);
    expect(await ended(home, { dryRun: true, devices })).toEqual([]);
    expect(devices).not.toHaveBeenCalled();
  });
});
