import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidApps } from '../src/apps.js';
import type { InstallScreen } from '../src/install-consent.js';

const APK = join(import.meta.dirname, 'fixtures/install/versioned.apk');

/** A phone that takes each install, and what adb was told. */
function setup() {
  const ran: string[][] = [];
  const adb = {
    exec: () => Promise.resolve(''),
    run: (args: string[]) => {
      ran.push(args);
      return Promise.resolve('Success');
    },
  } as unknown as Adb;
  const answers = { prompts: false, warnings: false };
  const screen = {} as InstallScreen;
  return { ran, apps: new AndroidApps(adb, 'phone', screen, answers) };
}

describe('what a package says of its app, before it is installed', () => {
  let dir = '';
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'appdyno-package-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is its id, its version and its code, with no word to the phone', async () => {
    const { ran, apps } = setup();
    expect(await apps.packageInfo(APK)).toMatchObject({
      ...{ app: 'dev.appdyno.fixture', version: '1.4.2', build: '318' },
    });
    expect(ran).toEqual([]);
  });

  it('is nothing for a bundle, which its install alone reads', async () => {
    const bundle = join(dir, 'app.aab');
    writeFileSync(bundle, '');
    expect(await setup().apps.packageInfo(bundle)).toEqual({});
  });

  it('is refused as its install would be, where it is no app for Android', async () => {
    const { apps } = setup();
    await expect(apps.packageInfo('/a/Shop.app')).rejects.toThrow(
      '/a/Shop.app is an iOS app (.app), and this is Android',
    );
    const zip = join(dir, 'Shop.zip');
    writeFileSync(zip, '');
    for (const path of [zip, join(dir, 'gone.apk')])
      await expect(apps.packageInfo(path)).rejects.toThrow(
        `not a local .apk, .aab or .apks file: ${path}`,
      );
  });
});

describe('an older version over a newer one', () => {
  it('goes in only where that is asked for, and never takes its data', async () => {
    const { ran, apps } = setup();
    await apps.install(APK);
    await apps.install(APK, undefined, undefined, true);
    expect(ran).toEqual([
      ['-s', 'phone', 'install', '-r', APK],
      ['-s', 'phone', 'install', '-r', '-d', APK],
    ]);
  });
});
