import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider, simulatorProvider } from './workspace.js';
import { type Answer, opsOn } from './helpers.js';

/**
 * A React Native debug build under Metro, on the emulator APPDYNO_RN_ANDROID_SERIAL names and the simulator
 * APPDYNO_RN_IOS_UDID names, names of its own so that no sweep of a device takes it, each run only where APPDYNO_RN_DIR
 * holds its build: the project Metro serves, made outside git from fixtures/react-native/ over React Native's own
 * template, its packages from npm alone and iOS's frameworks
 * from Maven Central alone. Android's come from Gradle's cache, which on the Mac it was made on lacked one jar,
 * androidx.collection:collection-jvm:1.4.4's: it was fetched once by a build of that module alone, google() its one
 * repository and filtered to that module, so nothing else could come in; every build after is offline.
 *
 *   npx @react-native-community/cli@20.2.0 init RnFixture --version 0.88.1 --package-name dev.appdyno.rnfixture \
 *     --skip-install --skip-git-init true --pm npm --directory rn-fixture
 *   cp -R fixtures/react-native/. rn-fixture/ && cd rn-fixture
 *   npm ci --ignore-scripts                     # no package of it has an install script
 *   # Gradle 9.9.1, the repo's, with kotlin-metadata.gradle for it; Metro on 8082, so the two platforms' sweeps never
 *   # share one
 *   (cd android && ./gradlew --offline :app:assembleDebug -PreactNativeArchitectures=arm64-v8a \
 *     -PreactNativeDevServerPort=8082 -Pandroid.builder.sdkDownload=false --init-script kotlin-metadata.gradle)
 *   # android/app/build/outputs/apk/debug/app-debug.apk
 *   # by Swift Package Manager, no CocoaPods; the debug frameworks alone, as `spm add` would fetch release's too, and
 *   # a Debug build never links the Release slot they stand in
 *   export RCT_REACT_NATIVE_MAVEN_MIRROR_ENABLED=0 ART=$PWD/ios/build/spm-artifacts
 *   node node_modules/react-native/scripts/spm/download-spm-artifacts.js --version 0.88.1 --flavor debug \
 *     --output $ART/debug && ln -sfn debug $ART/release
 *   # the template's project comes wired for CocoaPods, which `spm add` refuses: its own advice is to unwire it by hand
 *   sed -i '' -E '/Pods-RnFixture\.(debug|release)\.xcconfig|libPods-RnFixture\.a/d;
 *     /^[[:space:]]+[0-9A-F]+ \/\* \[CP\] [A-Za-z .]+ \*\/,$/d' ios/RnFixture.xcodeproj/project.pbxproj
 *   (cd ios && node ../node_modules/react-native/cli.js spm add --artifacts $ART --download skip --yes)
 *   xcodebuild -project ios/RnFixture.xcodeproj -scheme RnFixture -configuration Debug -sdk iphonesimulator \
 *     -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/build ARCHS=arm64 build
 *   # ios/build/Build/Products/Debug-iphonesimulator/RnFixture.app
 *
 * APPDYNO_ALLOW_WRITE names APPDYNO_RN_DIR too, as a server is started on a project outside its folder. The suite starts
 * Metro from APPDYNO_RN_DIR, and stops it at the end: on 8082 for Android, the port its build has, and
 * on 8083 for iOS, which each launch gives the app as RCT_jsLocation, as 8081, the build's own, is often held by
 * something else: a proxy on the Mac it was first run on.
 */
const DIR = process.env.APPDYNO_RN_DIR ?? '';
const APP = 'dev.appdyno.rnfixture';
const SUITES = [
  {
    on: 'an emulator',
    platform: 'android',
    device: process.env.APPDYNO_RN_ANDROID_SERIAL ?? '',
    built: join(DIR, 'android/app/build/outputs/apk/debug/app-debug.apk'),
    port: 8082,
    launch: {},
    menuBy: 'the menu key',
    provider: () => androidProvider(new Adb()),
  },
  {
    on: 'a simulator',
    platform: 'ios',
    device: process.env.APPDYNO_RN_IOS_UDID ?? '',
    built: join(DIR, 'ios/build/Build/Products/Debug-iphonesimulator/RnFixture.app'),
    port: 8083,
    // read from the app's defaults, which a launch's arguments are over, before the 8081 compiled into React
    launch: { args: ['-RCT_jsLocation', 'localhost:8083'] },
    menuBy: 'a shake of the simulator',
    provider: simulatorProvider,
  },
];

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

const status = (port: number) =>
  fetch(`http://localhost:${String(port)}/status`, { signal: AbortSignal.timeout(2_000) })
    .then((r) => r.text())
    .catch(() => '');

/**
 * What keeps Metro to this Mac. Its start fetches React Native DevTools' app from GitHub, which RNDT_DEV skips and no
 * case opens, and asks GitHub for a newer release, which nothing turns off: that request goes to a proxy that is not
 * there, and fails as a check offline does. Requests to this Mac go direct.
 */
const OFFLINE = {
  RNDT_DEV: '1',
  NODE_USE_ENV_PROXY: '1',
  HTTPS_PROXY: 'http://127.0.0.1:9',
  HTTP_PROXY: 'http://127.0.0.1:9',
  NO_PROXY: 'localhost,127.0.0.1,::1',
};

/** Metro from the fixture's own project, on a port nothing else holds, once it answers; what it says, in a file. */
async function startMetro(port: number) {
  expect(await status(port), `port ${String(port)} is taken by something else`).toBe('');
  const log = join(tmpdir(), `appdyno-rn-metro-${String(port)}.log`);
  const out = openSync(log, 'w');
  console.log(`Metro's output: ${log}`);
  // a test's NODE_ENV, which vitest sets, stops Metro's start: it asks for its DevTools launcher to be mocked
  const { NODE_ENV: _, ...env } = process.env;
  const metro = spawn(
    process.execPath,
    ['node_modules/react-native/cli.js', 'start', '--port', String(port)],
    { cwd: DIR, detached: true, stdio: ['ignore', out, out], env: { ...env, ...OFFLINE } },
  );
  const end = Date.now() + 60_000;
  while ((await status(port)) !== 'packager-status:running') {
    if (Date.now() > end || metro.exitCode !== null) throw new Error(`no Metro on ${String(port)}`);
    await new Promise((done) => setTimeout(done, 500));
  }
  return metro;
}

/** Metro and the workers it started, which share its group. */
const stopMetro = (metro: ChildProcess | undefined) => {
  if (metro?.pid && metro.exitCode === null) process.kill(-metro.pid, 'SIGTERM');
};

for (const s of SUITES)
  describe.skipIf(!(s.device && DIR && existsSync(s.built)))(
    `a React Native debug build on ${s.on}`,
    () => {
      const t = opsOn(s.provider(), s.device, APP);
      const metro = `localhost:${String(s.port)}`;
      let server: ChildProcess | undefined;
      const start = async () => {
        ok(await t.call('launch_app', { restart: true, ...s.launch, read: 'none' }));
        ok(await t.call('check_element', { selector: { text: 'Taps: 0' }, timeoutMs: 15_000 }));
      };

      beforeAll(async () => {
        server = await startMetro(s.port);
        // its first bundle is made before the app asks, which then loads in seconds
        await fetch(`http://${metro}/index.bundle?platform=${s.platform}&dev=true`);
        // an emulator reaches this Mac as 10.0.2.2, and any other Android device by the port given back
        if (s.platform === 'android')
          await new Adb().run([
            '-s',
            s.device,
            'reverse',
            `tcp:${String(s.port)}`,
            `tcp:${String(s.port)}`,
          ]);
        ok(await t.call('manage_app', { action: 'install', path: s.built }));
        // Android 17 asks for local network access at a debug build's first launch, as React Native's dev support
        // requests it before it reaches Metro, and nothing loads until it is answered; an older one asks nothing
        if (s.platform === 'android') {
          ok(await t.call('launch_app', { restart: true, read: 'none' }));
          const end = Date.now() + 15_000;
          let r = await t.call('answer_alert', { answer: 'allow', read: 'none' });
          while (r.error && Date.now() < end) {
            await new Promise((done) => setTimeout(done, 500));
            r = await t.call('answer_alert', { answer: 'allow', read: 'none' });
          }
          console.log(`local network access: ${r.text}`);
        }
      }, 300_000);
      afterAll(() => {
        t.ctx.close();
        stopMetro(server);
      });

      it('waits at its launch for what its code draws, from the bundle Metro serves', async () => {
        const launched = ok(await t.call('launch_app', { restart: true, ...s.launch }));
        expect(launched.text).not.toContain('the screen lists nothing');
        ok(await t.call('check_element', { selector: { text: 'Taps: 0' }, timeoutMs: 15_000 }));
      }, 120_000);

      it('takes its elements by their testID and words: a button, a field and a row far down a list', async () => {
        await start();
        ok(await t.call('check_element', { selector: { id: 'add' }, timeoutMs: 5_000 }));
        ok(await t.call('tap_screen', { selector: { text: 'Add one' }, read: 'none' }));
        ok(
          await t.call('check_element', {
            selector: { id: 'taps', text: 'Taps: 1' },
            timeoutMs: 5_000,
          }),
        );
        // submitted, which lets the field go and its keyboard with it: Android's covers the list's last rows, and on
        // iOS a touch outside a React Native field does not close its keyboard
        ok(
          await t.call('type_text', {
            text: 'Ada',
            selector: { id: 'name' },
            submit: true,
            read: 'none',
          }),
        );
        ok(await t.call('check_element', { selector: { text: 'Hello, Ada' }, timeoutMs: 5_000 }));
        ok(
          await t.call('swipe_screen', {
            direction: 'up',
            until: { text: 'Row 100' },
            maxSwipes: 20,
          }),
        );
      }, 120_000);

      if (s.platform === 'ios')
        it('is React Native by its bundle, with no view probe in it', async () => {
          await start();
          const r = await t.call('read_screen', { views: true });
          expect(r.text).toContain('app-level, by its bundle: React Native');
        }, 120_000);

      it('is React Native by the view its screen hangs from', async () => {
        if (s.platform === 'ios') {
          ok(await t.call('launch_app', { restart: true, ...s.launch, probe: true, read: 'none' }));
          ok(await t.call('check_element', { selector: { text: 'Taps: 0' }, timeoutMs: 15_000 }));
        } else await start();
        const r = ok(await t.call('read_screen', { views: true }));
        expect(r.data.framework).toBe('React Native');
      }, 120_000);

      it('lists the app connected to Metro', async () => {
        await start();
        const r = ok(await t.call('inspect_app', { action: 'rn_targets', metro }));
        expect(r.data.targets?.length).toBeGreaterThan(0);
        expect(r.text).toContain(APP);
      }, 60_000);

      it('reads its console, what it logged before anyone listened too, a credential hidden', async () => {
        await start();
        ok(await t.call('tap_screen', { selector: { text: 'Add one' }, read: 'none' }));
        const r = ok(await t.call('inspect_app', { action: 'rn_logs', metro, ms: 2_000 }));
        console.log(r.text);
        expect(r.text).toContain('log: rn-fixture up');
        expect(r.text).toContain('log: tapped 1');
        // a header's value hidden to the end of its line, its scheme too
        expect(r.text).toContain('log: authorization: •••');
        expect(r.text).not.toContain('fixture-secret-token');
      }, 60_000);

      it('reloads its code, which starts its count again', async () => {
        await start();
        ok(await t.call('tap_screen', { selector: { text: 'Add one' }, read: 'none' }));
        ok(await t.call('check_element', { selector: { text: 'Taps: 1' }, timeoutMs: 5_000 }));
        const r = ok(await t.call('inspect_app', { action: 'rn_reload', metro }));
        // which way it went: Metro's own route, or the runtime's where Metro has none
        console.log(r.text);
        expect(r.text).toMatch(/^reloaded (through Metro|\S+)$/);
        ok(await t.call('check_element', { selector: { text: 'Taps: 0' }, timeoutMs: 15_000 }));
      }, 60_000);

      it("opens React Native's dev menu by the device's own way", async () => {
        await start();
        const r = ok(await t.call('inspect_app', { action: 'rn_dev_menu', metro }));
        expect(r.text).toBe(
          `the React Native dev menu was asked for by ${s.menuBy}, and it is on the screen`,
        );
      }, 60_000);
    },
  );
