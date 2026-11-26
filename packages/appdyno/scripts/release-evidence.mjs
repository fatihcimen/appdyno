// What a release was run on: every suite a simulator and an Android device take, swept one file at a time, and half an
// hour of soak on each, made on a Mac by `scripts/ci.sh --release-evidence --all-on <id>`, one device a run, and kept by
// version in docs/reference/evidence/<version>.json with the commit it ran on. `.github/workflows/release.yml` refuses a
// tag with none for its commit, or for an earlier one whose changes since touch only the docs, the site and the
// changelog. It names the device by its model and OS, never by its serial, and no path of this Mac.
//   node packages/appdyno/scripts/release-evidence.mjs ready                          exit 2 where the tree holds a change
//   node packages/appdyno/scripts/release-evidence.mjs add <run.json> <id> <commit>   that run's sweep and soak, in place of the same device's
//   node packages/appdyno/scripts/release-evidence.mjs check [<version>]              exit 1 with what a tag of this commit lacks
//   node packages/appdyno/scripts/release-evidence.mjs show [<version>]               the file as a page a person reads
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { kindOf, suitesOf } from '../../../scripts/device-suites.mjs';

const repo = join(import.meta.dirname, '../../..');
export const FOLDER = 'docs/reference/evidence';
/** What a release is held to: a sweep of each, and a soak of each, each this young and this long, at this rate. */
export const NEEDED = ['simulator', 'android'];
const DAYS = 7;
const SOAK_MINUTES = 30;
const SOAK_RATE = 99;
/** The gates a run of ci.sh makes before its devices, by their steps' names: `--smoke-android` runs none of them. */
const GATES = ['install', 'format', 'lint', 'lint-native', 'typecheck', 'unit', 'agent', 'build'];
/**
 * The suites that may run nothing on a kind of device, each behind a gate of its own no release device opens: a Flutter
 * build given by its own variable, a foldable, and a person's window on a phone. Any other that ran nothing is no pass.
 * So may the simulator's clipboard suite, which skips itself on a Mac that does not sync a simulator's pasteboard, a
 * setting no suite changes. Each list is what a whole sweep of that kind ended on with exit 3, but crashes on a
 * simulator, which the sweep builds a Release fixture for. An iPhone has no list.
 * @type {Partial<Record<string, string[]>>}
 */
export const MAY_RUN_NOTHING = {
  simulator: ['clipboard.simulator', 'flutter', 'fold'],
  android: ['flutter', 'fold', 'mirror.window.android'],
};
/**
 * What may change after the run and before the tag: nothing that ships, or that a suite runs. Of the docs, the suites
 * read the examples' flows and one picture, which are held as code is: release-evidence.test.ts looks for others.
 */
export const AFTER_RUN =
  /^docs\/(?!examples\/|images\/social\.png$)|^site\/|^(CHANGELOG|README)(\.tr)?\.md$/;

/**
 * A step of `scripts/ci.sh`'s run record, a vitest JSON report as far as this reads it, the soak's soak.json, what a
 * device and this Mac are, and what this keeps of a run.
 * @typedef {{ step: string; exit: number | null; seconds?: number; postponed?: boolean }} Step
 * @typedef {{ stamp: string; steps: Step[] }} RunRecord
 * @typedef {{ numPassedTests: number; numFailedTests: number; numPendingTests: number; numTodoTests?: number; testResults: { assertionResults: { status: string; fullName: string }[] }[] }} Report
 * @typedef {{ minutes: number; seed: number; threshold: number; startedAt: string; endedAt: string; summary: { ratePct: number; calls: number; failedCalls: number; passed: boolean; mismatches: unknown[] } }} SoakFile
 * @typedef {{ kind: string; device: string; os: string; host: { macOS: string; xcode: string; node: string } }} Facts
 * @typedef {{ file: string; exit: number | null; postponed?: boolean; passed: number; failed: number; skipped: number; seconds: number; failures: string[] }} Suite
 * @typedef {{ minutes: number; asked: number; seed: number; threshold: number; ratePct: number; calls: number; failedCalls: number; mismatches: number; passed: boolean }} Soak
 * @typedef {Facts & { at: string; steps: Step[]; suites: Suite[]; soak?: Soak }} Run
 * @typedef {{ schema: number; version: string; commit: string; runs: Run[] }} Evidence
 */

/** A suite's step is its file's name, as ci.sh's sweep names it: `ios.test` for device-tests/ios.test.ts. */
const SUITE = /^(.+)\.test$/;

/**
 * One device's run as the evidence keeps it, from ci.sh's record of it, the report of each suite, and the soak's file.
 * @param {RunRecord} record
 * @param {(step: string) => Report | undefined} reportOf
 * @param {SoakFile | undefined} soak
 * @param {Facts} facts
 * @returns {Run}
 */
export function runOf(record, reportOf, soak, facts) {
  /** @type {Step[]} */
  const steps = [];
  /** @type {Suite[]} */
  const suites = [];
  for (const { step, exit, seconds = 0, postponed } of record.steps) {
    const file = SUITE.exec(step)?.[1];
    if (!file) {
      steps.push({ step, exit, seconds, ...(postponed && { postponed }) });
      continue;
    }
    const r = reportOf(step);
    const failed = r?.testResults.flatMap((t) =>
      t.assertionResults.filter((a) => a.status === 'failed'),
    );
    suites.push({
      file,
      exit,
      ...(postponed && { postponed }),
      passed: r?.numPassedTests ?? 0,
      failed: r?.numFailedTests ?? 0,
      skipped: (r?.numPendingTests ?? 0) + (r?.numTodoTests ?? 0),
      seconds,
      failures: r
        ? (failed ?? []).map((a) => a.fullName)
        : ['no report: its run ended before vitest wrote one'],
    });
  }
  const at = record.stamp.replace(
    /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,
    '$1-$2-$3T$4:$5:$6Z',
  );
  return { ...facts, at, steps, suites, ...(soak && { soak: soakOf(soak) }) };
}

/** @param {SoakFile} s @returns {Soak} */
const soakOf = (s) => ({
  minutes: Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6_000) / 10,
  asked: s.minutes,
  seed: s.seed,
  threshold: s.threshold,
  ratePct: s.summary.ratePct,
  calls: s.summary.calls,
  failedCalls: s.summary.failedCalls,
  mismatches: s.summary.mismatches.length,
  passed: s.summary.passed,
});

/**
 * The evidence with this run in it: in place of the same device's on the same commit, and alone on another commit.
 * @param {Evidence | undefined} was
 * @param {string} version
 * @param {string} commit
 * @param {Run} run
 * @returns {Evidence}
 */
export function merged(was, version, commit, run) {
  const same = (/** @type {Run} */ r) =>
    r.kind === run.kind && r.device === run.device && r.os === run.os;
  const kept =
    was?.commit === commit && was.version === version ? was.runs.filter((r) => !same(r)) : [];
  return { schema: 1, version, commit, runs: [...kept, run] };
}

/**
 * What a tag lacks, by this evidence: each problem a line. `changed` is what changed since its commit, none where that
 * commit is not an ancestor; `now` is the time of the check, as a commit's own time never grows old; `expected` each kind's suites, as device-suites lists them.
 * @param {Evidence | undefined} e
 * @param {{ version: string; now: number; changed: string[] | undefined; expected: Partial<Record<string, string[]>> }} o
 */
export function problems(e, { version, now, changed, expected }) {
  if (!e)
    return [`no ${FOLDER}/${version}.json: run scripts/ci.sh --release-evidence on this commit`];
  if (e.schema !== 1 || e.version !== version)
    return [`${FOLDER}/${version}.json is of ${e.version}, schema ${String(e.schema)}`];
  const at = e.commit.slice(0, 12);
  const out = [];
  if (!changed) out.push(`it ran on ${at}, which is not this commit nor one before it`);
  const shipped = (changed ?? []).filter((f) => !AFTER_RUN.test(f));
  if (shipped.length)
    out.push(
      `since ${at}, ${shipped.length} files changed that ship or are tested: ${shipped.slice(0, 5).join(', ')}`,
    );
  for (const kind of NEEDED)
    if (!e.runs.some((r) => r.kind === kind))
      out.push(`no sweep of ${kind === 'android' ? 'an Android device' : `a ${kind}`}`);
  for (const r of e.runs)
    out.push(...runProblems(r, now, expected[r.kind] ?? []).map((p) => `${r.device}: ${p}`));
  return out;
}

/**
 * @param {Run} r
 * @param {number} now
 * @param {string[]} expected
 */
function runProblems(r, now, expected) {
  const out = [];
  const age = (now - Date.parse(r.at)) / 86_400_000;
  if (!(age <= DAYS)) out.push(`run ${r.at.slice(0, 10)}, over ${DAYS} days ago`);
  for (const s of r.steps)
    if (s.exit !== 0)
      out.push(`step ${s.step} ${s.exit === null ? 'did not run' : `failed (exit ${s.exit})`}`);
  const absent = GATES.filter((g) => !r.steps.some((s) => s.step === g));
  if (absent.length) out.push(`no step ${absent.join(', ')}: its run left them out`);
  const ran = new Set(r.suites.map((s) => s.file));
  const missing = expected.filter((f) => !ran.has(f));
  if (missing.length)
    out.push(`${missing.length} suites not run: ${missing.slice(0, 5).join(', ')}`);
  // by its counts, as the smoke's summary reads a suite: vitest exits 0 on a file that skipped all it holds
  const idle = MAY_RUN_NOTHING[r.kind] ?? [];
  for (const s of r.suites)
    if (s.postponed) out.push(`${s.file} was postponed on a busy host, and measured nothing`);
    else if (s.failed > 0 || (s.exit !== 0 && s.exit !== 3))
      out.push(
        `${s.file} failed${s.failures[0] ? `: ${s.failures[0]}` : ` (exit ${String(s.exit)})`}`,
      );
    else if (s.passed === 0 && !idle.includes(s.file))
      out.push(
        `${s.file} ran nothing, ${s.skipped} skipped: here ${idle.length ? `only ${idle.join(', ')}` : 'no suite'} may`,
      );
  if (r.kind === 'iphone') return out;
  const k = r.soak;
  if (!k) out.push('no soak');
  else {
    if (k.minutes < SOAK_MINUTES) out.push(`soak of ${k.minutes} min, under ${SOAK_MINUTES}`);
    if (k.threshold < SOAK_RATE) out.push(`soak held to ${k.threshold} %, under ${SOAK_RATE}`);
    if (!k.passed || k.ratePct < k.threshold || k.mismatches > 0 || k.calls === 0)
      out.push(
        `soak failed: ${k.ratePct} % of ${k.calls} calls, ${k.mismatches} faults not reported as they should be`,
      );
  }
  return out;
}

/** @param {(string | number)[][]} rows */
const table = (rows) =>
  rows
    .flatMap((r, i) => [r, ...(i ? [] : [r.map(() => '---')])])
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n');

/**
 * The evidence as a page: each device, then each suite of it.
 * @param {Evidence} e
 */
export function page(e) {
  const sum = (/** @type {Run} */ r, /** @type {'passed' | 'failed' | 'skipped'} */ k) =>
    r.suites.reduce((n, s) => n + s[k], 0);
  const soak = (/** @type {Soak | undefined} */ k) =>
    k
      ? `${k.ratePct} % of ${k.calls} calls, ${k.minutes} min, ${k.passed ? 'passed' : 'failed'}`
      : '–';
  return [
    `# Release evidence: appdyno ${e.version}`,
    `Commit \`${e.commit}\`. Every suite each device takes, one file at a time, and the soak, run on a Mac by \`scripts/ci.sh --release-evidence\`.`,
    table([
      [
        'device',
        'OS',
        'Xcode',
        'macOS',
        'date',
        'suites',
        'tests passed',
        'failed',
        'skipped',
        'soak',
      ],
      ...e.runs.map((r) => [
        ...[r.device, r.os, r.host.xcode, r.host.macOS, r.at.slice(0, 10), r.suites.length],
        ...[sum(r, 'passed'), sum(r, 'failed'), sum(r, 'skipped'), soak(r.soak)],
      ]),
    ]),
    ...e.runs.flatMap((r) => [
      `## ${r.device}, ${r.os}`,
      table([
        ['suite', 'passed', 'failed', 'skipped', 'seconds'],
        ...r.suites.map((s) => [s.file, s.passed, s.failed, s.skipped, s.seconds]),
      ]),
    ]),
    '',
  ].join('\n\n');
}

/**
 * What git says of this repository. It throws where git fails: nothing said would read as nothing changed.
 * @param {...string} args
 */
const git = (...args) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', timeout: 60_000 }).trimEnd();

/**
 * What a device's or this Mac's own tool says, or nothing where it failed or is not here: a fact not read is `unknown`.
 * @param {string} command
 * @param {...string} args
 */
function probed(command, ...args) {
  const r = spawnSync(command, args, { cwd: repo, encoding: 'utf8', timeout: 60_000 });
  return r.status === 0 ? r.stdout.trim() : '';
}

/** @param {string} command @param {...string} args */
const holds = (command, ...args) => spawnSync(command, args, { cwd: repo }).status === 0;

/** @param {string} text @returns {unknown} */
const parsed = (text) => JSON.parse(text || '{}');

/** @param {string} path @returns {unknown} */
const read = (path) => (existsSync(path) ? parsed(readFileSync(path, 'utf8')) : undefined);

/**
 * A simulator, a runtime and a device type as `simctl list -j` says them, and an iPhone as `devicectl` does.
 * @typedef {{ devices?: Partial<Record<string, { udid: string; deviceTypeIdentifier: string }[]>> }} SimDevices
 * @typedef {{ runtimes?: { identifier: string; name: string; buildversion?: string }[] }} SimRuntimes
 * @typedef {{ devicetypes?: { identifier: string; name: string }[] }} SimTypes
 * @typedef {{ result?: { hardwareProperties?: { marketingName?: string }; deviceProperties?: { osVersionNumber?: string; osBuildUpdate?: string } } }} PhoneInfo
 */

/**
 * The device's model and OS, by what the platform's own tools say of it: a simulator by its type, not the name a person
 * gave it, and no serial. `said` is how a tool is asked, which a test answers in the tools' place.
 * @param {string} serial
 * @param {(command: string, ...args: string[]) => string} [said]
 * @returns {Facts}
 */
export function factsOf(serial, said = probed) {
  const kind = kindOf(serial);
  const xcode = /Xcode (\S+)\s+Build version (\S+)/.exec(said('xcodebuild', '-version'));
  const host = {
    macOS: said('sw_vers', '-productVersion') || 'unknown',
    xcode: xcode ? `${String(xcode[1])} (${String(xcode[2])})` : 'none',
    node: process.version,
  };
  const simctl = (/** @type {string} */ what) =>
    parsed(said('xcrun', 'simctl', 'list', what, '-j'));
  if (kind === 'simulator') {
    const { devices = {} } = /** @type {SimDevices} */ (simctl('devices'));
    const [runtime, d] =
      Object.entries(devices)
        .flatMap(([r, list = []]) =>
          list.filter((x) => x.udid === serial).map((x) => /** @type {const} */ ([r, x])),
        )
        .at(0) ?? [];
    const { runtimes = [] } = /** @type {SimRuntimes} */ (simctl('runtimes'));
    const { devicetypes = [] } = /** @type {SimTypes} */ (simctl('devicetypes'));
    const rt = runtimes.find((r) => r.identifier === runtime);
    const type = devicetypes.find((t) => t.identifier === d?.deviceTypeIdentifier);
    const os = rt ? `${rt.name} (${String(rt.buildversion)})` : 'unknown';
    return { kind, device: `${type?.name ?? 'an iOS'} simulator`, os, host };
  }
  if (kind === 'android') {
    const sdk = process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk');
    const prop = (/** @type {string} */ p) =>
      said(join(sdk, 'platform-tools/adb'), '-s', serial, 'shell', 'getprop', p);
    // a device adb no longer reaches is named by what it is, and its OS is not made up
    const model = prop('ro.product.model') || 'Android';
    const release = prop('ro.build.version.release');
    const os = release ? `Android ${release} (API ${prop('ro.build.version.sdk')})` : 'unknown';
    return { kind, device: serial.startsWith('emulator-') ? `${model} emulator` : model, os, host };
  }
  const file = join(repo, '.ci', `device-${String(process.pid)}.json`);
  said(
    'xcrun',
    'devicectl',
    'device',
    'info',
    'details',
    '--device',
    serial,
    '--json-output',
    file,
  );
  const { result: r } = /** @type {PhoneInfo} */ (read(file) ?? {});
  rmSync(file, { force: true });
  const p = r?.deviceProperties;
  const os = p ? `iOS ${String(p.osVersionNumber)} (${String(p.osBuildUpdate)})` : 'unknown';
  return { kind, device: r?.hardwareProperties?.marketingName ?? 'an iPhone', os, host };
}

/**
 * What in the tree differs from its commit, but the evidence itself: before a run, files not tracked too, as a stray
 * test file would run; after it, the tracked ones alone, as a sweep may leave a folder of its own behind.
 * @param {'all' | 'no'} untracked
 */
const changes = (untracked) =>
  git('status', '--porcelain', `--untracked-files=${untracked}`, '--', '.', `:!${FOLDER}`)
    .split('\n')
    .filter(Boolean);

const versionHere = () =>
  /** @type {{ version: string }} */ (read(join(repo, 'packages/appdyno/package.json'))).version;

/** @param {string} version */
const evidenceOf = (version) =>
  /** @type {Evidence | undefined} */ (read(join(repo, FOLDER, `${version}.json`)));

/**
 * This run's sweep and soak, into this version's evidence.
 * @param {string} recordFile
 * @param {string} serial
 * @param {string} commit
 */
function add(recordFile, serial, commit) {
  if (git('rev-parse', 'HEAD') !== commit) {
    console.error(`HEAD moved from ${commit} while it ran: nothing written`);
    return 2;
  }
  const record = /** @type {RunRecord} */ (read(recordFile));
  const logs = (/** @type {string} */ name) => join(repo, '.ci/logs', `${record.stamp}-${name}`);
  const run = runOf(
    record,
    (step) => /** @type {Report | undefined} */ (read(logs(`${step}.json`))),
    /** @type {SoakFile | undefined} */ (read(join(logs('soak'), 'soak.json'))),
    factsOf(serial),
  );
  const version = versionHere();
  const file = join(repo, FOLDER, `${version}.json`);
  mkdirSync(dirname(file), { recursive: true });
  const was = evidenceOf(version);
  if (was && was.commit !== commit)
    console.log(
      `${FOLDER}/${version}.json held ${was.commit}: it starts again with this commit's run`,
    );
  const e = merged(was, version, commit, run);
  writeFileSync(file, `${JSON.stringify(e, null, 2)}\n`);
  console.log(`${FOLDER}/${version}.json: ${run.device}, ${String(run.suites.length)} suites`);
  return 0;
}

/**
 * What a tag of HEAD lacks, said, and the page of what there is.
 * @param {string} version
 */
function check(version) {
  const e = evidenceOf(version);
  const ran = e?.commit ?? '';
  const ancestor =
    /^[0-9a-f]{40}$/.test(ran) && holds('git', 'merge-base', '--is-ancestor', ran, 'HEAD');
  const p = problems(e, {
    version,
    now: Date.now(),
    // a file moved into the docs is one taken from the code: both of its paths
    changed: ancestor
      ? git('diff', '--name-only', '--no-renames', ran, 'HEAD').split('\n').filter(Boolean)
      : undefined,
    expected: Object.fromEntries(
      NEEDED.map((kind) => [
        kind,
        suitesOf(kind).map((f) => f.replace(/^device-tests\/|\.test\.ts$/g, '')),
      ]),
    ),
  });
  if (e) {
    const text = page(e);
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  }
  for (const line of p) console.error(`release evidence: ${line}`);
  return p.length ? 1 : 0;
}

/** @param {string[]} args */
function main([command, ...args]) {
  if (command === 'ready' || command === 'add') {
    const left = changes(command === 'ready' ? 'all' : 'no');
    if (left.length) {
      console.error(
        `commit first: a run of code not committed proves nothing of a commit\n${left.join('\n')}`,
      );
      return 2;
    }
  }
  if (command === 'ready') return 0;
  if (command === 'add' && args.length === 3)
    return add(args[0] ?? '', args[1] ?? '', args[2] ?? '');
  const version = args[0] ?? versionHere();
  if (command === 'check') return check(version);
  if (command === 'show') {
    const e = evidenceOf(version);
    process.stdout.write(
      e ? page(e) : `# Release evidence: appdyno ${version}\n\nNone was committed.\n`,
    );
    return 0;
  }
  console.error(
    'usage: release-evidence.mjs ready | add <run.json> <id> <commit> | check [<version>] | show [<version>]',
  );
  return 2;
}

if (realpathSync(process.argv[1] ?? '') === import.meta.filename)
  process.exitCode = main(process.argv.slice(2));
