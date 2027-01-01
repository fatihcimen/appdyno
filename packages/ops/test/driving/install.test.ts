import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AppManager } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { installApp } from '../../src/app-install.js';
import { buildsFound, keepProject } from '../../src/builds-found.js';
import { connect } from './shared.js';
import { madeFiles } from '@appdyno/testing/served-folder.js';

/** The packages a call names, where a tool reads them. */
const B = madeFiles(['a.apk', 'app.aab']);

/** A file or folder made `minutes` ago, so that the newest is known. */
function made(path: string, minutes: number, folder = false) {
  mkdirSync(folder ? path : join(path, '..'), { recursive: true });
  if (!folder) writeFileSync(path, '');
  const at = new Date(Date.now() - minutes * 60_000);
  utimesSync(path, at, at);
  return path;
}

/** A device whose installs read `id` from the file and write down what was done, in order. */
function device(id = 'dev.app', state: 'running' | 'not_installed' = 'running') {
  const log: string[] = [];
  const apps = {
    installs: ['apk', 'aab'],
    install: async (path: string, allowed?: (app: string) => void | Promise<void>) => {
      await allowed?.(id);
      log.push(`install ${path}`);
      return [];
    },
    uninstall: (app: string) => {
      log.push(`uninstall ${app}`);
      return Promise.resolve();
    },
    appState: () => Promise.resolve(state),
    listApps: () => Promise.resolve([]),
  } as unknown as AppManager;
  return { log, d: Object.assign(new FakeDevice(), { apps }) };
}

describe('install keeping data or fresh', () => {
  it('keeps the data by default, and fresh uninstalls first, as uninstall asks, once the file is read', async () => {
    const { log, d } = device();
    const { call } = await connect(d, { policy: { allowDataLoss: 'virtual' } });
    expect((await call('manage_app', { action: 'install', path: `${B}/a.apk` })).done).toBe(
      `installed dev.app from ${B}/a.apk`,
    );
    const fresh = await call('manage_app', { action: 'install', path: `${B}/a.apk`, fresh: true });
    expect(fresh.text.split('\n').slice(0, 2)).toEqual([
      'uninstalled dev.app first, with all it kept on the device',
      `installed dev.app from ${B}/a.apk`,
    ]);
    expect(log).toEqual([`install ${B}/a.apk`, 'uninstall dev.app', `install ${B}/a.apk`]);
  });

  it('lets an older version over a newer one only for a person who compares the two', async () => {
    const { d } = device();
    const given: unknown[] = [];
    const { apps } = d;
    d.apps = {
      ...apps,
      install: (...a) => {
        given.push(a[3]);
        return apps.install(...a);
      },
    };
    const { ctx, call } = await connect(d);
    await call('manage_app', { action: 'install', path: `${B}/a.apk` });
    const theirs = { ...ctx.policy, installsOlder: true as const };
    await installApp(theirs, await ctx.session(), { path: `${B}/a.apk` });
    expect(given).toEqual([undefined, true]);
  });

  it('asks before a fresh install loses the data, and with no yes leaves the app as it was', async () => {
    const { log, d } = device();
    const { call } = await connect(d, { policy: { asks: 'person' } });
    const r = await call('manage_app', { action: 'install', path: `${B}/a.apk`, fresh: true });
    expect(r.text).toMatch(
      /^PERMISSION_REQUIRED: manage_app uninstall asks the person first, and this client cannot ask: nothing was done/,
    );
    expect(log).toEqual([]);
    // an app not there loses nothing, and nothing is asked
    const none = device('dev.app', 'not_installed');
    const quiet = await connect(none.d, { policy: { asks: 'person' } });
    expect(
      (await quiet.call('manage_app', { action: 'install', path: `${B}/a.apk`, fresh: true })).done,
    ).toBe(`installed dev.app from ${B}/a.apk`);
    expect(none.log).toEqual([`install ${B}/a.apk`]);
  });

  it('says the app is gone where the install after a fresh uninstall failed', async () => {
    const { d } = device();
    const apps = d.apps;
    d.apps = {
      ...apps,
      install: async (_p: string, allowed?: (app: string) => void | Promise<void>) => {
        await allowed?.('dev.app');
        throw new DeviceError('UNSUPPORTED', 'the device has no room for it');
      },
    };
    const { call } = await connect(d, { policy: { allowDataLoss: 'virtual' } });
    const r = await call('manage_app', { action: 'install', path: `${B}/a.apk`, fresh: true });
    expect(r.text).toMatch(
      /^UNSUPPORTED: the device has no room for it; dev\.app was uninstalled first, with its data, and is not on the device now/,
    );
  });

  it('asks before a tool is downloaded for a package, and where none can be asked names the command that fetches it', async () => {
    const { d } = device();
    let fetched = false;
    d.apps = {
      ...d.apps,
      install: async (_p: string, _a?: unknown, fetching?: (what: string) => Promise<void>) => {
        await fetching?.('bundletool 1.18.3 (33 MB)');
        fetched = true;
        return [];
      },
    };
    const { call } = await connect(d, { policy: { asks: 'person', allowDataLoss: 'all' } });
    const r = await call('manage_app', { action: 'install', path: `${B}/app.aab` });
    expect(r.text).toBe(
      'PERMISSION_REQUIRED: manage_app install asks the person first, and this client cannot ask: nothing was done\nhint: a person fetches it ahead at a terminal, by appdyno tools install bundletool',
    );
    expect(fetched).toBe(false);
  });
});

describe('the builds found on this Mac', () => {
  let home = '';
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    vi.stubEnv('HOME', home);
  });
  afterEach(() => vi.unstubAllEnvs());

  const products = (project: string) =>
    join(home, 'Library/Developer/Xcode/DerivedData', project, 'Build/Products');

  it("offers Xcode's and a known Gradle project's newest builds, by name, kind and age, those for this device first", async () => {
    made(join(products('Fixture-abc'), 'Debug-iphonesimulator/Fixture.app'), 3, true);
    made(join(products('Fixture-abc'), 'Debug-iphoneos/Fixture.app'), 1, true);
    made(join(products('Fixture-abc'), 'Debug-maccatalyst/Fixture.app'), 1, true);
    const gradle = join(home, 'work/shop');
    made(join(gradle, 'app/build/outputs/apk/debug/app-debug.apk'), 10);
    made(join(gradle, 'app/build/outputs/bundle/release/app-release.aab'), 30);
    made(join(gradle, 'node_modules/x/android/build/outputs/apk/debug/x.apk'), 0);
    made(join(gradle, 'app/build/intermediates/apk/debug/unsigned.apk'), 0);
    // a project not built by build_and_run is not looked in
    made(join(home, 'elsewhere/app/build/outputs/apk/debug/other.apk'), 0);
    keepProject(gradle);
    const { d } = device();
    const { call } = await connect(d);
    const r = await call('manage_app', { action: 'install' });
    expect(r.text.split('\n')).toEqual([
      'builds found, the newest this device takes first; install one by its path:',
      `app-debug.apk, an Android APK, 10 minutes ago: ${gradle}/app/build/outputs/apk/debug/app-debug.apk`,
      `app-release.aab, an Android App Bundle, 30 minutes ago: ${gradle}/app/build/outputs/bundle/release/app-release.aab`,
      `Fixture.app, an iPhone build, 1 minute ago, not for this device: ${products('Fixture-abc')}/Debug-iphoneos/Fixture.app`,
      `Fixture.app, an iOS simulator build, 3 minutes ago, not for this device: ${products('Fixture-abc')}/Debug-iphonesimulator/Fixture.app`,
    ]);
    expect(r.data.builds?.map((b) => [b.kind, b.fits])).toEqual([
      ['apk', true],
      ['aab', true],
      ['iphone', false],
      ['simulator', false],
    ]);
    // a simulator takes its own first, then an iPhone's
    const sim = buildsFound((k) => k === 'simulator');
    expect(sim.map((b) => b.kind).slice(0, 2)).toEqual(['simulator', 'iphone']);
  });

  it('looks in a folder given, and nowhere else, and says where it found none', async () => {
    made(join(products('Fixture-abc'), 'Debug-iphonesimulator/Fixture.app'), 3, true);
    const ci = join(home, 'ci');
    made(join(ci, 'android/app/build/outputs/apk/debug/app-debug.apk'), 2);
    made(join(ci, 'ios/build/Build/Products/Release-iphonesimulator/Shop.app'), 4, true);
    const { d } = device();
    const { call } = await connect(d);
    const r = await call('manage_app', { action: 'install', path: ci });
    expect(r.data.builds?.map((b) => b.name)).toEqual(['app-debug.apk', 'Shop.app']);
    const empty = join(home, 'empty');
    mkdirSync(empty);
    expect((await call('manage_app', { action: 'install', path: empty })).text).toBe(
      `no builds found in ${empty}: give path the .apk, .aab, .apks, .app, .ipa, .zip or .xcarchive to install`,
    );
  });
});
