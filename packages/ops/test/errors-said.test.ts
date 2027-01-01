import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppData } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, expect, it, vi } from 'vitest';
import { connect } from './driving/shared.js';

afterEach(() => void vi.unstubAllEnvs());

/** An app's data whose files are these and no more: none is copied, as one that is asked for and not there. */
const holding = (...paths: string[]) => {
  const copied: string[][] = [];
  const data = {
    files: () => Promise.resolve(paths.map((path) => ({ path, size: 1 }))),
    copyOut: (_: string, p: string[]) => {
      copied.push(p);
      return Promise.reject(new Error(`cp: /Users/someone/Data/${String(p[0])}: ENOENT`));
    },
  } as unknown as AppData;
  const device = new FakeDevice();
  Object.assign(device.apps, { data });
  return { device, copied };
};

it('names the databases there are where the one asked for is none of them, and copies nothing', async () => {
  const { device, copied } = holding('Documents/cart.sqlite', 'Documents/a.txt');
  const { call } = await connect(device);
  const asked = { action: 'sql', path: 'nope.db', value: 'SELECT 1' };
  expect((await call('transfer_files', asked)).text).toBe(
    'NOT_FOUND: dev.app has no database nope.db\nhint: there are: Documents/cart.sqlite',
  );
  expect(copied).toEqual([]);
  const none = await connect(holding('Documents/a.txt').device);
  expect((await none.call('transfer_files', asked)).text).toBe(
    'NOT_FOUND: dev.app has no database nope.db\nhint: the app has none',
  );
});

it('says of an app it stops that it is not installed, or was not running', async () => {
  const device = new FakeDevice();
  const { call } = await connect(device);
  expect((await call('manage_app', { action: 'stop' })).text).toBe('stopped dev.app');
  device.running = false;
  expect((await call('manage_app', { action: 'stop' })).text).toBe('dev.app was not running');
  device.apps.appState = () => Promise.resolve('not_installed');
  const gone = await call('manage_app', { action: 'stop', app: 'com.nope' });
  expect(gone.data.code).toBe('NOT_FOUND');
  expect(gone.text).toContain('com.nope is not installed');
  // a simulator cannot say whether an app it does not have runs: that is no yes
  device.appRunning = () => Promise.reject(new Error('No such file or directory'));
  const unsaid = await call('manage_app', { action: 'stop', app: 'com.nope' });
  expect(unsaid.text).toContain('NOT_FOUND: com.nope is not installed');
  device.apps.appState = () => Promise.resolve('running');
  expect((await call('manage_app', { action: 'stop' })).text).toBe('stopped dev.app');
});

it.each([
  [
    'debug_app',
    { action: 'break', symbol: 'total' },
    'break takes at, when, hits, app, device: change that and call again: nothing was done',
  ],
  // of a tool of several parts: what the part that would run takes, by the tool's own names
  [
    'transfer_files',
    { action: 'sql', query: 'SELECT 1' },
    'sql takes path, app, key, value, device: change that and call again: nothing was done',
  ],
  [
    'check_screen',
    { check: 'visual', name: 'home', standard: 'wcag22-aa' },
    'visual takes name, dir, tolerance, masks: change that and call again: nothing was done',
  ],
  [
    'answer_alert',
    { button: 'OK' },
    'it takes answer, read, device: change that and call again: nothing was done',
  ],
] as const)(
  'says what %s %j does take, where it is given another name',
  async (tool, args, hint) => {
    const { call } = await connect(new FakeDevice());
    const r = await call(tool, args);
    expect(r.text).toMatch(/^INVALID_ARGUMENT: Unrecognized key/);
    expect(r.data.hint).toBe(hint);
  },
);

it.each([
  ['tap_screen', { selector: { type: 'textField' } }],
  ['run_steps', { steps: [{ tool: 'tap_screen', selector: { type: 'textField' } }] }],
] as const)(
  'says what a selector does take, where %s %j names it another way',
  async (tool, args) => {
    const { call } = await connect(new FakeDevice());
    const r = await call(tool, args);
    expect(r.text).toMatch(/Unrecognized key: "type"/);
    expect(r.data.hint).toMatch(/selector takes text, .*\bid\b.*: change that and call again/);
  },
);

it('says of an argument that is lacking that it is needed, and what it is', async () => {
  const { call } = await connect(new FakeDevice());
  expect((await call('check_screen', { check: 'design' })).text).toBe(
    'INVALID_ARGUMENT: design is needed: a Figma link, or a frame saved as nodes JSON or get_metadata XML\nhint: change that and call again: nothing was done',
  );
  expect((await call('run_steps', {})).text).toMatch(/^INVALID_ARGUMENT: steps is needed: each \{/);
});

it('says of a folder it writes in that it is that folder, not that it is outside it', async () => {
  const out = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-errors-')));
  const { call } = await connect(new FakeDevice(), { policy: { writeDirs: [out] } });
  const r = await call('check_screen', { check: 'visual', name: 'home', dir: out });
  expect(r.text).toBe(
    `POLICY_DENIED: ${out} is the folder itself this server writes in\nhint: give a name inside it, as ${join(out, 'shots')}`,
  );
});
