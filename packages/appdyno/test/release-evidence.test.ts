import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { AFTER_RUN, factsOf, merged, page, problems, runOf } from '../scripts/release-evidence.mjs';

const root = join(import.meta.dirname, '../../..');
const SCRIPT = join(root, 'packages/appdyno/scripts/release-evidence.mjs');

type Sweep = {
  run: Parameters<typeof runOf>[0];
  reports: Record<string, NonNullable<ReturnType<Parameters<typeof runOf>[1]>>>;
};
/**
 * Two sweeps of the 1.3.0 release's last pass, in ci.sh's form: the simulator's on iOS 27.2, 41 suites as a script of
 * its own ran them, three of which failed and one of which ended with no test failed; and the first of the Android
 * emulator, 34 of its suites. Each suite's counts, exit, seconds and failed tests are that pass's; the steps before
 * them, the stamps, the commit and the soak below are made up for these tests.
 */
const sweep = (kind: string): Sweep =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, 'release-evidence', `${kind}-sweep.json`), 'utf8'),
  ) as Sweep;

const START = Date.parse('2026-11-17T15:00:00Z');
/** The soak's file as it writes it, the calls left out, as this reads none. */
const soakFile = (
  o: { ran?: number; threshold?: number; ratePct?: number; passed?: boolean; faults?: number } = {},
) => ({
  minutes: 30,
  seed: 20261115,
  threshold: o.threshold ?? 99,
  startedAt: new Date(START).toISOString(),
  endedAt: new Date(START + (o.ran ?? 30.4) * 60_000).toISOString(),
  summary: {
    ratePct: o.ratePct ?? 100,
    calls: 1312,
    failedCalls: 0,
    passed: o.passed ?? true,
    mismatches: Array.from({ length: o.faults ?? 0 }, () => ({})),
  },
});
const host = { macOS: '27.1', xcode: '27.2 (18C52)', node: 'v26.1.0' };
const SIMULATOR = {
  kind: 'simulator',
  device: 'iPhone 18 Pro simulator',
  os: 'iOS 27.2 (24C101)',
  host,
};
const EMULATOR = {
  kind: 'android',
  device: 'sdk_gphone64_arm64 emulator',
  os: 'Android 16 (API 36)',
  host,
};

const runFrom = (kind: 'simulator' | 'android', soak = soakFile()) => {
  const s = sweep(kind);
  return runOf(s.run, (step) => s.reports[step], soak, kind === 'simulator' ? SIMULATOR : EMULATOR);
};
/** A run of the same suites with each one passed, as a release needs. */
const passing = (kind: 'simulator' | 'android') => {
  const run = runFrom(kind);
  return {
    ...run,
    suites: run.suites.map((s) => ({
      ...s,
      exit: 0,
      failed: 0,
      failures: [],
      passed: s.passed || 1,
    })),
  };
};
const COMMIT = 'a'.repeat(40);
type Run = ReturnType<typeof runFrom>;
const evidence = (first: Run, ...runs: Run[]) =>
  runs.reduce((e, r) => merged(e, '1.4.0', COMMIT, r), merged(undefined, '1.4.0', COMMIT, first));
const filesOf = (kind: 'simulator' | 'android') => runFrom(kind).suites.map((s) => s.file);
const held = (e: Parameters<typeof problems>[0], o: Partial<Parameters<typeof problems>[1]> = {}) =>
  problems(e, {
    version: '1.4.0',
    now: START + 86_400_000,
    changed: ['docs/reference/evidence/1.4.0.json', 'CHANGELOG.md'],
    expected: { simulator: filesOf('simulator'), android: filesOf('android') },
    ...o,
  });

describe('a run, as the evidence keeps it', () => {
  it("holds each suite's counts and its failures, and the steps around them", () => {
    const run = runFrom('simulator');
    expect(run.suites).toHaveLength(41);
    expect(run.steps.map((s) => s.step)).toContain('unit');
    expect(run.suites.find((s) => s.file === 'allow-apps')).toEqual({
      file: 'allow-apps',
      exit: 0,
      passed: 4,
      failed: 0,
      skipped: 5,
      seconds: 66,
      failures: [],
    });
    expect(run.suites.filter((s) => s.failed > 0).map((s) => s.file)).toEqual([
      'flows',
      'ios',
      'ios-perf',
    ]);
    // a file that ended before a test failed: no test failed, and its exit says it
    expect(run.suites.find((s) => s.file === 'crashes')).toMatchObject({ exit: 1, failed: 0 });
    expect(run.at).toBe('2026-11-17T14:15:00Z');
    expect(run.soak).toEqual({
      minutes: 30.4,
      asked: 30,
      seed: 20261115,
      threshold: 99,
      ratePct: 100,
      calls: 1312,
      failedCalls: 0,
      mismatches: 0,
      passed: true,
    });
  });

  it('says a suite whose report is missing ran to no report', () => {
    const s = sweep('android');
    const run = runOf(s.run, () => undefined, undefined, EMULATOR);
    expect(run.suites[0]?.failures).toEqual(['no report: its run ended before vitest wrote one']);
    expect(run.soak).toBeUndefined();
  });

  it('names no serial and no path of this Mac', () => {
    const text = JSON.stringify(evidence(runFrom('simulator'), runFrom('android')));
    expect(text).not.toMatch(/\/Users\/|[0-9A-F]{8}-[0-9A-F]{4}-|emulator-\d/i);
  });

  it("takes the place of the same device's run on the same commit, and starts again on another", () => {
    const one = evidence(runFrom('simulator'), runFrom('android'));
    const again = merged(one, '1.4.0', COMMIT, passing('simulator'));
    expect(again.runs.map((r) => r.kind)).toEqual(['android', 'simulator']);
    expect(again.runs[1]?.suites.every((s) => s.failed === 0)).toBe(true);
    const later = merged(again, '1.4.0', 'b'.repeat(40), runFrom('android'));
    expect([later.commit, later.runs.length]).toEqual(['b'.repeat(40), 1]);
  });
});

describe('what a device is, as the evidence names it', () => {
  const UDID = '8F1C2D3E-4A5B-4C6D-8E7F-0A1B2C3D4E5F';
  const PHONE = '00008140-001A2B3C4D5E6F70';
  const RUNTIME = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
  const TYPE = 'com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro';
  const HOME = '/Users/someone/Library/Developer/CoreSimulator';
  /** Each tool's answer in the tool's own form, with all a release must not name: ids, a person's names, paths. */
  const tools = (command: string, ...args: string[]) => {
    const asked = [command, ...args].join(' ');
    if (asked === 'xcodebuild -version') return 'Xcode 27.2\nBuild version 18C52';
    if (asked === 'sw_vers -productVersion') return '27.1';
    if (asked === 'xcrun simctl list devices -j')
      return JSON.stringify({
        devices: {
          [RUNTIME]: [
            {
              udid: UDID,
              name: "Someone's test phone",
              state: 'Booted',
              deviceTypeIdentifier: TYPE,
              dataPath: `${HOME}/Devices/${UDID}/data`,
              logPath: '/Users/someone/Library/Logs/CoreSimulator',
            },
          ],
        },
      });
    if (asked === 'xcrun simctl list runtimes -j')
      return JSON.stringify({
        runtimes: [
          {
            identifier: RUNTIME,
            name: 'iOS 27.2',
            buildversion: '24C101',
            bundlePath: `${HOME}/Volumes/iOS_24C101/iOS 27.2.simruntime`,
          },
        ],
      });
    if (asked === 'xcrun simctl list devicetypes -j')
      return JSON.stringify({
        devicetypes: [{ identifier: TYPE, name: 'iPhone 18 Pro', bundlePath: '/Applications/X' }],
      });
    if (asked.startsWith('xcrun devicectl device info details')) {
      const file = must(args.at(-1), 'the file devicectl writes');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(
        file,
        JSON.stringify({
          info: { arguments: asked.split(' '), outcome: 'success' },
          result: {
            identifier: UDID,
            hardwareProperties: {
              marketingName: 'iPhone 17 Pro',
              udid: PHONE,
              serialNumber: 'F2LXK0ABCD',
            },
            deviceProperties: {
              name: "Someone's iPhone",
              osVersionNumber: '27.1',
              osBuildUpdate: '24B83',
            },
          },
        }),
      );
      return '';
    }
    const prop = /adb -s (\S+) shell getprop (\S+)$/.exec(asked);
    const props: Record<string, string> = {
      'ro.product.model': 'Pixel 9',
      'ro.build.version.release': '16',
      'ro.build.version.sdk': '36',
      'ro.serialno': String(prop?.[1]),
    };
    return (prop && props[String(prop[2])]) ?? '';
  };
  const host = { macOS: '27.1', xcode: '27.2 (18C52)', node: process.version };

  it("is its model and its OS by the platform's own tools, with no id, no name a person gave and no path", () => {
    const facts = [UDID, PHONE, 'emulator-5554', '3A121FDJG000XY'].map((id) => factsOf(id, tools));
    expect(facts).toEqual([
      { kind: 'simulator', device: 'iPhone 18 Pro simulator', os: 'iOS 27.2 (24C101)', host },
      { kind: 'iphone', device: 'iPhone 17 Pro', os: 'iOS 27.1 (24B83)', host },
      { kind: 'android', device: 'Pixel 9 emulator', os: 'Android 16 (API 36)', host },
      { kind: 'android', device: 'Pixel 9', os: 'Android 16 (API 36)', host },
    ]);
    expect(JSON.stringify(facts)).not.toMatch(
      /\/Users\/|\/Applications\/|Someone|[0-9A-F]{8}-[0-9A-F]{4}-|emulator-\d|3A121FDJG000XY|F2LXK0ABCD/i,
    );
  });

  it('says what it could not read as unknown, and makes nothing up', () => {
    const silent = () => '';
    const none = { macOS: 'unknown', xcode: 'none', node: process.version };
    expect([UDID, PHONE, 'emulator-5554'].map((id) => factsOf(id, silent))).toEqual([
      { kind: 'simulator', device: 'an iOS simulator', os: 'unknown', host: none },
      { kind: 'iphone', device: 'an iPhone', os: 'unknown', host: none },
      { kind: 'android', device: 'Android emulator', os: 'unknown', host: none },
    ]);
  });
});

describe('what a tag is held to', () => {
  it('passes a sweep of every suite of a simulator and an Android device, each passed, with a soak of each', () => {
    expect(held(evidence(passing('simulator'), passing('android')))).toEqual([]);
  });

  it('names each failure of the 1.3.0 pass, a sweep cut short, and the kind not swept', () => {
    const expected = { simulator: [...filesOf('simulator'), 'hub.connect.sim'], android: [] };
    const said = held(evidence(runFrom('simulator')), { expected });
    expect(said).toContain('no sweep of an Android device');
    expect(said).toContain('iPhone 18 Pro simulator: 1 suites not run: hub.connect.sim');
    expect(said.filter((p) => p.includes(' failed'))).toEqual([
      'iPhone 18 Pro simulator: crashes failed (exit 1)',
      expect.stringMatching(/^iPhone 18 Pro simulator: flows failed: flows on ios records a push/),
      expect.stringMatching(/^iPhone 18 Pro simulator: ios failed: ios runner on a simulator/),
      expect.stringMatching(/^iPhone 18 Pro simulator: ios-perf failed: /),
    ]);
    const short = held(evidence(passing('simulator'), passing('android')), {
      expected: {
        simulator: filesOf('simulator'),
        android: [...filesOf('android'), 'smoke', 'vitals'],
      },
    });
    expect(short).toEqual(['sdk_gphone64_arm64 emulator: 2 suites not run: smoke, vitals']);
  });

  it('takes a run of another commit only where what changed since ships nothing and runs in no suite', () => {
    const e = evidence(passing('simulator'), passing('android'));
    for (const f of [
      'docs/guides/flows.md',
      'docs/reference/evidence/1.4.0.json',
      'docs/images/hub.png',
      'site/src/a.ts',
      'CHANGELOG.tr.md',
      'README.md',
      'README.tr.md',
    ])
      expect(AFTER_RUN.test(f), f).toBe(true);
    for (const f of [
      'packages/appdyno/package.json',
      'device-tests/ios.test.ts',
      'scripts/ci.sh',
      'packages/appdyno/README.md',
      '.github/workflows/release.yml',
      // what a suite reads from the docs is run as the code is
      'docs/examples/vitest/flows/form.flow',
      'docs/images/social.png',
    ])
      expect(AFTER_RUN.test(f), f).toBe(false);
    // each path under docs/ or site/ a device suite names in its text
    const suites = join(root, 'device-tests');
    const read = readdirSync(suites)
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) => [
        ...readFileSync(join(suites, f), 'utf8').matchAll(
          /['"`](?:\.\.\/)*((?:docs|site)\/[^'"`]+)['"`]/g,
        ),
      ])
      .map((m) => String(m[1]));
    expect(read.length).toBeGreaterThanOrEqual(2);
    expect(read.filter((f) => AFTER_RUN.test(f))).toEqual([]);
    expect(held(e, { changed: ['docs/guides/flows.md', 'packages/appdyno/package.json'] })).toEqual(
      [
        `since ${COMMIT.slice(0, 12)}, 1 files changed that ship or are tested: packages/appdyno/package.json`,
      ],
    );
    expect(held(e, { changed: undefined })).toEqual([
      `it ran on ${COMMIT.slice(0, 12)}, which is not this commit nor one before it`,
    ]);
  });

  it('holds a run to a week before the check, and every step of it to its exit', () => {
    const e = evidence(passing('simulator'), passing('android'));
    expect(held(e, { now: START + 8 * 86_400_000 })).toEqual([
      'iPhone 18 Pro simulator: run 2026-11-17, over 7 days ago',
      'sdk_gphone64_arm64 emulator: run 2026-11-17, over 7 days ago',
    ]);
    const cut = passing('android');
    const cutShort = {
      ...cut,
      steps: cut.steps.map((s) => (s.step === 'build' ? { ...s, exit: null } : s)),
    };
    expect(held(evidence(passing('simulator'), cutShort))).toEqual([
      'sdk_gphone64_arm64 emulator: step build did not run',
    ]);
    const lint = passing('android');
    const failedLint = {
      ...lint,
      steps: lint.steps.map((s) => (s.step === 'lint' ? { ...s, exit: 1 } : s)),
    };
    expect(held(evidence(passing('simulator'), failedLint))).toEqual([
      'sdk_gphone64_arm64 emulator: step lint failed (exit 1)',
    ]);
  });

  it('takes a suite that ran nothing only where it is named for that kind of device, by its counts', () => {
    const nothing = (kind: 'simulator' | 'android', ...files: string[]) => {
      const run = passing(kind);
      const suites = run.suites.map((s) =>
        files.includes(s.file) ? { ...s, exit: 3, passed: 0, skipped: 4 } : s,
      );
      return { ...run, suites };
    };
    // a foldable and a phone's window: no release emulator has either
    expect(
      held(evidence(passing('simulator'), nothing('android', 'fold', 'mirror.window.android'))),
    ).toEqual([]);
    expect(held(evidence(nothing('simulator', 'fold'), passing('android')))).toEqual([]);
    // a Mac that does not sync a simulator's pasteboard, which no suite sets: the whole sweep of 1.4.0 ended so
    const sim = passing('simulator');
    const unsynced = {
      ...sim,
      suites: [
        ...sim.suites,
        { ...must(sim.suites[0], 'a suite'), file: 'clipboard.simulator', exit: 3, passed: 0 },
      ],
    };
    expect(held(evidence(unsynced, passing('android')))).toEqual([]);
    expect(
      held(evidence(nothing('simulator', 'ios', 'keys'), nothing('android', 'guards'))),
    ).toEqual([
      'iPhone 18 Pro simulator: ios ran nothing, 4 skipped: here only clipboard.simulator, flutter, fold may',
      'iPhone 18 Pro simulator: keys ran nothing, 4 skipped: here only clipboard.simulator, flutter, fold may',
      'sdk_gphone64_arm64 emulator: guards ran nothing, 4 skipped: here only flutter, fold, mirror.window.android may',
    ]);
    // vitest's own exit of a file that skipped all it holds
    const quiet = passing('android');
    const zero = {
      ...quiet,
      suites: quiet.suites.map((s) => (s.file === 'battery' ? { ...s, passed: 0 } : s)),
    };
    expect(held(evidence(passing('simulator'), zero))).toEqual([
      expect.stringContaining('emulator: battery ran nothing'),
    ]);
  });

  it('refuses a suite the busy host postponed, which ran as little as one that skipped itself', () => {
    const s = sweep('android');
    const steps = s.run.steps.map((x) => (x.step === 'fold.test' ? { ...x, postponed: true } : x));
    const run = runOf({ ...s.run, steps }, (step) => s.reports[step], soakFile(), EMULATOR);
    expect(run.suites.find((x) => x.file === 'fold')).toMatchObject({ exit: 3, postponed: true });
    const all = passing('android');
    const postponed = {
      ...all,
      suites: all.suites.map((x) => (x.file === 'fold' ? { ...x, exit: 3, postponed: true } : x)),
    };
    expect(held(evidence(passing('simulator'), postponed))).toEqual([
      'sdk_gphone64_arm64 emulator: fold was postponed on a busy host, and measured nothing',
    ]);
  });

  it('holds a run to every gate before the devices, by its name: one that skipped them is no evidence', () => {
    const smoke = {
      ...passing('android'),
      steps: [
        { step: 'install', exit: 0, seconds: 9 },
        { step: 'fixture-install', exit: 0, seconds: 3 },
      ],
    };
    expect(held(evidence(passing('simulator'), smoke))).toEqual([
      'sdk_gphone64_arm64 emulator: no step format, lint, lint-native, typecheck, unit, agent, build: its run left them out',
    ]);
  });

  it('holds a soak to half an hour, its own bar of 99 % or more, and every fault reported', () => {
    const soaked = (soak: ReturnType<typeof soakFile> | undefined) => {
      const run = passing('android');
      const { soak: _was, ...rest } = run;
      return {
        ...rest,
        ...(soak && {
          soak: runOf({ stamp: '20261117T141500Z', steps: [] }, () => undefined, soak, EMULATOR)
            .soak,
        }),
      };
    };
    const said = (soak?: ReturnType<typeof soakFile>) =>
      held(evidence(passing('simulator'), soaked(soak)));
    const on = (p: string) => [`sdk_gphone64_arm64 emulator: ${p}`];
    expect(said()).toEqual(on('no soak'));
    expect(said(soakFile({ ran: 12 }))).toEqual(on('soak of 12 min, under 30'));
    expect(said(soakFile({ threshold: 90, ratePct: 95 }))).toEqual(
      on('soak held to 90 %, under 99'),
    );
    expect(said(soakFile({ ratePct: 98.5, passed: false }))).toEqual(
      on('soak failed: 98.5 % of 1312 calls, 0 faults not reported as they should be'),
    );
    // a soak that made no call passed nothing, whatever it says of itself
    const idle = soakFile();
    expect(said({ ...idle, summary: { ...idle.summary, calls: 0 } })).toEqual(
      on('soak failed: 100 % of 0 calls, 0 faults not reported as they should be'),
    );
    expect(said(soakFile({ faults: 2, passed: false }))).toEqual(
      on('soak failed: 100 % of 1312 calls, 2 faults not reported as they should be'),
    );
  });

  it('says what is missing where there is no evidence, or it is of another version', () => {
    expect(held(undefined)).toEqual([
      'no docs/reference/evidence/1.4.0.json: run scripts/ci.sh --release-evidence on this commit',
    ]);
    expect(held(evidence(passing('simulator')), { version: '1.4.1' })).toEqual([
      'docs/reference/evidence/1.4.1.json is of 1.4.0, schema 1',
    ]);
  });
});

describe('the page of it', () => {
  it('has a row for each device, and a table of its suites', () => {
    const text = page(evidence(passing('simulator'), runFrom('android')));
    expect(text).toContain(`Commit \`${COMMIT}\`.`);
    expect(text).toContain(
      '| iPhone 18 Pro simulator | iOS 27.2 (24C101) | 27.2 (18C52) | 27.1 | 2026-11-17 | 41 |',
    );
    expect(text).toContain('100 % of 1312 calls, 30.4 min, passed |');
    expect(text).toContain('## sdk_gphone64_arm64 emulator, Android 16 (API 36)');
    expect(text).toMatch(/^\| allow-apps \| \d+ \| 0 \| \d+ \| \d+ \|$/m);
  });
});

describe('the command', () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8' });

  it('refuses a version with no evidence, and shows that none was committed', () => {
    const check = run('check', '0.0.1');
    expect(check.status).toBe(1);
    expect(check.stderr).toContain('release evidence: no docs/reference/evidence/0.0.1.json');
    const show = run('show', '0.0.1');
    expect([show.status, show.stdout]).toEqual([
      0,
      '# Release evidence: appdyno 0.0.1\n\nNone was committed.\n',
    ]);
  });

  it('says how it is called', () => {
    expect(run('add', 'one').status).toBe(2);
    expect(run().stderr).toContain('usage: release-evidence.mjs');
  });
});

const GATES = ['install', 'format', 'lint', 'lint-native', 'typecheck', 'unit', 'agent', 'build'];
const DAY = 86_400_000;
/** ci.sh's stamp of a time. */
const stampOf = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, '');

/**
 * A repository of its own in the test's temporary folder, with the gate's two scripts where they stand here, as the
 * command reads the repository it stands in: a package at 1.4.0, one suite a simulator takes and one an Android device
 * does. Its git is this Mac's under no configuration but its own, or the shell script `git` in its place; adb,
 * xcodebuild, sw_vers and xcrun are scripts of its own, and no device is asked anything.
 */
function repoOf(o: { git?: string; adb?: string } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-gate-')));
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const tool = (file: string, script: string) => {
    write(file, `#!/bin/sh\n${script}\n`);
    chmodSync(join(dir, file), 0o755);
  };
  const env = {
    PATH: `${dir}/.tools:/usr/bin:/bin`,
    HOME: dir,
    ANDROID_HOME: `${dir}/.tools/sdk`,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'a test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'a test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const git = (...args: string[]) =>
    execFileSync('/usr/bin/git', args, { cwd: dir, encoding: 'utf8', env }).trim();
  /** Everything in the tree, committed at `at`: the new commit. */
  const commit = (message: string, at = Date.now()) => {
    git('add', '-A');
    const date = new Date(at).toISOString();
    execFileSync('/usr/bin/git', ['commit', '-q', '-m', message, '--date', date], {
      cwd: dir,
      env: { ...env, GIT_COMMITTER_DATE: date },
    });
    return git('rev-parse', 'HEAD');
  };
  for (const f of ['packages/appdyno/scripts/release-evidence.mjs', 'scripts/device-suites.mjs'])
    cpSync(join(root, f), join(dir, f));
  write('packages/appdyno/package.json', '{ "version": "1.4.0" }\n');
  write('packages/appdyno/src/main.ts', 'export {};\n');
  write('device-tests/ios.test.ts', '// APPDYNO_IOS_UDID\n');
  write('device-tests/android.test.ts', '// APPDYNO_ANDROID_SERIAL\n');
  write('.gitignore', '.ci/\n.tools/\n');
  tool('.tools/sdk/platform-tools/adb', o.adb ?? 'exit 1');
  tool('.tools/xcodebuild', 'echo "Xcode 27.2"; echo "Build version 18C52"');
  tool('.tools/sw_vers', 'echo 27.1');
  tool('.tools/xcrun', 'exit 1');
  if (o.git) tool('.tools/git', o.git);
  git('init', '-q', '-b', 'main');
  const first = commit('the code');
  return {
    dir,
    first,
    write,
    git,
    commit,
    run: (...args: string[]) =>
      spawnSync(
        process.execPath,
        [join(dir, 'packages/appdyno/scripts/release-evidence.mjs'), ...args],
        { cwd: dir, encoding: 'utf8', env },
      ),
    /**
     * This version's evidence of `commit`, a passed sweep and soak of each kind run at `at`, written, and committed an
     * hour after its run.
     */
    evidenced(commit_: string, at = Date.now() - DAY) {
      const run = (facts: typeof SIMULATOR, suite: string) =>
        runOf(
          {
            stamp: stampOf(at),
            steps: [...GATES, `${suite}.test`].map((step) => ({ step, exit: 0, seconds: 1 })),
          },
          () => ({
            numPassedTests: 3,
            numFailedTests: 0,
            numPendingTests: 0,
            testResults: [],
          }),
          soakFile(),
          facts,
        );
      const e = merged(
        merged(undefined, '1.4.0', commit_, run(SIMULATOR, 'ios')),
        '1.4.0',
        commit_,
        run(EMULATOR, 'android'),
      );
      write('docs/reference/evidence/1.4.0.json', `${JSON.stringify(e, null, 2)}\n`);
      return commit('the evidence', at + 3_600_000);
    },
  };
}

describe('the command, in a repository of its own', () => {
  it("passes a tag of the commit that holds the evidence of the one before it, and of a later one in the docs' words alone", () => {
    const r = repoOf();
    r.evidenced(r.first);
    expect(r.run('check').stderr).toBe('');
    r.write('docs/guides/flows.md', 'words\n');
    r.commit('the docs');
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([0, '']);
    expect(check.stdout).toContain(`Commit \`${r.first}\`.`);
  });

  it('holds a run to a week before the check, by the clock: evidence committed in its week grows old as any', () => {
    const r = repoOf();
    const at = Date.now() - 10 * DAY;
    r.evidenced(r.first, at);
    const check = r.run('check');
    const day = new Date(at).toISOString().slice(0, 10);
    expect(check.stderr.trim().split('\n')).toEqual([
      `release evidence: iPhone 18 Pro simulator: run ${day}, over 7 days ago`,
      `release evidence: sdk_gphone64_arm64 emulator: run ${day}, over 7 days ago`,
    ]);
    expect(check.status).toBe(1);
  });

  it('is ready on a tree as committed, and on no other: a file not tracked would run too', () => {
    const r = repoOf();
    expect([r.run('ready').status, r.run('ready').stderr]).toEqual([0, '']);
    r.write('device-tests/stray.test.ts', '// APPDYNO_IOS_UDID\n');
    const stray = r.run('ready');
    expect(stray.status).toBe(2);
    expect(stray.stderr).toBe(
      'commit first: a run of code not committed proves nothing of a commit\n?? device-tests/stray.test.ts\n',
    );
  });

  /** A run's record as ci.sh leaves it, with its suite's report and its soak's file: the record's path. */
  const ranOn = (r: ReturnType<typeof repoOf>) => {
    const stamp = stampOf(Date.now() - 3_600_000);
    const steps = [...GATES, 'fixture-install', 'android.test', 'soak-fixture', 'soak'];
    r.write(
      '.ci/runs/run.json',
      JSON.stringify({ stamp, steps: steps.map((step) => ({ step, exit: 0, seconds: 2 })) }),
    );
    r.write(
      `.ci/logs/${stamp}-android.test.json`,
      JSON.stringify({ numPassedTests: 7, numFailedTests: 0, numPendingTests: 1, testResults: [] }),
    );
    r.write(`.ci/logs/${stamp}-soak/soak.json`, JSON.stringify(soakFile()));
    return '.ci/runs/run.json';
  };
  const ADB =
    'case "$*" in *ro.product.model*) echo sdk_gphone64_arm64 ;; *version.release*) echo 16 ;; *version.sdk*) echo 36 ;; esac';
  const FILE = 'docs/reference/evidence/1.4.0.json';

  it("adds a run to the evidence of the commit it ran on, the device by its model, and check then asks for the other kind's", () => {
    const r = repoOf({ adb: ADB });
    // what a sweep leaves behind is not tracked, and stops nothing
    r.write('leftover/screen.png', '');
    const add = r.run('add', ranOn(r), 'emulator-5554', r.first);
    expect([add.status, add.stderr]).toEqual([0, '']);
    expect(add.stdout).toBe(`${FILE}: sdk_gphone64_arm64 emulator, 1 suites\n`);
    const text = readFileSync(join(r.dir, FILE), 'utf8');
    expect(JSON.parse(text)).toMatchObject({
      version: '1.4.0',
      commit: r.first,
      runs: [
        {
          kind: 'android',
          device: 'sdk_gphone64_arm64 emulator',
          os: 'Android 16 (API 36)',
          host: { macOS: '27.1', xcode: '27.2 (18C52)' },
          suites: [{ file: 'android', exit: 0, passed: 7, skipped: 1 }],
          soak: { minutes: 30.4, passed: true },
        },
      ],
    });
    expect(text).not.toContain('emulator-5554');
    expect(text).not.toContain(r.dir);
    rmSync(join(r.dir, 'leftover'), { recursive: true });
    r.commit('the evidence');
    const check = r.run('check');
    expect([check.status, check.stderr]).toEqual([
      1,
      'release evidence: no sweep of a simulator\n',
    ]);
  });

  it('writes nothing of a run whose commit is not the one checked out, or whose tree changed under it', () => {
    const r = repoOf({ adb: ADB });
    const record = ranOn(r);
    r.write('docs/guides/flows.md', 'words\n');
    r.commit('the docs, while it ran');
    const moved = r.run('add', record, 'emulator-5554', r.first);
    expect([moved.status, moved.stderr]).toEqual([
      2,
      `HEAD moved from ${r.first} while it ran: nothing written\n`,
    ]);
    r.write('packages/appdyno/src/main.ts', 'export const changed = 1;\n');
    const changed = r.run('add', record, 'emulator-5554', r.git('rev-parse', 'HEAD'));
    expect(changed.status).toBe(2);
    expect(changed.stderr).toContain('commit first: ');
    expect(changed.stderr).toContain(' M packages/appdyno/src/main.ts');
    expect(r.git('status', '--porcelain', '--', 'docs')).toBe('');
  });

  it('refuses evidence of a commit that is not this one nor before it, a branch left behind or no commit at all', () => {
    const r = repoOf();
    r.git('checkout', '-q', '-b', 'aside');
    r.write('packages/appdyno/src/main.ts', 'export const aside = 1;\n');
    const aside = r.commit('aside');
    r.git('checkout', '-q', 'main');
    for (const commit of [aside, COMMIT]) {
      r.evidenced(commit);
      const check = r.run('check');
      expect([check.status, check.stderr]).toEqual([
        1,
        `release evidence: it ran on ${commit.slice(0, 12)}, which is not this commit nor one before it\n`,
      ]);
    }
  });

  it('counts a file that left the code for the docs as a change of the code', () => {
    const r = repoOf();
    r.evidenced(r.first);
    r.git('mv', 'packages/appdyno/src/main.ts', 'docs/main.ts');
    r.commit('moved');
    const check = r.run('check');
    expect(check.stderr).toContain(
      `release evidence: since ${r.first.slice(0, 12)}, 1 files changed that ship or are tested: packages/appdyno/src/main.ts`,
    );
    expect(check.status).toBe(1);
  });

  it('passes nothing where git fails: a diff not made is no diff of nothing, a status not read no clean tree', () => {
    const failing = (command: string) =>
      repoOf({
        git: `case "$1" in ${command}) echo "fatal: no ${command}" >&2; exit 128 ;; esac\nexec /usr/bin/git "$@"`,
      });
    const diff = failing('diff');
    diff.evidenced(diff.first);
    diff.write('packages/appdyno/src/main.ts', 'export const changed = 1;\n');
    diff.commit('the code, changed');
    const check = diff.run('check');
    expect(check.status).not.toBe(0);
    expect(check.stderr).toContain('fatal: no diff');
    const ready = failing('status').run('ready');
    expect(ready.status).not.toBe(0);
    expect(ready.stderr).toContain('fatal: no status');
  });
});
