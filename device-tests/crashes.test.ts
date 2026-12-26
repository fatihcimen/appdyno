import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Adb, androidProvider, simulatorProvider, sleep } from './workspace.js';
import {
  keepCrashReports,
  keepSimulatorCrashReports,
  opsOn,
  type Call,
  SIM_FIXTURE,
} from './helpers.js';

/**
 * A real crash on the fixture, found by `crashes`, then named from a real symbol file: a function that only
 * that file can name, in a library or a binary that has lost it. Android: the fixture as `assembleDebug`
 * leaves it, whose APK holds a stripped library, on the device APPDYNO_ANDROID_SERIAL names; this needs a
 * tombstone, which a device keeps 6 of in some minutes, so each crash lets it keep the next. A simulator
 * (APPDYNO_IOS_UDID) needs a stripped Release build with its dSYM beside it, in APPDYNO_IOS_RELEASE_BUILD:
 *
 *   xcodebuild build -project ios/Appdyno.xcodeproj -target Fixture -configuration Release \
 *     -sdk iphonesimulator ARCHS=arm64 ONLY_ACTIVE_ARCH=NO DEBUG_INFORMATION_FORMAT=dwarf-with-dsym \
 *     DEPLOYMENT_POSTPROCESSING=YES STRIP_INSTALLED_PRODUCT=YES PRODUCT_NAME=FixtureRelease \
 *     PRODUCT_MODULE_NAME=Fixture SYMROOT=<dir>
 *
 * Its process is FixtureRelease: macOS keeps some 25 reports a day of one process's crash of one kind, which the Debug
 * fixture's crashes in a day of sweeps use up.
 * The Debug build goes back on the simulator at the end, for the suites that need it.
 */
const APP = 'dev.appdyno.fixture';
const ANDROID = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const SIMULATOR = process.env.APPDYNO_IOS_UDID ?? '';
const RELEASE = process.env.APPDYNO_IOS_RELEASE_BUILD;
/** An install in a hook, inside the hook's 180 s with the rest of it. */
const INSTALL_MS = 120_000;
const LIBS = join(
  import.meta.dirname,
  '../android/fixture/build/intermediates/merged_native_libs/debug/mergeDebugNativeLibs/out/lib',
);

/** Crashes the fixture by a button of its crash screen, and waits for a report that says `shows`. */
const crash = async (call: Call, button: string, shows: RegExp) => {
  const since = new Date().toISOString();
  await call('manage_app', { action: 'stop' });
  await call('launch_app');
  await call('open_link', { url: 'appdyno-fixture://open/crash' });
  await call('check_element', { selector: { id: button }, timeoutMs: 8_000 });
  await call('tap_screen', { selector: { id: button } });
  for (let i = 0; i < 40; i++) {
    const { data } = await call('read_logs', { source: 'crashes', since });
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a refusal's data has no reports
    if (data.reports?.some((r) => shows.test(`${r.reason}\n${String(r.detail)}`))) return since;
    await sleep(500);
  }
  throw new Error('no report of the crash');
};

const report = async (call: Call, since: string, symbols?: string) => {
  const r = await call('read_logs', { source: 'crashes', since, ...(symbols && { symbols }) });
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a refusal's data has no reports
  return { ...r, report: r.data.reports?.[0] };
};

describe.skipIf(!ANDROID)('a crash on an emulator', () => {
  let call: Call;
  beforeAll(() => {
    call = opsOn(androidProvider(new Adb()), ANDROID, APP).call;
  });
  beforeEach(() => keepCrashReports(ANDROID));
  // an emulator's crash dialog holds the crashed process, and the next suite would read the dialog for the app
  afterAll(() => execFileSync('adb', ['-s', ANDROID, 'shell', 'am', 'force-stop', APP]));

  it('finds a native crash, and only its symbols name the function', async () => {
    const since = await crash(call, 'crash_native', /signal 11/);
    const bare = await report(call, since);
    assert(bare.report);
    expect(bare.report.detail).toContain('signal 11 (SIGSEGV)');
    expect(bare.report.detail).toContain('libfixture_native.so');
    expect(bare.report.detail).not.toContain('fixture_native_crash');
    expect(bare.report.symbolicated).toBeUndefined();

    const named = await report(call, since, LIBS);
    assert(named.report);
    expect(named.report.detail).toMatch(
      /#00 libfixture_native\.so fixture_native_crash crash\.c:4:\d+/,
    );
    expect(named.report.detail).toContain('Java_dev_appdyno_fixture_Native_crash crash.c:7');
    expect(named.data.note).toBeUndefined();
    assert(named.report.symbolicated);
    expect(readFileSync(named.report.symbolicated, 'utf8')).toContain('fixture_native_crash');

    // the same library for another ABI is another build, with its own id
    const other = await report(call, since, join(LIBS, 'x86_64'));
    expect(other.data.note).toMatch(
      /libfixture_native\.so: the crash is of build \w+, these symbols of \w+/,
    );
    assert(other.report);
    expect(other.report.detail).not.toContain('fixture_native_crash');

    const none = await call('read_logs', { source: 'crashes', since, symbols: join(LIBS, 'none') });
    expect(none.data.code).toBe('NOT_FOUND');
    expect(none.text).toContain('no such file or folder');
    // a folder outside where a tool reads is refused before it is looked for
    const outside = await call('read_logs', { source: 'crashes', since, symbols: '/no/such' });
    expect(outside.data.code).toBe('POLICY_DENIED');
  });

  it('says a crash with no tombstone has nothing to name', async () => {
    const since = await crash(call, 'crash', /CRASH/);
    const r = await report(call, since, LIBS);
    assert(r.report);
    expect(r.report.symbolicated).toBeUndefined();
    expect(r.data.note).toContain('only a native crash leaves a tombstone');
  });
});

describe.skipIf(!SIMULATOR || !RELEASE)('a crash on a simulator', () => {
  let call: Call;
  const build = join(RELEASE ?? '', 'Release-iphonesimulator');
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-dsym-'));
  const other = join(dir, 'other.dSYM');

  beforeAll(() => {
    expect(existsSync(join(build, 'FixtureRelease.app.dSYM'))).toBe(true);
    keepSimulatorCrashReports();
    // in its time, as each install here: a sync wait holds the event loop, and the hook's timeout with it
    execFileSync('xcrun', ['simctl', 'install', SIMULATOR, join(build, 'FixtureRelease.app')], {
      timeout: INSTALL_MS,
    });
    // a real dSYM of another binary: what a stale one looks like
    const source = join(dir, 'other.c');
    writeFileSync(source, 'int main(void) { return 0; }\n');
    const binary = join(dir, 'other');
    // in two steps: dsymutil reads the debug information from the object file, which one step would delete
    execFileSync('xcrun', ['clang', '-g', '-arch', 'arm64', '-c', source, '-o', `${binary}.o`]);
    execFileSync('xcrun', ['clang', '-arch', 'arm64', `${binary}.o`, '-o', binary]);
    execFileSync('xcrun', ['dsymutil', binary, '-o', other]);
    call = opsOn(simulatorProvider(), SIMULATOR, APP).call;
  });
  afterAll(() => {
    if (existsSync(SIM_FIXTURE))
      execFileSync('xcrun', ['simctl', 'install', SIMULATOR, SIM_FIXTURE], { timeout: INSTALL_MS });
  });

  it('finds a crash, and only the dSYM with its UUID names the function', async () => {
    const since = await crash(call, 'crash', /EXC_BREAKPOINT/);
    const bare = await report(call, since);
    assert(bare.report);
    expect(bare.report.reason).toContain('EXC_BREAKPOINT');
    expect(bare.report.detail).toMatch(/^FixtureRelease$/m);
    expect(bare.report.detail).not.toContain('fixtureCrash');

    for (const symbols of [build, join(build, 'FixtureRelease.app.dSYM')]) {
      const named = await report(call, since, symbols);
      assert(named.report);
      expect(named.report.detail).toContain('FixtureRelease fixtureCrash(_:)');
      expect(named.data.note).toBeUndefined();
      assert(named.report.symbolicated);
      expect(readFileSync(named.report.symbolicated, 'utf8')).toContain('fixtureCrash');
    }

    const wrong = await report(call, since, other);
    assert(wrong.report);
    expect(wrong.report.detail).not.toContain('fixtureCrash');
    expect(wrong.report.symbolicated).toBeUndefined();
    expect(wrong.data.note).toMatch(
      /no dSYM for FixtureRelease [0-9a-f-]+: .*other\.dSYM has other /,
    );
    expect(wrong.data.note).not.toContain('Gestures');
  });

  it('refuses a path with no dSYM', async () => {
    // where a tool reads, as a path outside it is refused before it is looked for
    const none = await call('read_logs', {
      source: 'crashes',
      symbols: join(tmpdir(), 'appdyno-no-such.dSYM'),
    });
    expect(none.data.code).toBe('NOT_FOUND');
    const empty = await call('read_logs', {
      source: 'crashes',
      symbols: mkdtempSync(join(tmpdir(), 'appdyno-none-')),
    });
    expect(empty.text).toContain('no .dSYM under');
  });
});
