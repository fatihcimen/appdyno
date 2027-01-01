import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { hostCan } from '@appdyno/core';
import type { Devicectl } from '../src/devicectl.js';
import { ipaId } from '../src/ipa.js';
import { installingApp, packageInfo } from '../src/manage.js';
import { PhoneApps } from '../src/phone-manage.js';
import type { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';

const plist = (platform: string) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.thing</string>
<key>CFBundleSupportedPlatforms</key><array><string>${platform}</string></array>
</dict></plist>`;

/** An app built for `platform`, in a folder of its own. */
function appFor(platform: string) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-app-'));
  const app = join(dir, 'Payload/Thing.app');
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'Info.plist'), plist(platform));
  return { dir, app };
}

const ipaOf = (dir: string) => {
  execFileSync('zip', ['-qry', 'thing.ipa', 'Payload'], { cwd: dir });
  return join(dir, 'thing.ipa');
};

describe('what an iOS device installs', () => {
  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))('takes an .app as it is', async () => {
    const { app } = appFor('iPhoneSimulator');
    const given: string[] = [];
    await installingApp(app, 'iPhoneSimulator', (a) => Promise.resolve(given.push(a)));
    expect(given).toEqual([app]);
  });

  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))(
    'has the log of the app it replaces let go first, on an iPhone',
    async () => {
      const { app } = appFor('iPhoneOS');
      const order: string[] = [];
      const ctl = {
        install: () => Promise.resolve(order.push('install')),
        ending: (id: string) => order.push(`let go of ${id}`),
      } as unknown as Devicectl;
      await new PhoneApps(ctl).install(app);
      expect(order).toEqual(['let go of dev.thing', 'install']);
    },
  );

  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))('takes the app inside an .ipa, and leaves no copy of it', async () => {
    const { dir } = appFor('iPhoneOS');
    let inside = '';
    await installingApp(ipaOf(dir), 'iPhoneOS', (a) => {
      inside = a;
      expect(execFileSync('ls', [a]).toString()).toContain('Info.plist');
      return Promise.resolve();
    });
    expect(inside).toMatch(/Payload\/Thing\.app$/);
    expect(() => execFileSync('ls', [inside], { stdio: 'ignore' })).toThrow();
  });

  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))(
    'asks whether the app may go in, by its bundle id, before it is installed',
    async () => {
      const { dir } = appFor('iPhoneOS');
      const asked: string[] = [];
      const given: string[] = [];
      const install = (a: string) => Promise.resolve(given.push(a));
      const no = (id: string) => {
        asked.push(id);
        throw new Error(`${id} is not allowed`);
      };
      await expect(installingApp(ipaOf(dir), 'iPhoneOS', install, no)).rejects.toThrow(
        'dev.thing is not allowed',
      );
      expect(given).toEqual([]);
      await installingApp(ipaOf(dir), 'iPhoneOS', install, (id) => asked.push(id));
      expect(asked).toEqual(['dev.thing', 'dev.thing']);
      expect(given).toHaveLength(1);
    },
  );

  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))(
    'refuses a build for the other kind of device before anything is sent, saying what to build',
    async () => {
      const install = vi.fn(() => Promise.resolve(undefined));
      const device = await installingApp(
        ipaOf(appFor('iPhoneOS').dir),
        'iPhoneSimulator',
        install,
      ).catch((e: unknown) => e);
      expect(device).toMatchObject({
        code: 'UNSUPPORTED',
        message: expect.stringMatching(
          /thing\.ipa is built for an iPhone \(iPhoneOS\), not for a simulator \(iPhoneSimulator\): nothing was sent to it$/,
        ) as unknown,
        hint: expect.stringContaining("-destination 'generic/platform=iOS Simulator'") as unknown,
      });
      const simulator = await installingApp(
        appFor('iPhoneSimulator').app,
        'iPhoneOS',
        install,
      ).catch((e: unknown) => e);
      expect(simulator).toMatchObject({
        message: expect.stringMatching(
          /built for a simulator \(iPhoneSimulator\), not for an iPhone/,
        ) as unknown,
        hint: expect.stringContaining('signed for this phone') as unknown,
      });
      expect(install).not.toHaveBeenCalled();
    },
  );

  // macOS's plutil reads an app's Info.plist
  it.runIf(hostCan('iOS'))(
    "takes the one app at a .zip's top, as a CI artifact is, and an archive's, and refuses a zip of none or two",
    async () => {
      const given: string[] = [];
      const install = (a: string) => Promise.resolve(given.push(a));
      const { dir } = appFor('iPhoneSimulator');
      execFileSync('zip', ['-qry', '../artifact.zip', 'Thing.app'], { cwd: join(dir, 'Payload') });
      await installingApp(join(dir, 'artifact.zip'), 'iPhoneSimulator', install);
      expect(given.pop()).toMatch(/\/Thing\.app$/);
      const archive = join(dir, 'Thing.xcarchive/Products/Applications');
      mkdirSync(archive, { recursive: true });
      execFileSync('cp', ['-R', join(dir, 'Payload/Thing.app'), archive]);
      await installingApp(join(dir, 'Thing.xcarchive'), 'iPhoneSimulator', install);
      expect(given.pop()).toBe(join(archive, 'Thing.app'));
      execFileSync('cp', ['-R', join(dir, 'Payload/Thing.app'), join(dir, 'Payload/Other.app')]);
      execFileSync('zip', ['-qry', '../two.zip', '.'], { cwd: join(dir, 'Payload') });
      await expect(installingApp(join(dir, 'two.zip'), 'iPhoneSimulator', install)).rejects.toThrow(
        /two\.zip holds 2 apps: (Other|Thing)\.app, (Other|Thing)\.app$/,
      );
      execFileSync('zip', ['-qry', 'none.zip', 'Payload/Thing.app/Info.plist'], { cwd: dir });
      await expect(
        installingApp(join(dir, 'none.zip'), 'iPhoneSimulator', install),
      ).rejects.toMatchObject({
        message: expect.stringMatching(/^no \.app in .*none\.zip$/) as unknown,
        hint: expect.stringContaining('one .app at its top') as unknown,
      });
      expect(given).toEqual([]);
    },
  );

  it('refuses what is neither, and an Android app by what it is', async () => {
    await expect(
      installingApp('/no/such.txt', 'iPhoneOS', () => Promise.resolve(undefined)),
    ).rejects.toThrow(/not a local .app bundle, .ipa, .zip or .xcarchive/);
    await expect(
      installingApp('/no/such.aab', 'iPhoneSimulator', () => Promise.resolve(undefined)),
    ).rejects.toThrow('/no/such.aab is an Android app, and this is a simulator');
  });

  it('refuses several files, as an iOS app is one, before any is read', async () => {
    const install = vi.fn(() => Promise.resolve(undefined));
    const e = await installingApp(['/a.ipa', '/a.dm'], 'iPhoneOS', install).catch(
      (x: unknown) => x,
    );
    expect(e).toMatchObject({
      code: 'UNSUPPORTED',
      message: 'an iOS app installs from one .app or .ipa, not 2 files',
    });
    expect(install).not.toHaveBeenCalled();
  });
});

// macOS's plutil reads an app's Info.plist
describe.runIf(hostCan('iOS'))('what a package says of its app, before it is installed', () => {
  const named = (app: string, more: string) => {
    const file = join(app, 'Info.plist');
    writeFileSync(file, readFileSync(file, 'utf8').replace('</dict>', `${more}</dict>`));
  };
  const VERSION =
    '<key>CFBundleShortVersionString</key><string>1.4</string><key>CFBundleVersion</key><string>318</string>';

  it('is its id, its version and its build number, from an .app and from one packed', async () => {
    const { dir, app } = appFor('iPhoneOS');
    named(app, `${VERSION}<key>CFBundleDisplayName</key><string>Thing &amp; Co</string>`);
    const is = { app: 'dev.thing', name: 'Thing & Co', version: '1.4', build: '318' };
    expect(await packageInfo(app, 'iPhoneOS')).toEqual(is);
    expect(await packageInfo(ipaOf(dir), 'iPhoneOS')).toEqual(is);
  });

  it('is its id alone where the build names no version, and not that of an app inside it', async () => {
    const { dir, app } = appFor('iPhoneOS');
    const watch = join(app, 'Watch/Hand.app');
    mkdirSync(watch, { recursive: true });
    writeFileSync(join(watch, 'Info.plist'), plist('WatchOS').replace('dev.thing', 'dev.hand'));
    expect(await packageInfo(ipaOf(dir), 'iPhoneOS')).toEqual({ app: 'dev.thing' });
  });

  it('is refused as its install would be, where this kind of device cannot run it', async () => {
    const { dir, app } = appFor('iPhoneSimulator');
    const why = async (path: string) =>
      (await packageInfo(path, 'iPhoneOS').catch((e: unknown) => e)) as Error;
    expect((await why(app)).message).toMatch(/built for a simulator \(iPhoneSimulator\), not for/);
    expect((await why(join(dir, 'no.apk'))).message).toMatch(/is an Android app, and this is/);
    expect((await why(join(dir, 'gone.app'))).message).toMatch(/^not a local \.app bundle/);
  });

  it('is what each kind of device reads of it', async () => {
    const { app } = appFor('iPhoneSimulator');
    const simulator = new SimulatorApps({} as Simctl, '');
    expect(await simulator.packageInfo(app)).toEqual({ app: 'dev.thing' });
    await expect(new PhoneApps({} as Devicectl).packageInfo(app)).rejects.toThrow(
      'not for an iPhone',
    );
  });
});

describe("an .ipa's bundle id, read on any host", () => {
  it("is the app's own, not that of an app inside it", async () => {
    const { dir, app } = appFor('iPhoneOS');
    const watch = join(app, 'Watch/Hand.app');
    mkdirSync(watch, { recursive: true });
    writeFileSync(join(watch, 'Info.plist'), plist('WatchOS').replace('dev.thing', 'dev.hand'));
    expect(await ipaId(ipaOf(dir))).toBe('dev.thing');
  });

  it('is none of a file that is no .ipa', async () => {
    await expect(ipaId(import.meta.filename)).rejects.toThrow();
  });
});
