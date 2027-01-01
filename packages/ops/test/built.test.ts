import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { addToBaseline, latestRuns, runKeys } from '@appdyno/perf';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, keepRun, madeOf, noteInstalledFrom, ServerContext } from '../src/index.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'appdyno-built-'));
  vi.stubEnv('APPDYNO_STATE_DIR', dir);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const APP = 'dev.app';
const MADE = new Date('2026-12-12T09:30:00.000Z');

/** A device with an app on it, whose runs are kept: what the newest says of the build it measured. */
function setup() {
  const device = new FakeDevice();
  const now: { version?: string; build?: string; installed?: string } = {};
  device.apps.appInfo = () => Promise.resolve({ ...now });
  const ctx = new ServerContext(DEFAULT_POLICY, [
    {
      list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    },
  ]);
  const keep = async () => {
    await keepRun(
      ctx,
      await ctx.session(),
      {
        ...{ app: APP, scenario: 'launch', source: 'test', raw: '' },
        metrics: [{ kind: 'launch.ttid_ms', unit: 'ms', samples: [400] }],
      },
    );
    const [key] = await runKeys(ctx.measurementsDir, { app: APP });
    const [run] = await latestRuns(ctx.measurementsDir, must(key, 'a key'));
    return must(run, 'a run');
  };
  return { device, now, keep };
}

describe('the build a run measured', () => {
  it('is kept with it, by its version and build number', async () => {
    const t = setup();
    Object.assign(t.now, { version: '1.4.2', build: '318', installed: 'a' });
    const [first] = await t.keep();
    expect(first?.installed).toMatchObject({ version: '1.4.2 (318)' });
    Object.assign(t.now, { build: '', installed: 'a' });
    expect((await t.keep())[0]?.installed?.version).toBe('1.4.2');
  });

  it('is told from the same version put there again, with nothing of this Mac in how', async () => {
    const t = setup();
    Object.assign(t.now, { version: '1.4', installed: '/Users/someone/App.app 1' });
    const mark = async () => must((await t.keep())[0]?.installed?.mark, 'a mark');
    const first = await mark();
    expect(await mark()).toBe(first);
    expect(first).not.toContain('someone');
    t.now.installed = '/Users/someone/App.app 2';
    expect(await mark()).not.toBe(first);
  });

  it('has the day its file was made, until another install takes its place', async () => {
    const t = setup();
    Object.assign(t.now, { version: '1.4', installed: 'a' });
    await noteInstalledFrom(t.device, APP, MADE);
    expect((await t.keep())[0]?.installed?.made).toBe(MADE.toISOString());
    t.now.installed = 'b';
    expect((await t.keep())[0]?.installed).not.toHaveProperty('made');
  });

  it('is not said of a device that does not tell', async () => {
    const t = setup();
    t.device.apps.appInfo = () => Promise.reject(new Error('gone'));
    await noteInstalledFrom(t.device, APP, MADE);
    expect((await t.keep())[0]).not.toHaveProperty('installed');
  });

  it('goes into a baseline by its name and day alone', async () => {
    const t = setup();
    Object.assign(t.now, { version: '1.4', build: '3', installed: 'a' });
    await noteInstalledFrom(t.device, APP, MADE);
    const made = await t.keep();
    const key = { app: APP, scenario: 'launch', deviceClass: must(made[0], 'a run').deviceClass };
    const [run] = must(addToBaseline(key, undefined, made).metrics['launch.ttid_ms'], 'it').runs;
    expect(run?.installed).toEqual({ version: '1.4 (3)', made: MADE.toISOString() });
  });
});

it('dates an .app by what its last build wrote in it, as the folder keeps the day of its first', () => {
  const app = join(dir, 'Shop.app');
  const info = join(app, 'Info.plist');
  mkdirSync(app);
  writeFileSync(info, '');
  const first = new Date('2026-12-01T08:00:00.000Z');
  utimesSync(info, MADE, MADE);
  utimesSync(app, first, first);
  expect(madeOf(app)).toEqual(MADE);
  const apk = join(dir, 'shop.apk');
  writeFileSync(apk, '');
  utimesSync(apk, first, first);
  expect(madeOf(apk)).toEqual(first);
});
