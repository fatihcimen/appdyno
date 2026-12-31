import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { asHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it, vi } from 'vitest';
import { CLIENTS } from '../src/clients.js';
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

/** A home with these clients in it, none of which has the entry yet. */
function homeOf(...names: string[]) {
  const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
  for (const name of names) {
    const { files, format } = must(
      CLIENTS.find((c) => c.name === name),
      name,
    );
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

const running =
  (...devices: Found[]) =>
  () =>
    Promise.resolve(devices);

describe('the end of an install', () => {
  it('names the clients to reopen, and what to ask of the device that runs', async () => {
    const home = homeOf('Cursor', 'Gemini CLI');
    expect(await ended(home, { devices: running(SIMULATOR) })).toEqual([
      'Added to Cursor and Gemini CLI.',
      '1. Quit and reopen them.',
      '2. iPhone 17 Pro is running. Ask:',
      '   Open Settings on the simulator and tell me its iOS version.',
      'See it happen: npx -y appdyno hub',
    ]);
  });

  it.each<[string, Found[], string, string]>([
    [
      'an emulator',
      [EMULATOR],
      'An Android emulator is running',
      'the emulator and tell me its Android version',
    ],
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
      'the iPhone and tell me its iOS version',
    ],
    [
      'an Android phone',
      [{ platform: 'android', serial: 'R5CT1', state: 'device', ready: true }],
      'An Android phone is connected',
      'the phone and tell me its Android version',
    ],
    [
      'a simulator before a phone',
      [{ platform: 'android', serial: 'R5CT1', state: 'device', ready: true }, SIMULATOR],
      'iPhone 17 Pro is running',
      'the simulator and tell me its iOS version',
    ],
    [
      'one of two simulators, by its name',
      [SIMULATOR, { ...SIMULATOR, serial: '9BE770B3-66F2-43E9-B090-800C3E20E1CE', name: 'iPad' }],
      'iPhone 17 Pro is running',
      'iPhone 17 Pro and tell me its iOS version',
    ],
  ])('asks of %s', async (_, devices, runs, asks) => {
    const lines = await ended(homeOf('Cursor'), { devices: running(...devices) });
    expect(lines.slice(1, 4)).toEqual([
      '1. Quit and reopen it.',
      `2. ${runs}. Ask:`,
      `   Open Settings on ${asks}.`,
    ]);
  });

  it('says how to start a device where none runs, or none can be listed', async () => {
    const none = [
      "2. No device is running. Start one: `open -a Simulator`, or an emulator in Android Studio's Device Manager. Then ask:",
      '   Open Settings on the device and tell me its iOS or Android version.',
    ];
    const asleep = { ...SIMULATOR, ready: false };
    for (const devices of [running(), running(asleep), () => Promise.reject(new Error('no adb'))])
      expect((await ended(homeOf('Cursor'), { devices })).slice(2, 4)).toEqual(none);
  });

  it('ends the same where the client is to ask before each tool, once it has the entry', async () => {
    const [added, reopen] = await ended(homeOf('Cursor'), { askEachTool: true });
    expect([added, reopen]).toEqual(['Added to Cursor.', '1. Quit and reopen it.']);
  });

  it("sends the app's own copy to the app", async () => {
    const server = {
      command: '/Applications/Appdyno.app/Contents/Resources/bin/appdyno',
      args: ['mcp'],
    };
    expect((await ended(homeOf('Cursor'), { server })).at(-1)).toBe(
      'See it happen in the Appdyno app.',
    );
  });

  it('names no prompt for a removal or a changed setting, and lists no device for one', async () => {
    const home = homeOf('Gemini CLI');
    const devices = vi.fn(running(SIMULATOR));
    await ended(home);
    expect(await ended(home, { askEachTool: true, devices })).toEqual([
      'Changed for Gemini CLI. Quit and reopen it.',
    ]);
    expect(await ended(home, { remove: true, devices })).toEqual([
      'Removed from Gemini CLI. Quit and reopen it.',
    ]);
    expect(await ended(home, { dryRun: true, devices })).toEqual([]);
    expect(devices).not.toHaveBeenCalled();
  });
});
