import { expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidApps } from '../src/apps.js';

it('names an app with two launcher activities by its own, the first, as it is started', async () => {
  // a debug build with LeakCanary: the system lists the app's own activity, then the one LeakCanary adds
  const adb = {
    exec: () => Promise.resolve('package:org.wikipedia.alpha\npackage:dev.app\n'),
  } as unknown as Adb;
  const labels = () =>
    Promise.resolve([
      { id: 'org.wikipedia.alpha', name: 'Wikipedia Alpha' },
      { id: 'dev.app', name: 'Dev' },
      { id: 'org.wikipedia.alpha', name: 'Leaks' },
    ]);
  const apps = new AndroidApps(adb, 'emulator-5560', {} as never, undefined, labels);
  expect(await apps.listApps(false)).toEqual([
    { id: 'dev.app', name: 'Dev' },
    { id: 'org.wikipedia.alpha', name: 'Wikipedia Alpha' },
  ]);
});

it("marks a package of another app's tests, as the fixture's androidTest APK, and no app that tests itself", async () => {
  const said: Record<string, string> = {
    'pm list packages -3': 'package:dev.app\r\npackage:dev.app.test\r\npackage:dev.selfish\r\n',
    'pm list instrumentation': [
      'instrumentation:dev.app.test/androidx.test.runner.AndroidJUnitRunner (target=dev.app)',
      'instrumentation:dev.selfish/.Checks (target=dev.selfish)',
    ].join('\r\n'),
  };
  const adb = {
    exec: (_: string, c: string) => Promise.resolve(said[c.replace(' 2>&1', '')] ?? ''),
  } as unknown as Adb;
  const apps = new AndroidApps(adb, 'emulator-5560', {} as never, undefined, () =>
    Promise.resolve([{ id: 'dev.app', name: 'Dev' }]),
  );
  expect(await apps.listApps(false)).toEqual([
    { id: 'dev.app', name: 'Dev' },
    { id: 'dev.app.test', test: true },
    { id: 'dev.selfish' },
  ]);
});

it("reads an installed app's version and build from what the system says of its package", async () => {
  const said = [
    'Packages:',
    '  Package [dev.app] (a1b2c3):',
    '    versionCode=42 minSdk=24 targetSdk=35',
    '    versionName=1.4.2-beta',
    '    lastUpdateTime=2026-12-30 23:10:04',
    '    firstInstallTime=2026-12-01 10:00:00',
  ].join('\n');
  const answering = (out: string) =>
    new AndroidApps(
      { exec: () => Promise.resolve(out) } as unknown as Adb,
      'emulator-5560',
      {} as never,
      undefined,
      () => Promise.resolve([]),
    );
  expect(await answering(said).appInfo('dev.app')).toEqual({
    ...{ version: '1.4.2-beta', build: '42' },
    // an install over it changes this alone, where the version stays
    installed: '2026-12-30 23:10:04',
  });
  expect(await answering('Unable to find package: dev.app').appInfo('dev.app')).toEqual({});
});
