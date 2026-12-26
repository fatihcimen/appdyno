// What the tests of the release evidence share: a soak's file, the two devices as the evidence names them, and a
// repository of its own for the command to stand in.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { merged, runOf } from '../scripts/release-evidence.mjs';

const root = join(import.meta.dirname, '../../..');

export const START = Date.parse('2026-11-17T15:00:00Z');
/** The soak's file as it writes it, the calls left out, as this reads none. */
export const soakFile = (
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
/** One MCP server's long run as it writes its file: the soak's, with its budgets and what it left behind. */
export const mcpFile = (o: { over?: boolean; left?: string[]; ran?: number } = {}) => {
  const soak = soakFile({ ran: o.ran ?? 20.1 });
  const budgets = [
    { what: 'the MCP server, resident', early: 212.2, late: 215.2, passed: true },
    { what: "the device's agent", early: 345.6, late: o.over ? 900 : 345.6, passed: !o.over },
    { what: 'round: tap_screen, p50' },
    { what: 'left behind', passed: !o.left?.length },
  ];
  return {
    ...soak,
    minutes: 20,
    leftBehind: o.left ?? [],
    summary: { ...soak.summary, passed: !o.over && !o.left?.length, budgets },
  };
};
const host = { macOS: '27.1', xcode: '27.2 (18C52)', node: 'v26.1.0' };
export const SIMULATOR = {
  kind: 'simulator',
  device: 'iPhone 18 Pro simulator',
  os: 'iOS 27.2 (24C101)',
  host,
};
export const EMULATOR = {
  kind: 'android',
  device: 'sdk_gphone64_arm64 emulator',
  os: 'Android 16 (API 36)',
  host,
};

export const GATES = [
  'install',
  'format',
  'lint',
  'lint-native',
  'typecheck',
  'unit',
  'agent',
  'build',
];
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
/** ci.sh's stamp of a time. */
export const stampOf = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, '');

/**
 * A repository of its own in the test's temporary folder, with the gate's two scripts where they stand here, as the
 * command reads the repository it stands in: a package at 1.4.0, one suite a simulator takes and one an Android device
 * does. Its git is this Mac's under no configuration but its own, or the shell script `git` in its place; adb,
 * xcodebuild, sw_vers and xcrun are scripts of its own, and no device is asked anything.
 */
export function repoOf(o: { git?: string; adb?: string } = {}) {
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
  for (const f of [
    ...[
      '',
      '-commits',
      '-facts',
      '-git',
      '-hosted',
      '-nights',
      '-page',
      '-rules',
      '-soak',
      '-suites',
    ].map((m) => `packages/appdyno/scripts/release-evidence${m}.mjs`),
    'packages/appdyno/scripts/hosted-run.mjs',
    'scripts/device-suites.mjs',
  ])
    cpSync(join(root, f), join(dir, f));
  write('packages/appdyno/package.json', '{ "version": "1.4.0" }\n');
  write('packages/appdyno/src/main.ts', 'export {};\n');
  write('device-tests/ios.test.ts', '// APPDYNO_IOS_UDID\n');
  write('device-tests/android.test.ts', '// APPDYNO_ANDROID_SERIAL\n');
  write('.gitignore', '.ci/\n.tools/\n.appdyno-ci/\n');
  tool('.tools/sdk/platform-tools/adb', o.adb ?? 'exit 1');
  tool('.tools/xcodebuild', 'echo "Xcode 27.2"; echo "Build version 18C52"');
  tool('.tools/sw_vers', 'echo 27.1');
  tool('.tools/xcrun', 'exit 1');
  if (o.git) tool('.tools/git', o.git);
  git('init', '-q', '-b', 'main');
  const first = commit('the code');
  return {
    dir,
    env,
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
          mcpFile(),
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

export const SOAK = ['soak-fixture', 'soak'];
export const step = (name: string, exit: number | null = 0) => ({ step: name, exit, seconds: 1 });
/** A suite's report as vitest writes it, with one test failed where asked. */
export const report = (failed = false) => ({
  numPassedTests: failed ? 2 : 3,
  numFailedTests: failed ? 1 : 0,
  numPendingTests: 0,
  testResults: failed ? [{ assertionResults: [{ status: 'failed', fullName: 'reads low' }] }] : [],
});

export const FILE = 'docs/reference/evidence/1.4.0.json';
export const ADB =
  'case "$*" in *ro.product.model*) echo sdk_gphone64_arm64 ;; *version.release*) echo 16 ;; *version.sdk*) echo 36 ;; esac';
export type Repo = ReturnType<typeof repoOf>;
/** A run's record as ci.sh leaves it, so many hours ago: its path. */
export const record = (r: Repo, hours: number, steps: ReturnType<typeof step>[], more = {}) => {
  const stamp = stampOf(Date.now() - hours * HOUR);
  const of = { stamp, head: r.git('rev-parse', 'HEAD'), clean: true };
  r.write(`.ci/runs/${stamp}.json`, JSON.stringify({ ...of, steps, ...more }));
  return { stamp, file: `.ci/runs/${stamp}.json` };
};
export type Ran = { gates?: boolean; failed?: boolean; soak?: boolean; facts?: typeof EMULATOR };
/**
 * An Android sweep's or rerun's record, with its suite's report and, where it soaked, the soak's file; with `facts`,
 * the device as ci.sh read it before the first step.
 */
export const ran = (r: Repo, hours: number, o: Ran) => {
  // a simulator's sweep builds before its suite, as an Android device's puts the fixture on it
  const [before, suite] =
    o.facts === SIMULATOR ? ['ios-build', 'ios.test'] : ['fixture-install', 'android.test'];
  const steps = [...(o.gates ? GATES : []), before, suite, ...(o.soak === false ? [] : SOAK)].map(
    (s) => step(s, o.failed && s === suite ? 1 : 0),
  );
  const { stamp, file } = record(r, hours, steps, o.facts && { facts: o.facts });
  r.write(`.ci/logs/${stamp}-${suite}.json`, JSON.stringify(report(o.failed)));
  if (o.soak !== false) {
    r.write(`.ci/logs/${stamp}-soak/soak.json`, JSON.stringify(soakFile()));
    r.write(`.ci/logs/${stamp}-soak/soak-mcp.json`, JSON.stringify(mcpFile()));
  }
  return file;
};
export const kept = (r: Repo) =>
  JSON.parse(readFileSync(join(r.dir, FILE), 'utf8')) as ReturnType<typeof merged>;
