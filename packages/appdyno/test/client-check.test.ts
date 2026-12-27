import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CLIENTS, type Client } from '@appdyno/cli';
import { must } from '@appdyno/core';
import { checkClients } from '../src/client-check.js';

const fake = join(import.meta.dirname, 'fake-mcp.mjs');
const terminal = must(
  CLIENTS.find((c) => c.format === 'json' && !c.dock),
  'a client of a terminal',
);
const dock = must(
  CLIENTS.find((c) => c.format === 'json' && c.dock),
  'a client of the Dock',
);
const DEVICES = [
  {
    serial: 'E',
    kind: 'emulator',
    state: 'device',
    ready: true,
    model: 'The E',
    allowed: true,
    selected: false,
  },
];

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'appdyno-check-'));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

/** The client's settings file, with this as Appdyno's entry in it. */
const added = (client: Client, entry: object) => {
  const file = join(home, must(client.files[0], 'its file'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ [client.key]: { appdyno: entry } }));
};
const node = (env: Record<string, string> = {}) => ({
  command: process.execPath,
  args: [fake],
  env: { FAKE_DEVICES: JSON.stringify(DEVICES), ...env },
});
const checked = (serial?: string) =>
  checkClients({ home, env: { PATH: process.env.PATH }, ...(serial && { serial }) });

describe('install --check', () => {
  it('fails where no client on this Mac has it, and says what adds it', async () => {
    expect(await checked()).toEqual([
      {
        name: 'clients',
        ok: false,
        detail: 'no MCP client here has appdyno in its settings',
        fix: 'appdyno install',
      },
    ]);
  });

  it("starts what each client's own entry runs, and names a device that could be read", async () => {
    added(terminal, node());
    added(dock, node());
    const found = await checked();
    expect(found.map((c) => c.name).sort()).toEqual([terminal.name, dock.name].sort());
    for (const c of found)
      expect(c).toMatchObject({
        ok: true,
        detail:
          'its server started and lists 3 tools. No device was called: --serial E has The E read',
      });
  });

  it('has the device a person names read through each, by a real call', async () => {
    added(terminal, node());
    expect(await checked('E')).toEqual([
      {
        name: terminal.name,
        ok: true,
        detail: 'its server started, lists 3 tools and read the screen of The E',
      },
    ]);
  });

  it('fails where the device named could not be read, and says why', async () => {
    added(terminal, node({ FAKE_SCREEN: 'refused' }));
    const [refused] = await checked('E');
    expect(refused).toMatchObject({ ok: false });
    expect(refused?.detail).toContain('did not read the screen of The E');
    expect(refused?.detail).toContain('DEVICE_CLAIMED: another has it');
    const [gone] = await checked('X');
    expect(gone).toMatchObject({
      ok: false,
      detail: 'its server started and lists 3 tools, and X was not read: it is not connected',
    });
    expect(gone?.fix).toContain('appdyno devices');
  });

  it('fails on an entry with no tool for it only where a device was named', async () => {
    added(terminal, { command: process.execPath, args: [fake] });
    expect(await checked()).toMatchObject([
      { ok: true, detail: 'its server started and lists 1 tool. None of them reads a screen' },
    ]);
    expect(await checked('E')).toMatchObject([{ ok: false }]);
  });

  it('fails on a server that does not start, with the end of what it said', async () => {
    added(terminal, { command: process.execPath, args: ['-e', "throw new Error('no such luck')"] });
    const [ended] = await checked();
    expect(ended).toMatchObject({ ok: false });
    expect(ended?.detail).toContain('it stopped before it answered');
    expect(ended?.detail).toContain('no such luck');
    added(terminal, { command: '/nowhere/appdyno', args: ['mcp'] });
    expect(await checked()).toMatchObject([{ ok: false, detail: 'no /nowhere/appdyno to run' }]);
  });

  it("hides the entry's own secrets in what its server said, and no path in it", async () => {
    const env = {
      SHOP_API_KEY: 'sk-live-0123456789',
      APPDYNO_SECRETS: 'hunter2,sk-live-0123456789-more',
      ANDROID_HOME: '/no/sdk',
    };
    const says =
      'const e = process.env; throw new Error([e.SHOP_API_KEY, e.APPDYNO_SECRETS, e.ANDROID_HOME].join())';
    added(terminal, { command: process.execPath, args: ['-e', says], env });
    const [ended] = await checked();
    expect(ended?.detail).toContain('Error: •••,•••,•••,/no/sdk');
  });

  it('does not try a bare command for a client of the Dock, which cannot find it', async () => {
    added(dock, { command: 'npx', args: ['-y', 'appdyno', 'mcp'] });
    expect(await checked()).toEqual([
      {
        name: dock.name,
        ok: false,
        detail: 'its entry runs npx by name, which an app opened from the Dock cannot find',
        fix: 'appdyno install writes its full path, then restart the client',
      },
    ]);
  });

  it('says why a settings file could not be read', async () => {
    const file = join(home, must(terminal.files[0], 'its file'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{ not json');
    const [unread] = await checked();
    expect(unread).toMatchObject({ name: terminal.name, ok: false });
    expect(unread?.detail).toContain(file);
  });
});
