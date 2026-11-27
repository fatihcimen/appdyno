import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');
const SCRIPT = join(root, 'scripts/device-suites.mjs');
const suites = join(root, 'device-tests');

const run = (...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const on = (serial: string) => {
  const [variable, ...files] = run('of', serial).stdout.trim().split('\n');
  return { variable, files };
};

const SIMULATOR = '00000000-0000-4000-8000-000000000001';
const IPHONE = '00001234-0123456789ABCDEF';

/** Each names its own device, by a variable of its own: nothing here can take it for one device alone. */
const OWN_GATE = [
  'apple-watch.test.ts',
  'certificate.test.ts',
  'hub-clients-dock.test.ts',
  'hub-look.test.ts',
  'hub.clients.test.ts',
  'hub.connect.sim.test.ts',
  'hub.connect.test.ts',
  'hub.driving.test.ts',
  'hub.paths.test.ts',
  'hub.pool.test.ts',
  'hub.room.test.ts',
  'hub.shared.test.ts',
  'iphone-pair.lan.test.ts',
  'mirror.pair.test.ts',
  'netpane-look.test.ts',
  'netpane-messages.test.ts',
  'netpane-shared.test.ts',
  'pool.test.ts',
  'several-devices.test.ts',
  'soak.test.ts',
  'trace-temp.test.ts',
  'views-pane.test.ts',
];

describe('which suites a device can take', () => {
  it('goes by the kind of id it was given', () => {
    expect(on('emulator-5612').variable).toBe('APPDYNO_ANDROID_SERIAL');
    expect(on('EXAMPLE0SERIAL00').variable).toBe('APPDYNO_ANDROID_SERIAL');
    expect(on(SIMULATOR).variable).toBe('APPDYNO_IOS_UDID');
    expect(on(IPHONE).variable).toBe('APPDYNO_IPHONE_UDID');
  });

  it('lists the files that read its variable, and only those', () => {
    const android = on('emulator-5612').files;
    expect(android).toContain('device-tests/android.test.ts');
    expect(android).toContain('device-tests/mirror.android.test.ts');
    expect(android).not.toContain('device-tests/ios.test.ts');
    expect(on(SIMULATOR).files).toContain('device-tests/mirror.simulator.test.ts');
    expect(on(IPHONE).files).toContain('device-tests/iphone.test.ts');
    // by helpers.ts's IPHONE, which reads the variable there
    expect(on(IPHONE).files).toContain('device-tests/keys.test.ts');
  });

  it('leaves no suite with no place: a device takes it, or it gates itself and is named here', () => {
    const taken = new Set(
      ['emulator-5612', SIMULATOR, IPHONE].flatMap((serial) =>
        on(serial).files.map((f) => f.replace('device-tests/', '')),
      ),
    );
    const all = readdirSync(suites).filter((f) => f.endsWith('.test.ts'));
    expect(all.filter((f) => !taken.has(f)).sort()).toEqual(OWN_GATE);
  });

  it("gives a phone's radios, lock and fingerprint to an emulator alone, as a phone named on Android is a person's", () => {
    // the sources, beside which a folder of flows stands
    const ungated = readdirSync(suites).filter((f) => {
      if (!f.endsWith('.ts')) return false;
      const text = readFileSync(join(suites, f), 'utf8');
      return (
        text.includes('APPDYNO_ANDROID_SERIAL') &&
        /'(airplane|mobile_data)'|'enroll'|set-pin/.test(text) &&
        !text.includes("startsWith('emulator-')")
      );
    });
    expect(ungated).toEqual([]);
  });

  it('names in the docs each suite that gates itself', () => {
    const row = /\| only when named, each by its own gate +\| ([^|]+)\|/.exec(
      readFileSync(join(root, 'docs/reference/ci.md'), 'utf8'),
    )?.[1];
    const named = [...(row ?? '').matchAll(/`([^`]+)`/g)].map((m) => `${String(m[1])}.test.ts`);
    expect(named.sort()).toEqual(OWN_GATE);
  });

  it('is counted in the docs as it lists them', () => {
    const said = /(\d+) on Android, (\d+) on a simulator, (\d+) on an iPhone/.exec(
      readFileSync(join(root, 'docs/reference/ci.md'), 'utf8'),
    );
    expect(said?.slice(1).map(Number)).toEqual(
      ['emulator-5612', SIMULATOR, IPHONE].map((serial) => on(serial).files.length),
    );
  });

  it('refuses a call with nothing to go by', () => {
    expect(run('of').status).toBe(2);
    expect(run().status).toBe(2);
  });
});

describe('a run of a suite', () => {
  const report = (counts: Record<string, unknown>) => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-suites-')), 'report.json');
    writeFileSync(file, JSON.stringify(counts));
    return run('check', file);
  };

  it('that skipped all it holds is told from one that passed', () => {
    const none = report({ numPassedTests: 0, numFailedTests: 0, numTotalTests: 21 });
    expect(none.status).toBe(3);
    expect(none.stdout).toContain('ran nothing: all 21 tests skipped');
  });

  it("that skipped all it holds names each test it skipped, as its step's log is where a sweep is read", () => {
    const none = report({
      numPassedTests: 0,
      numFailedTests: 0,
      numTotalTests: 2,
      testResults: [
        {
          assertionResults: [
            { status: 'skipped', fullName: 'a fold on a foldable emulator folds' },
            { status: 'pending', fullName: 'a fold on a foldable simulator folds' },
          ],
        },
      ],
    });
    expect(none.stdout).toBe(
      'ran nothing: all 2 tests skipped\n  a fold on a foldable emulator folds\n  a fold on a foldable simulator folds\n',
    );
  });

  it('that ran anything is left to its own exit code', () => {
    expect(report({ numPassedTests: 1, numFailedTests: 0, numTotalTests: 21 }).status).toBe(0);
    expect(report({ numPassedTests: 0, numFailedTests: 1, numTotalTests: 21 }).status).toBe(0);
  });
});

/** An SDK folder for ANDROID_HOME: empty, or with an adb that is this shell script. */
const sdkWith = (adb?: string) => {
  const sdk = mkdtempSync(join(tmpdir(), 'appdyno-sdk-'));
  if (adb !== undefined) {
    mkdirSync(join(sdk, 'platform-tools'));
    writeFileSync(join(sdk, 'platform-tools/adb'), `#!/bin/sh\n${adb}\n`);
    chmodSync(join(sdk, 'platform-tools/adb'), 0o755);
  }
  return sdk;
};
/** None of this Mac's own tools: no adb, no mise, no node. */
const BARE = { PATH: '/usr/bin:/bin', HOME: tmpdir(), DEVELOPER_DIR: '/none' };
/** What ci.sh is made of, sourced by itself: `script` runs after it. */
const lib = (script: string, env: Record<string, string> = {}) =>
  spawnSync('zsh', ['-c', `source ${join(root, 'scripts/ci-lib.sh')} || exit 99\n${script}`], {
    encoding: 'utf8',
    cwd: mkdtempSync(join(tmpdir(), 'appdyno-ci-')),
    env: { ...BARE, ...env },
  });

describe('ci.sh', () => {
  const ci = join(root, 'scripts/ci.sh');

  it('parses', () => {
    expect(spawnSync('zsh', ['-n', ci], { encoding: 'utf8' }).stderr).toBe('');
  });

  it('will not run the iPhone suites with no fixture, before it starts anything', () => {
    const { APPDYNO_IPHONE_FIXTURE_APP: _left, ...env } = process.env;
    const r = spawnSync('zsh', [ci, '--iphone', IPHONE], { encoding: 'utf8', env });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('APPDYNO_IPHONE_FIXTURE_APP');
  });

  it("keeps a release's evidence of one device it sweeps, and says so before it starts anything", () => {
    const r = spawnSync('zsh', [ci, '--release-evidence'], { encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--release-evidence takes --all-on <serial>');
    // its soak goes through the same check as every suite, and its run into the evidence, passed or not
    const text = readFileSync(ci, 'utf8');
    expect(text).toContain('step soak ran soak device-tests/soak.test.ts');
    expect(text).toMatch(
      /\n {2}mise exec -- node \S+release-evidence\.mjs add \.ci\/runs\/\$stamp\.json \$all_on \$head/,
    );
  });

  it("keeps no evidence of the Android smoke's run, which skips every gate before the devices", () => {
    const r = spawnSync(
      'zsh',
      [ci, '--release-evidence', '--all-on', 'emulator-5554', '--smoke-android', 'emulator-5554'],
      { encoding: 'utf8', env: BARE },
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('--release-evidence goes with no --smoke-android');
  });

  it('has every suite it names, as a path that moved would pass by skipping', () => {
    const named = [...readFileSync(ci, 'utf8').matchAll(/device-tests\/([\w.-]+\.test\.ts)/g)];
    expect(named.length).toBeGreaterThan(5);
    const all = readdirSync(suites);
    expect(named.map((m) => must(m[1], 'a suite')).filter((f) => !all.includes(f))).toEqual([]);
  });

  it('measures with the host to itself, and postpones a step that measured nothing on a busy host', () => {
    const text = readFileSync(ci, 'utf8');
    expect(text).toMatch(/measured\(\) \{[^}]*scripts\/host-gate\.mjs/);
    expect(text.match(/step \S+-perf measured /g)).toHaveLength(2);
    expect(readFileSync(join(root, 'scripts/ci-lib.sh'), 'utf8')).toContain(
      "grep -q 'inconclusive: host busy'",
    );
    expect(text).not.toMatch(/APPDYNO_(BUSY|LOCK)_FILE/);
    // a suite's own measure under the gate is the gate's, where it waited for the gate to end
    expect(readFileSync(join(root, 'scripts/host-gate.mjs'), 'utf8')).toMatch(
      /\[MEASURE_PID\]: String\(process\.pid\)/,
    );
  });

  it("runs the Android smoke alone, on what its job built, and leaves Google's search out alone", () => {
    const text = readFileSync(ci, 'utf8');
    // none of the gates: its job built and checked the tree
    expect(text).toMatch(/\nif \[\[ -z \$smoke \]\]; then\n {2}step install /);
    const smoke = /\nif \[\[ -n \$smoke \]\]; then\n([^]*?)\nfi\n/.exec(text)?.[1] ?? '';
    const run = /step smoke-android ran smoke-android -t '([^']+)' (.+)/.exec(smoke);
    expect(run?.[2]?.split(' ')).toEqual(
      ['android', 'keys', 'flows-ci', 'run-report'].map((s) => `device-tests/${s}.test.ts`),
    );
    const only = new RegExp(must(run?.[1], 'its pattern'));
    expect(only.test('keys on Android opens Spotlight by name')).toBe(false);
    expect(only.test('keys on Android opens Control Center by name, and reads what it shows')).toBe(
      true,
    );
    expect(
      only.test(
        'android agent on a device a dropped adb connection: a read waits for the device and finds the running agent again',
      ),
    ).toBe(true);
    // the case it leaves out is there to be left out
    expect(readFileSync(join(suites, 'keys.test.ts'), 'utf8')).toContain(
      "it('opens Spotlight by name'",
    );
    expect(smoke).toMatch(
      /step smoke-summary \$mx node scripts\/device-summary\.mjs \$smoke \.ci\/logs\/\$stamp-smoke-android\.json /,
    );
    // its folder is there before the suites, as a failed case's screen is written into it
    expect(smoke).toMatch(
      /rm -rf \$APPDYNO_SMOKE_OUT\n {2}mkdir -p \$APPDYNO_SMOKE_OUT\n {2}step fixture-install /,
    );
  });

  it('goes through the check that tells nothing from a pass, on every suite it names', () => {
    const text = readFileSync(ci, 'utf8');
    expect(text.match(/vitest run --config/g)).toHaveLength(1);
    expect(text).toMatch(/ran\(\) \{[^]*device-suites\.mjs check/);
  });
});

describe('what ci.sh asks of adb before an Android run', () => {
  const drawn = (adb: string | undefined) =>
    lib('hardware_gpu emulator-5554', { ANDROID_HOME: sdkWith(adb) });

  it('takes an emulator that draws on the host GPU, by the adb of the SDK', () => {
    const r = drawn(
      'echo "GLES: Google (Apple), Android Emulator OpenGL ES Translator (Apple M3)"',
    );
    expect([r.status, r.stderr]).toEqual([0, '']);
  });

  it('refuses one that draws in software', () => {
    const r = drawn('echo "GLES: Google (SwiftShader), Android Emulator OpenGL ES Translator"');
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('emulator-5554 draws in software (SwiftShader)');
  });

  it('refuses one that does not say how it draws: not reached, or no GLES line', () => {
    for (const adb of ['echo "error: device offline" >&2; exit 1', 'echo "Build configuration:"']) {
      const r = drawn(adb);
      expect(r.status, adb).toBe(2);
      expect(r.stderr).toContain('emulator-5554 does not say how it draws');
    }
  });
});

describe('an Android run of ci.sh with no adb', () => {
  it('is told from one with it, by where appdyno looks for the SDK', () => {
    const sdk = sdkWith();
    const none = lib('need_adb', { ANDROID_HOME: sdk });
    expect(none.status).toBe(2);
    expect(none.stderr).toContain(`no adb in ${sdk}/platform-tools, nor on the PATH`);
    expect(lib('need_adb', { ANDROID_HOME: sdkWith('exit 0') }).status).toBe(0);
  });

  it('ends before its first step, whichever option named the device', () => {
    // node, by which --all-on learns the kind of its device
    const PATH = `${dirname(process.execPath)}:${BARE.PATH}`;
    for (const option of ['--device', '--smoke-android', '--all-on']) {
      const r = spawnSync('zsh', [join(root, 'scripts/ci.sh'), option, 'emulator-5554'], {
        encoding: 'utf8',
        env: { ...BARE, PATH, ANDROID_HOME: sdkWith() },
      });
      expect([option, r.status, r.stdout]).toEqual([option, 2, '']);
      expect(r.stderr).toContain('no adb in ');
    }
  });
});

describe("ci.sh's steps and its exit", () => {
  /** Steps run as ci.sh runs them, in a folder of their own: each line they print, their record, and the run's exit. */
  const run = (...steps: string[]) => {
    const r = lib(
      [
        'stamp=T results=() failed=0 postponed=0 sweeping=0',
        'mkdir -p .ci/logs',
        ...steps,
        'print -r -- "[${(j:,:)results}]"',
        'verdict',
      ].join('\n'),
    );
    const lines = r.stdout.trim().split('\n');
    const record = JSON.parse(must(lines.pop(), 'the record')) as Record<string, unknown>[];
    return { lines, record, status: r.status, stderr: r.stderr };
  };
  const BUSY = `zsh -c 'echo "inconclusive: host busy"; exit 3'`;

  it('passes a run whose steps all passed, each with its exit and its seconds in the record', () => {
    const r = run('step one true', 'step two true');
    expect(r.lines).toEqual([
      expect.stringMatching(/^ok {3}one \(\ds\)$/),
      expect.stringMatching(/^ok {3}two \(\ds\)$/),
    ]);
    expect(r.record).toEqual([
      { step: 'one', exit: 0, seconds: expect.any(Number) as number },
      { step: 'two', exit: 0, seconds: expect.any(Number) as number },
    ]);
    expect([r.status, r.stderr]).toEqual([0, '']);
  });

  it('fails a run in which one step failed, goes on to the next, and keeps what the step said in its log', () => {
    const r = run(
      `step bad zsh -c 'echo broke; exit 7'`,
      'step after true',
      'cat .ci/logs/T-bad.log',
    );
    expect(r.lines).toEqual([
      expect.stringMatching(/^FAIL bad \(\ds\): \.ci\/logs\/T-bad\.log$/),
      expect.stringMatching(/^ok {3}after /),
      'broke',
    ]);
    expect(r.record.map((s) => s.exit)).toEqual([7, 0]);
    expect(r.status).toBe(1);
  });

  it('exits 3 on a run with nothing failed and a measure postponed on a busy host, and 1 where a step failed too', () => {
    const r = run(`step perf ${BUSY}`, 'step after true');
    expect(r.lines[0]).toMatch(/^skip perf \(\ds\): the host stayed busy, postponed: /);
    expect(r.record[0]).toMatchObject({ step: 'perf', exit: 3, postponed: true });
    expect(r.status).toBe(3);
    expect(r.stderr).toBe('postponed steps did not run: this is no pass\n');
    expect(run(`step perf ${BUSY}`, 'step bad false').status).toBe(1);
  });

  it('fails a named suite that ran nothing, exit 3, and reads it as none under a sweep alone', () => {
    const named = run('step ios-functional zsh -c "exit 3"');
    expect(named.lines[0]).toMatch(/^FAIL ios-functional /);
    expect(named.status).toBe(1);
    const swept = run('sweeping=1', 'step fold.test zsh -c "exit 3"', 'step ios.test false');
    expect(swept.lines).toEqual([
      expect.stringMatching(/^none fold\.test \(\ds\): ran nothing here, /),
      expect.stringMatching(/^FAIL ios\.test /),
    ]);
    expect(swept.record.map((s) => s.exit)).toEqual([3, 1]);
    expect(run('sweeping=1', 'step fold.test zsh -c "exit 3"').status).toBe(0);
  });
});

describe('what a sweep puts in place before its suites', () => {
  /** `before_sweep` as ci.sh calls it, its builds and installs faked and xcodebuild this shell script. */
  const before = (variable: string, id: string, xcodebuild = 'echo "xcodebuild $*"') => {
    const tools = mkdtempSync(join(tmpdir(), 'appdyno-tools-'));
    writeFileSync(join(tools, 'xcodebuild'), `#!/bin/sh\n${xcodebuild}\n`);
    chmodSync(join(tools, 'xcodebuild'), 0o755);
    return lib(
      [
        'stamp=T results=() failed=0 postponed=0 sweeping=0',
        'mkdir -p .ci/logs',
        'install_fixture() { echo "installed $*" }',
        'ios_build() { echo built }',
        `before_sweep ${variable} ${id}`,
        // as a suite's own process reads it
        `zsh -c 'echo "release=\${APPDYNO_IOS_RELEASE_BUILD:-}"'`,
        'echo "here=$PWD"',
        'cat .ci/logs/T-fixture-release.log 2>/dev/null',
        'verdict',
      ].join('\n'),
      { PATH: `${tools}:${BARE.PATH}` },
    );
  };

  it("builds the stripped Release fixture for a simulator's sweep, and names it to the suites: crashes skips itself with none", () => {
    const r = before('APPDYNO_IOS_UDID', SIMULATOR);
    const [build, release, said, here, xcodebuild] = r.stdout.trim().split('\n');
    expect([build, release]).toEqual([
      expect.stringMatching(/^ok {3}ios-build /),
      expect.stringMatching(/^ok {3}fixture-release /),
    ]);
    const dir = `${must(here, 'its folder').replace('here=', '')}/.ci/fixture-release`;
    expect(said).toBe(`release=${dir}`);
    expect(xcodebuild).toBe(
      `xcodebuild build -project ios/Appdyno.xcodeproj -target Fixture -configuration Release -sdk iphonesimulator ARCHS=arm64 ONLY_ACTIVE_ARCH=NO DEBUG_INFORMATION_FORMAT=dwarf-with-dsym DEPLOYMENT_POSTPROCESSING=YES STRIP_INSTALLED_PRODUCT=YES PRODUCT_NAME=FixtureRelease PRODUCT_MODULE_NAME=Fixture SYMROOT=${dir} -jobs 2 -quiet`,
    );
    expect(r.status).toBe(0);
  });

  it('fails the run where that build fails, and skips nothing for it', () => {
    const r = before('APPDYNO_IOS_UDID', SIMULATOR, 'echo "** BUILD FAILED **"; exit 65');
    expect(r.stdout).toMatch(/^FAIL fixture-release \(\ds\): \.ci\/logs\/T-fixture-release\.log$/m);
    expect(r.stdout).toContain('** BUILD FAILED **');
    // the suite still finds its variable, and fails on the build that is not there
    expect(r.stdout).toMatch(/^release=\/.+\/\.ci\/fixture-release$/m);
    expect(r.status).toBe(1);
  });

  it("builds none for an Android device's sweep, which gets its fixtures installed", () => {
    const r = before('APPDYNO_ANDROID_SERIAL', 'emulator-5554');
    expect(r.stdout.trim().split('\n').slice(0, 2)).toEqual([
      expect.stringMatching(/^ok {3}fixture-install /),
      'release=',
    ]);
    expect(r.stdout).not.toContain('xcodebuild');
    expect(r.status).toBe(0);
  });
});
