import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceError } from '@appdyno/protocol';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PathCall } from '../src/path-checks.js';
import { closePath, openPath, pathOn } from '../src/path-state.js';
import type { Run } from '../src/path-run.js';
import { goalSetup } from './goal-setup.js';
import { serialsFrom } from './window-setup.js';

serialsFrom(8600);

const home = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-builds-')));
beforeEach(() => void vi.spyOn(process, 'cwd').mockReturnValue(home));
afterAll(() => rmSync(home, { recursive: true, force: true }));

const OLD = join(home, 'old.apk');
const NEW = join(home, 'new.apk');
const OTHER = join(home, 'other.apk');
const BUNDLE = join(home, 'new.aab');
const IOS = join(home, 'Shop.app');
const DAY = Date.parse('2026-12-12T09:00:00Z');
mkdirSync(IOS);
for (const f of [OLD, NEW, OTHER, BUNDLE]) {
  writeFileSync(f, '');
  utimesSync(f, DAY / 1000, DAY / 1000);
}
/** What each file says of itself. */
const SAYS: Record<string, { app?: string; version?: string; build?: string }> = {
  [OLD]: { app: 'dev.shop', version: '1.4', build: '3' },
  [NEW]: { app: 'dev.shop', version: '1.5', build: '4' },
  [OTHER]: { app: 'dev.other', version: '9' },
  [BUNDLE]: {},
};

let last: string | undefined;
afterEach(() => {
  vi.restoreAllMocks();
  if (last) closePath(last);
});

/** A device that has version 1.3, and whose window installs what it is given and says each thing it did. */
function setup() {
  const t = goalSetup();
  const { serial } = t.device;
  last = serial;
  const did: string[] = [];
  const now = { version: '1.3', installed: 'i0' };
  let installs = 0;
  Object.assign(t.device.apps, {
    appInfo: () => Promise.resolve({ ...now }),
    packageInfo: (path: string) =>
      SAYS[path]
        ? Promise.resolve(SAYS[path])
        : Promise.reject(
            new DeviceError('UNSUPPORTED', `${path} is an iOS app (.app), and this is Android`),
          ),
  });
  t.window.onInstall = (file) => {
    did.push(`install ${file.slice(home.length + 1)}`);
    now.version = SAYS[file]?.version ?? '2';
    now.installed = `i${++installs}`;
    const app = SAYS[file]?.app ?? 'dev.shop';
    return Promise.resolve({ ok: true, text: 'done', app, installed: now.installed });
  };
  const measured = (calls: PathCall[], at: (run: Run) => void) => {
    at({ at: 1, of: 3 });
    did.push(
      `measure ${now.version}${calls.some((c) => c.args.action === 'baseline' || c.args.baseline) ? ' as the old one' : ''}`,
    );
    return Promise.resolve({});
  };
  t.window.onMeasure = measured;
  t.window.answer = (op) => {
    did.push(op);
    return Promise.resolve({ ok: true, text: 'CLEAR: nothing got worse' });
  };
  const compare = (more = {}) =>
    t.ask({
      ...{ do: 'begin', path: 'check_slowdown', app: 'dev.shop', measure: 'launch' },
      ...{ builds: { old: OLD, new: NEW }, ...more },
    });
  return { ...t, serial, now, did, compare, measured, view: () => t.told.at(-1)?.view };
}

const ALL = [
  ...['install old.apk', 'measure 1.4 as the old one'],
  ...['install new.apk', 'measure 1.5', 'compare_performance'],
];

describe('two builds compared in one go', () => {
  it('installs the old one, measures it, installs the new one, measures it and says the answer', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    await t.compare();
    expect(t.did).toEqual(ALL);
    const doing = t.told.flatMap((m) => m.view?.doing ?? []);
    expect([...new Set(doing)]).toEqual([
      ...['before', 'measure-before', 'install', 'measure-after', 'verdict'],
    ]);
    // how the page names both while it works, and after
    expect(t.view()?.builds).toEqual({
      old: { file: OLD, version: '1.4 (3)', made: DAY },
      new: { file: NEW, version: '1.5 (4)', made: DAY },
    });
    expect(t.view()).not.toHaveProperty('failed');
    expect(t.ticks()).toMatchObject({ install: true });
  });

  it('takes the build on the device as the old one where no file of it is given', async () => {
    const t = setup();
    await t.compare({ builds: { new: NEW } });
    expect(t.did).toEqual(['measure 1.3 as the old one', ...ALL.slice(2)]);
    expect(pathOn(t.serial)?.builds).toMatchObject({ old: { version: '1.3' }, put: 'i1' });
  });

  it('names the goal that is open there instead, and installs nothing until that is closed', async () => {
    const t = setup();
    await t.ask({ do: 'open', path: 'make_regression_test', flow: '/x/a.flow' });
    await t.compare();
    expect(t.told.at(-1)).toMatchObject({ other: 'make_regression_test' });
    expect(t.did).toEqual([]);
    await t.ask({ do: 'close' });
    await t.compare();
    expect(t.did).toEqual(ALL);
  });

  it('does not take the old one it installs for the new one it waits for', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.onMeasure = async () => {
      // the hub looks at the device meanwhile
      await t.paths.refresh();
      return undefined;
    };
    await t.compare();
    expect(pathOn(t.serial)?.steps).toHaveProperty('before');
    expect(pathOn(t.serial)?.steps).not.toHaveProperty('install');
  });

  it.each([
    [{ old: OLD, new: OTHER }, 'This is a build of dev.other, and the app to compare is dev.shop.'],
    [{ old: IOS, new: NEW }, 'This is an iOS app. Install it on an iPhone or a simulator.'],
    [{ old: NEW, new: NEW }, 'Both files are the same one. Choose the two builds to compare.'],
  ])('refuses %o before anything is installed', async (builds, says) => {
    const t = setup();
    await expect(t.compare({ builds })).rejects.toThrow(says);
    expect(t.did).toEqual([]);
    expect(pathOn(t.serial)).toBeUndefined();
  });

  it('refuses a new build alone where the app is not on the device', async () => {
    const t = setup();
    t.device.apps.appInfo = () => Promise.reject(new Error('not installed'));
    t.device.apps.appState = () => Promise.resolve('not_installed');
    await expect(t.compare({ builds: { new: NEW } })).rejects.toThrow(
      'The app is not on this device. Choose the file of its old build.',
    );
  });

  it("stops where a bundle turns out to be another app's as it is installed", async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.onInstall = (file) =>
      Promise.resolve({ ok: true, text: '', app: file === OLD ? 'dev.shop' : 'dev.other' });
    await t.compare({ builds: { old: OLD, new: BUNDLE } });
    expect(t.view()?.failed).toEqual({
      step: 'install',
      said: 'This is a build of dev.other, and the app to compare is dev.shop.',
    });
  });

  it('says why a build did not go in, with what to do, and measures nothing after it', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.onInstall = () =>
      Promise.resolve({ ok: false, text: 'It is signed with another key.', hint: 'Use one key.' });
    await t.compare();
    expect(t.view()?.failed).toEqual({
      ...{ step: 'before', said: 'It is signed with another key.', fix: 'Use one key.' },
    });
    expect(t.did).toEqual([]);
  });

  it('installs nothing while a flow is recorded, nor over an app an agent is at', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.recording = true;
    await t.compare();
    expect(t.view()?.failed?.said).toBe('A measure restarts the app: stop the recording first');
    expect(t.window.installs).toEqual([]);
    t.window.recording = false;
    t.window.onInstall = () => Promise.reject(new DeviceError('DEVICE_CLAIMED', 'held'));
    await t.compare();
    expect(t.view()?.failed?.said).toMatch(/^An agent or another run is using this device\./);
  });
});

describe('Stop, while two builds are compared', () => {
  const stopped = (step: string, said: string) => ({ step, said, stopped: true });

  it('ends a measure, and says which build is on the device', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    let ended: () => void = () => undefined;
    // it ends at its next call to the device
    t.window.onStop = () => void setTimeout(() => ended(), 20);
    t.window.onMeasure = () => {
      const over = new Promise<undefined>((done) => (ended = () => done(undefined)));
      void t.ask({ do: 'stop' });
      return over;
    };
    await t.compare();
    expect(t.did).toEqual(['install old.apk']);
    expect(t.told.some((m) => m.view?.stopping)).toBe(true);
    expect(t.view()).toMatchObject({
      failed: stopped('measure-before', 'Stopped. The old build stays on the device.'),
    });
    expect(t.view()).not.toHaveProperty('doing');
    expect(t.view()).not.toHaveProperty('stopping');
  });

  it('lets an install under way end, and begins nothing after it', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    const install = t.window.onInstall;
    t.window.onInstall = async (file) => {
      if (file === NEW) await t.ask({ do: 'stop' });
      return install(file);
    };
    await t.compare();
    expect(t.did).toEqual(ALL.slice(0, 3));
    expect(t.view()?.failed).toEqual(
      stopped('measure-after', 'Stopped. The new build stays on the device.'),
    );
  });

  it('with the old build as the device had it, says that nothing was installed', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.onMeasure = async () => {
      await t.ask({ do: 'stop' });
      return undefined;
    };
    await t.compare({ builds: { new: NEW } });
    expect(t.view()?.failed?.said).toBe('Stopped. Nothing was installed.');
  });

  it('with nothing under way changes nothing', async () => {
    const t = setup();
    await t.paths.watch(t.serial);
    await t.ask({ do: 'stop' });
    await t.compare();
    expect(t.did).toEqual(ALL);
  });
});

describe('Compare again, after one that did not end', () => {
  /** One that stops as the new build is to be measured. */
  const halfway = async (builds: { old?: string; new: string }) => {
    const t = setup();
    await t.paths.watch(t.serial);
    t.window.onMeasure = async (calls, at) =>
      t.now.version === '1.5' ? { busy: true } : t.measured(calls, at);
    await t.compare({ builds });
    expect(t.view()?.failed?.step).toBe('measure-after');
    t.window.onMeasure = t.measured;
    t.did.length = 0;
    return t;
  };

  it('goes on with the new build, the old one measured already', async () => {
    const t = await halfway({ old: OLD, new: NEW });
    await t.compare();
    expect(t.did).toEqual(ALL.slice(2));
    expect(t.view()).not.toHaveProperty('failed');
    // and the next one after an answer is another comparison
    t.did.length = 0;
    await t.compare();
    expect(t.did).toEqual(ALL);
  });

  it('goes on too where the old build was what the device had', async () => {
    const t = await halfway({ new: NEW });
    await t.compare({ builds: { new: NEW } });
    expect(t.did).toEqual(ALL.slice(2));
  });

  it('begins anew where another build was put on the device since, as that is the old one then', async () => {
    const t = await halfway({ new: NEW });
    Object.assign(t.now, { version: '1.6', installed: 'theirs' });
    await t.compare({ builds: { new: NEW } });
    expect(t.did).toEqual(['measure 1.6 as the old one', ...ALL.slice(2)]);
  });

  it.each([
    ['another old build', { builds: { old: BUNDLE, new: NEW } }, 'install new.aab'],
    ['another measure', { measure: 'scroll' }, 'install old.apk'],
  ])('begins anew with %s', async (_what, more, first) => {
    const t = await halfway({ old: OLD, new: NEW });
    await t.compare(more);
    expect(t.did[0]).toBe(first);
  });

  it('begins anew where the old file was made again', async () => {
    const t = await halfway({ old: OLD, new: NEW });
    utimesSync(OLD, DAY / 1000 + 60, DAY / 1000 + 60);
    await t.compare();
    utimesSync(OLD, DAY / 1000, DAY / 1000);
    expect(t.did).toEqual(ALL);
  });
});

it('leaves another goal open there as it is, and installs nothing', async () => {
  const t = setup();
  await openPath(t.serial, { path: 'reproduce_bug', dir: home });
  await t.compare();
  expect(t.told.at(-1)?.other).toBe('reproduce_bug');
  expect(t.did).toEqual([]);
});
