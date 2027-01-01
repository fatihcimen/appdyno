import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CLIENTS, clientRows } from '@appdyno/cli';
import { must } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkClients } from '../src/client-check.js';
import { tryEntry } from '../src/hub-client-test.js';

const fake = join(import.meta.dirname, 'fake-mcp.mjs');
const client = must(
  CLIENTS.find((c) => c.format === 'json' && !c.dock),
  'a client of a terminal',
);
const device = (more: object = {}) => ({
  serial: 'S',
  kind: 'simulator',
  state: 'booted',
  ready: true,
  model: 'iPhone 17',
  allowed: true,
  selected: false,
  ...more,
});
const HELD = { heldBy: { pid: 7, tool: 'mcp', since: '2026-12-25T10:00:00.000Z' } };
const need = (named: string) => ({
  blocked: { need: named, title: 'What it needs', fix: 'do it' },
});

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'appdyno-screen-'));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

/** One entry tried by the command line and by the hub, over a server with these devices: none, and it lists no tool for them. */
async function tried(devices: object[] | undefined, read?: string) {
  const entry = {
    command: process.execPath,
    args: [fake],
    env: devices ? { FAKE_DEVICES: JSON.stringify(devices) } : {},
  };
  const file = join(home, must(client.files[0], 'its file'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ [client.key]: { appdyno: entry } }));
  const where = { home, env: { PATH: process.env.PATH } };
  const [line] = await checkClients({ ...where, ...(read && { serial: read }) });
  const rows = clientRows(where);
  const came: [string, boolean][] = [];
  const onRead = (serial: string, ok: boolean) => came.push([serial, ok]);
  const hub = await tryEntry(client, entry, { ...where, rows, read, onRead }, () => undefined);
  const step = (what: string) => hub.steps.find((s) => s.what === what);
  return {
    line: must(line, 'its line'),
    hub,
    server: step('server'),
    screen: step('screen'),
    came,
  };
}

/** What the device's row says of it: a device gone, locked or another's says that itself, and is no fault of the client's. */
describe('the device a client was asked to read', () => {
  it.each([
    ['read', [device()], [['S', true]]],
    ['not in its entry', [device({ allowed: false })], [['S', false]]],
    ['gone', [], []],
    ['in use', [device(HELD)], []],
    ['locked', [device(need('locked'))], []],
  ] as const)('is told of as it came out: %s', async (_, devices, told) => {
    expect((await tried([...devices], 'S')).came).toEqual(told);
  });
});

describe('a client tried for a screen, by the command line and by the hub', () => {
  it.each([
    ['no device named, and none free', [device(HELD)], undefined, true, 'open'],
    ['the device named is gone', [], 'S', false, 'failed'],
    ['another session has the device named', [device(HELD)], 'S', false, 'failed'],
    ['the device named was read', [device()], 'S', true, 'ok'],
    ['no device named, and no tool that reads one', undefined, undefined, true, 'open'],
    ['a device named, and no tool that reads one', undefined, 'S', false, 'failed'],
  ] as const)('comes to the same in both: %s', async (_, devices, read, ok, state) => {
    const { line, hub, server, screen } = await tried(devices && [...devices], read);
    expect([line.ok, hub.ok, screen?.state]).toEqual([ok, ok, state]);
    // the server answered, whatever came of the screen
    expect(server).toMatchObject({
      state: 'ok',
      said: expect.stringMatching(/^It started/) as unknown,
    });
    // headed by what was asked for, with what to do next, and the same device to ask for again
    expect(hub.said).toBe(state === 'failed' ? screen?.said : server?.said);
    if (state === 'failed') expect(hub.next).not.toBe('');
    expect(screen?.read).toBe(state === 'failed' ? 'S' : undefined);
  });

  it.each([
    ['gone', [], 'the device is not connected.'],
    ['in use', [device(HELD)], 'another session uses the device.'],
    ['off', [device({ state: 'offline', ready: false })], 'the device does not answer.'],
    ['listed and off its cable', [device(need('not-connected'))], 'the device does not answer.'],
    ['not allowed', [device({ allowed: false })], 'its entry does not allow the device.'],
    ['of the pool', [device({ pool: { waiting: 0 } })], 'the device belongs to the pool.'],
    ['locked', [device(need('locked'))], 'the device is locked.'],
    [
      'not trusted',
      [device({ state: 'unauthorized', ready: false, ...need('not-trusted') })],
      'the device does not trust this Mac.',
    ],
    ['with no Developer Mode', [device(need('developer-mode-off'))], 'Developer Mode is off.'],
    ['too old', [device(need('os-too-old'))], 'its OS is too old.'],
    ['in need of what a later server names', [device(need('new'))], 'the device is not ready.'],
  ])('says in the hub why one was not read: %s', async (_, devices, why) => {
    const { hub } = await tried(devices, 'S');
    expect(hub.said).toBe(
      `The screen ${devices.length ? 'of iPhone 17 ' : ''}was not read: ${why}`,
    );
    expect(hub.next).toMatch(/\.$/);
  });
});
