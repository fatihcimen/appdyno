import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AFTER_RUN, merged, page, problems, runOf } from '../scripts/release-evidence.mjs';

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
    ])
      expect(AFTER_RUN.test(f), f).toBe(false);
    expect(held(e, { changed: ['docs/guides/flows.md', 'packages/appdyno/package.json'] })).toEqual(
      [
        `since ${COMMIT.slice(0, 12)}, 1 files changed that ship or are tested: packages/appdyno/package.json`,
      ],
    );
    expect(held(e, { changed: undefined })).toEqual([
      `it ran on ${COMMIT.slice(0, 12)}, which is not this commit nor one before it`,
    ]);
  });

  it('holds a run to a week before the tagged commit, and every step of it to its exit', () => {
    const e = evidence(passing('simulator'), passing('android'));
    expect(held(e, { now: START + 8 * 86_400_000 })).toEqual([
      'iPhone 18 Pro simulator: run 2026-11-17, over 7 days before this commit',
      'sdk_gphone64_arm64 emulator: run 2026-11-17, over 7 days before this commit',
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
    expect(
      held(evidence(nothing('simulator', 'ios', 'keys'), nothing('android', 'guards'))),
    ).toEqual([
      'iPhone 18 Pro simulator: ios ran nothing, 4 skipped: here only flutter, fold may',
      'iPhone 18 Pro simulator: keys ran nothing, 4 skipped: here only flutter, fold may',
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
