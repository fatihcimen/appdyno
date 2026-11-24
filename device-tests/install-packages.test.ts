import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { androidProvider, simulatorProvider } from './workspace.js';
import { type Answer, grantAsInstalled, opsOn, SIM_FIXTURE } from './helpers.js';

/**
 * Every package `manage_app install` takes, the fixture each time, on the simulator APPDYNO_IOS_UDID names and the Android
 * device APPDYNO_ANDROID_SERIAL names; fresh, and kept, on the simulator. Build the fixture first:
 *
 *   (cd android && ./gradlew :fixture:assembleDebug :fixture:bundleDebug)
 *
 * and the simulator's as CONTRIBUTING says. An `.aab` needs bundletool on this Mac, as no one is asked here:
 * `appdyno tools install bundletool`. The fixture stays installed at the end.
 */
const APP = 'dev.appdyno.fixture';
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const SERIAL = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const OUT = join(import.meta.dirname, '../android/fixture/build/outputs');
const APK = join(OUT, 'apk/debug/fixture-debug.apk');
const AAB = join(OUT, 'bundle/debug/fixture-debug.aab');

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

/** A folder of the run's own, with the simulator's fixture in it as `to` lays it out. */
function laidOut(to: string) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-package-'));
  mkdirSync(join(dir, to), { recursive: true });
  cpSync(SIM_FIXTURE, join(dir, to, 'Fixture.app'), { recursive: true });
  return dir;
}

describe.skipIf(!SIMULATOR)("an iOS app's packages on a simulator", () => {
  const { call } = opsOn(simulatorProvider(), SIMULATOR, APP);
  const installs = async (path: string, fresh = false) => {
    const r = ok(await call('manage_app', { action: 'install', path, ...(fresh && { fresh }) }));
    expect(r.data.app).toBe(APP);
    expect(ok(await call('manage_app', { action: 'state' })).data.state).not.toBe('not_installed');
    return r;
  };

  it('installs the app at the top of a .zip, as a CI artifact holds it, and an archive', async () => {
    const zip = laidOut('ci');
    execFileSync('zip', ['-qry', '../artifact.zip', 'Fixture.app'], { cwd: join(zip, 'ci') });
    await installs(join(zip, 'artifact.zip'));
    await installs(join(laidOut('Fixture.xcarchive/Products/Applications'), 'Fixture.xcarchive'));
  }, 180_000);

  it('installs fresh, the app uninstalled first, and keeps the data by default', async () => {
    const r = await installs(SIM_FIXTURE, true);
    expect(r.text.split('\n')[0]).toBe(`uninstalled ${APP} first, with all it kept on the device`);
    expect((await installs(SIM_FIXTURE)).text).not.toContain('uninstalled');
  }, 180_000);

  it('refuses a device build before anything is sent, with what to build instead', async () => {
    const dir = laidOut('Payload');
    execFileSync('plutil', [
      '-replace',
      'CFBundleSupportedPlatforms',
      '-json',
      '["iPhoneOS"]',
      join(dir, 'Payload/Fixture.app/Info.plist'),
    ]);
    const r = await call('manage_app', {
      action: 'install',
      path: join(dir, 'Payload/Fixture.app'),
    });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('is built for an iPhone (iPhoneOS), not for a simulator');
    expect(r.text).toContain('generic/platform=iOS Simulator');
  }, 60_000);
});

describe.skipIf(!SERIAL)('an Android app bundle on a device', () => {
  const { call } = opsOn(androidProvider(), SERIAL, APP);
  afterAll(() => grantAsInstalled(SERIAL));

  it('installs the split set bundletool picks for the device, signed with the debug key, and the APK', async () => {
    for (const f of [APK, AAB])
      if (!existsSync(f))
        throw new Error(
          `build the fixture first, (cd android && ./gradlew :fixture:assembleDebug :fixture:bundleDebug): no ${f}`,
        );
    const r = ok(await call('manage_app', { action: 'install', path: AAB }));
    expect(r.data.app).toBe(APP);
    expect(r.text).toMatch(/bundletool [\d.]+ picked .*base-master\.apk.* for this device/);
    expect(r.text).toContain("signed with this Mac's debug key");
    expect(ok(await call('manage_app', { action: 'state' })).data.state).not.toBe('not_installed');
    ok(await call('manage_app', { action: 'install', path: APK }));
  }, 300_000);

  it('refuses an iOS app by what it is, before anything reaches the device', async () => {
    // where a tool reads, as a package is read nowhere else: its name alone refuses it
    const ipa = join(mkdtempSync(join(tmpdir(), 'appdyno-package-')), 'Fixture.ipa');
    writeFileSync(ipa, '');
    const r = await call('manage_app', { action: 'install', path: ipa });
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toContain('is an iOS app (.ipa), and this is Android');
  }, 60_000);
});
