import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lastWords, probeCommand } from '@appdyno/mcp';

const fake = join(import.meta.dirname, 'fake-mcp.mjs');
const row = (serial: string, kind: string, more: object = {}) => ({
  serial,
  kind,
  state: 'device',
  ready: true,
  model: `The ${serial}`,
  allowed: true,
  selected: false,
  ...more,
});
const HELD = { heldBy: { pid: 7, tool: 'mcp', since: '2026-12-25T10:00:00.000Z' } };

/** A server with these devices tried as a client is, what it was asked, and what was told on the way. */
async function tried(
  devices: object[] | undefined,
  how: { read?: string; near?: string; screenMs?: number } = {},
  screen = '',
) {
  const calls = join(mkdtempSync(join(tmpdir(), 'appdyno-probe-')), 'calls');
  const told: unknown[] = [];
  const env = {
    PATH: process.env.PATH ?? '',
    FAKE_CALLS: calls,
    FAKE_SCREEN: screen,
    ...(devices && { FAKE_DEVICES: JSON.stringify(devices) }),
  };
  const found = await probeCommand(
    { command: process.execPath, args: [fake], env },
    { screenMs: 5_000, ...how, onStep: (step) => told.push(step) },
  );
  const asked = existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [];
  return { screen: found.ok ? found.screen : found, asked, told };
}

describe('what a server said last', () => {
  it('is its reason, which a stack of calls stands after, and not the stack', () => {
    const frames = Array.from(
      { length: 12 },
      (_, n) => `    at call${String(n)} (node:internal/x:1:1)`,
    );
    const crash = ['/a/b.js:3', "throw new Error('no such luck')", '^', '', 'Error: no such luck'];
    expect(lastWords([...crash, ...frames, '', 'Node.js v26.13.1', ''].join('\n'))).toBe(
      "/a/b.js:3\nthrow new Error('no such luck')\n^\nError: no such luck",
    );
  });

  it('is the end of what is long, and all of what is short', () => {
    expect(lastWords('boom\n')).toBe('boom');
    const long = lastWords(`${'x'.repeat(900)} the reason`);
    expect(long).toHaveLength(300);
    expect(long).toMatch(/x the reason$/);
  });
});

describe('a client tried as far as a screen', () => {
  const some = [row('P', 'phone'), row('S', 'simulator', HELD), row('E', 'emulator')];

  it('names a simulator or an emulator nobody holds, and does nothing to it unasked', async () => {
    const { screen, asked, told } = await tried(some);
    expect(screen).toEqual({ state: 'free', serial: 'E', device: 'The E' });
    expect(asked).toEqual(['list_devices {}']);
    expect(told).toEqual([{ tools: 3 }]);
  });

  it('reads the one a person asks for, and says so step by step', async () => {
    const { screen, asked, told } = await tried(some, { read: 'E' });
    expect(screen).toEqual({ state: 'read', device: 'The E' });
    expect(asked).toEqual(['list_devices {}', 'read_screen {"device":"E"}']);
    expect(told).toEqual([{ tools: 3 }, { tools: 3, reading: 'The E' }]);
  });

  it('names the device last chosen before any other, and a phone only as that one', async () => {
    const two = [row('P', 'phone'), row('A', 'simulator'), row('B', 'simulator')];
    expect((await tried(two)).screen).toMatchObject({ serial: 'A' });
    expect((await tried(two, { near: 'B' })).screen).toMatchObject({ serial: 'B' });
    expect((await tried(two, { near: 'P' })).screen).toMatchObject({ serial: 'P' });
    expect((await tried(two, { near: 'gone' })).screen).toMatchObject({ serial: 'A' });
  });

  it("reads an iPhone, whose state on a cable is its own, as a simulator's is", async () => {
    const phone = row('00008110-0000000000000001', 'phone', { state: 'usb', drive: 'runner' });
    const { screen } = await tried([phone], { read: '00008110-0000000000000001' });
    expect(screen).toEqual({ state: 'read', device: 'The 00008110-0000000000000001' });
    expect((await tried([row('S', 'simulator', { state: 'booted' })])).screen).toMatchObject({
      serial: 'S',
    });
  });

  it.each([
    ['one another holds', row('S', 'simulator', HELD), 'another session holds it'],
    ['one of the pool', row('S', 'simulator', { pool: { waiting: 0 } }), "it is the pool's"],
    [
      'one its entry does not allow',
      row('S', 'simulator', { allowed: false }),
      'its entry does not allow it',
    ],
    [
      'one that needs a person',
      row('S', 'phone', {
        blocked: { need: 'locked', title: 'The phone is locked', fix: 'open it' },
      }),
      'The phone is locked',
    ],
    [
      'one that is not up',
      row('S', 'emulator', { state: 'offline', ready: false }),
      'its state is offline',
    ],
    ['one that is not there', row('T', 'phone', { allowed: false }), 'it is not connected'],
  ])('neither names nor reads %s, and says why where it was asked for', async (_, device, why) => {
    for (const how of [{}, { near: 'S' }, { read: 'S' }]) {
      const { screen, asked } = await tried([device], how);
      expect(screen).toMatchObject({ state: 'none', ...('read' in how && { kept: { why } }) });
      if (!('read' in how)) expect(screen).not.toHaveProperty('kept');
      expect(asked).toEqual(['list_devices {}']);
    }
  });

  it('calls nothing where the entry lists no tool for it, nor where no one asked for a screen', async () => {
    const { screen, asked } = await tried(undefined);
    expect(screen).toEqual({ state: 'noTool' });
    expect(asked).toEqual([]);
    const listed = await probeCommand({ command: process.execPath, args: [fake], env: {} });
    expect(listed).toEqual({ ok: true, tools: 1 });
  });

  it('says why a screen was refused, and gives up on one that does not come', async () => {
    const one = [row('S', 'simulator')];
    expect((await tried(one, { read: 'S' }, 'refused')).screen).toEqual({
      state: 'refused',
      device: 'The S',
      tail: 'DEVICE_CLAIMED: another has it',
    });
    expect((await tried(one, { read: 'S', screenMs: 200 }, 'slow')).screen).toEqual({
      state: 'slow',
      device: 'The S',
    });
  });
});
