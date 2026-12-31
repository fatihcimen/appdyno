import { execFileSync, spawn } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const mac = join(import.meta.dirname, '../../../mac');
let dir: string;
let menu: string;

/** What the stand-in of the command line was asked, a line each. */
const asked = () => readFileSync(join(dir, 'asked'), 'utf8').split('\n').filter(Boolean);
const lists = (devices: object[], more: object = {}) =>
  writeFileSync(
    join(dir, 'list.json'),
    JSON.stringify({ devices, handoff: join(dir, 'handoff'), ...more }),
  );
/** The menu's items as `--menu` prints them, a tab before what stands at an item's right. */
const items = (language: string) =>
  execFileSync(menu, ['--menu', '-AppleLanguages', `(${language})`], { encoding: 'utf8' })
    .trim()
    .split('\n');

const agent = { by: 'appdyno mcp', client: 'Acme Agent' };

// the app's own process is a Mac's alone, and built here by itself, beside a stand-in of the command line it asks
describe.runIf(hostCan('window'))("the app's item in the menu bar", () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'appdyno-menu-bar-'));
    menu = join(dir, 'Appdyno');
    mkdirSync(join(dir, 'bin'));
    mkdirSync(join(dir, 'handoff'));
    const command = join(dir, 'bin/appdyno');
    writeFileSync(
      command,
      `#!/bin/sh\necho "$*" >> '${dir}/asked'\n[ ! -e '${dir}/slow' ] || sleep 2\n[ "$2" != --json ] || cat '${dir}/list.json'\n`,
    );
    chmodSync(command, 0o755);
    const sources = [
      ...readdirSync(join(mac, 'App'))
        .filter((f) => f.endsWith('.m'))
        .map((f) => join(mac, 'App', f)),
      ...readdirSync(join(mac, 'Viewer'))
        .filter((f) => /^(Words\w*|Updates|Defaults)\.m$/.test(f))
        .map((f) => join(mac, 'Viewer', f)),
    ];
    const flags = ['-fobjc-arc', '-O0', '-mmacosx-version-min=13.5', '-framework', 'AppKit'];
    execFileSync('xcrun', ['clang', ...flags, '-o', menu, ...sources]);
  }, 180_000);
  beforeEach(() => writeFileSync(join(dir, 'asked'), ''));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('lists who needs the person first, then whose each device is, and hands back the one they have', () => {
    lists([
      { serial: 'SIM', name: 'iPhone 17 Pro', kind: 'simulator', held: agent },
      { serial: 'R58M', name: 'My Galaxy', kind: 'phone', link: 'USB', taken: true, held: agent },
      { serial: 'P', name: 'iPhone 15', kind: 'phone', need: 'The device does not trust this Mac' },
      {
        serial: 'emulator-5554',
        name: 'Pixel_9',
        kind: 'emulator',
        asks: { reason: 'Sign in with the test account, then go on', client: 'Acme Agent' },
        held: agent,
      },
      { serial: 'Q', name: 'Galaxy S25', kind: 'phone', link: 'Wi-Fi' },
      { serial: 'T', name: 'Pixel_8', kind: 'emulator', held: { by: 'appdyno test' } },
      { serial: 'U', name: 'iPad', kind: 'simulator', held: { by: 'appdyno mcp' } },
      { serial: 'V', name: 'iPhone SE', kind: 'simulator' },
    ]);
    const english = items('en');
    // what stands at the right is the system's to draw from macOS 14, and before it follows the name
    const at = (name: string, state: string) =>
      expect.stringMatching(new RegExp(`^${name}(\t| · )${state}$`)) as string;
    expect(english.slice(english.indexOf('Open Appdyno'))).toEqual([
      'Open Appdyno',
      'Needs You',
      at('Pixel_9', 'Sign in with the test account, then…'),
      at('iPhone 15', 'The device does not trust this Mac'),
      'Devices',
      at('iPhone 17 Pro', 'Acme Agent'),
      at('My Galaxy', 'You have it'),
      at('Galaxy S25', 'Wi-Fi'),
      at('Pixel_8', 'appdyno test'),
      at('iPad', 'An agent'),
      'iPhone SE',
      'Hand Back My Galaxy',
      'Check for Updates…',
      'Settings…',
      'Quit Appdyno',
    ]);
    const turkish = items('tr');
    expect(turkish).toEqual(
      expect.arrayContaining([
        "Appdyno'yu Aç",
        'Sizi Bekleyenler',
        at('iPhone 15', "Cihaz bu Mac'e güvenmiyor"),
        'Cihazlar',
        at('My Galaxy', 'Sizde'),
        at('iPad', 'Bir ajan'),
        'My Galaxy Cihazını Geri Ver',
      ]),
    );
  });

  it('says that none is there, and what could not be listed, with no act of setup', () => {
    lists([]);
    const none = items('en');
    expect(none.slice(none.indexOf('Open Appdyno'))).toEqual([
      'Open Appdyno',
      'No devices',
      'Check for Updates…',
      'Settings…',
      'Quit Appdyno',
    ]);
    lists([], { failed: [{ said: 'Simulators could not be listed', fix: 'open Xcode once' }] });
    expect(items('en')).toContain('Simulators could not be listed');
  });

  it('looks at the devices as a request is put in its folder, with the menu closed, and not before', async () => {
    lists([]);
    const looks = () => asked().filter((l) => l === 'devices --json').length;
    const child = spawn(menu, ['--behind'], { stdio: 'ignore' });
    const until = async (n: number) => {
      const end = Date.now() + 20_000;
      while (looks() < n && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
      return looks();
    };
    try {
      expect(await until(1)).toBe(1);
      // it watches from the answer of that look on
      await new Promise((r) => setTimeout(r, 2_000));
      expect(looks()).toBe(1);
      // the two files of one request come together, and lead to one look
      writeFileSync(join(dir, 'handoff/A.json'), '{}');
      writeFileSync(join(dir, 'handoff/A.json.done'), '{}');
      expect(await until(2)).toBe(2);
      await new Promise((r) => setTimeout(r, 1_500));
      expect(looks()).toBe(2);
      // a request put there while a look is under way is in none of what that look says: another follows it
      writeFileSync(join(dir, 'slow'), '');
      writeFileSync(join(dir, 'handoff/B.json'), '{}');
      expect(await until(3)).toBe(3);
      await new Promise((r) => setTimeout(r, 1_800));
      writeFileSync(join(dir, 'handoff/C.json'), '{}');
      expect(await until(4)).toBe(4);
    } finally {
      child.kill();
    }
  }, 60_000);
});
