// device-summary.md, what a run of device suites leaves and a release attaches beside what it vouches for: the device,
// its OS, the Xcode and the date in the columns of docs/reference/tools-tested.md's tested versions, then each suite's
// counts and seconds. scripts/sim-smoke.mjs writes a simulator's with these; after the Android smoke's suites,
// scripts/ci.sh --smoke-android runs, for an emulator:
//   node scripts/device-summary.mjs <serial> <vitest JSON report> <folder>
// It exits 3 where the contract suite did not run whole, a test of it that skipped itself being one the smoke did not
// try, and where any suite of the report ran nothing.
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

/**
 * A file of vitest's JSON report.
 * @typedef {{ name: string; startTime: number; endTime: number; assertionResults: { status: string }[] }} FileResult
 */

/**
 * Each suite's tests that passed, failed and were skipped, and its seconds.
 * @param {FileResult[]} files
 */
export const counts = (files) =>
  files.map((f) => {
    /** @param {string} status */
    const of = (status) => f.assertionResults.filter((a) => a.status === status).length;
    const [passed, failed] = [of('passed'), of('failed')];
    const skipped = f.assertionResults.length - passed - failed;
    const seconds = Math.round((f.endTime - f.startTime) / 1000);
    return { suite: basename(f.name), passed, failed, skipped, seconds };
  });

/** @param {(string | number)[][]} rows */
const table = (rows) =>
  rows
    .flatMap((r, i) => [r, ...(i ? [] : [r.map(() => '---')])])
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n');

/**
 * The summary: `head` is the row of the tested versions, `said` what comes between it and the suites, `after` what
 * follows them.
 * @param {FileResult[]} files
 * @param {Record<string, string>} head
 * @param {string[]} said
 * @param {string[]} [after]
 */
export const summary = (files, head, said, after = []) =>
  [
    '# Device summary',
    table([Object.keys(head), Object.values(head)]),
    ...said,
    table([
      ['suite', 'passed', 'failed', 'skipped', 'seconds'],
      ...counts(files).map((s) => [s.suite, s.passed, s.failed, s.skipped, s.seconds]),
    ]),
    ...after,
    '',
  ].join('\n\n');

/**
 * device-summary.md in `out`, and in the job's own summary where GitHub gives one.
 * @param {string} out
 * @param {string} text
 */
export function writeSummary(out, text) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'device-summary.md'), text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
}

/**
 * The files of a report vitest wrote, none where it wrote none: a boot or a build that failed leaves none.
 * @param {string} report
 * @returns {FileResult[]}
 */
export function resultsIn(report) {
  try {
    /** @type {unknown} */
    const written = JSON.parse(readFileSync(report, 'utf8'));
    return /** @type {{ testResults: FileResult[] }} */ (written).testResults;
  } catch {
    return [];
  }
}

/**
 * What a command printed, nothing where it did not run.
 * @param {string} command
 * @param {string[]} args
 */
const out = (command, args) => {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout: 30_000 });
  // one that could not start has no output at all
  return r.error ? '' : r.stdout.trim();
};

/** The host as a person names it, a Linux by its distribution, and its processor. */
function host() {
  const release = existsSync('/etc/os-release') ? readFileSync('/etc/os-release', 'utf8') : '';
  const linux = /^PRETTY_NAME="?([^"\n]*)"?$/m.exec(release)?.[1];
  const mac = linux ? undefined : out('sw_vers', ['-productVersion']);
  return `${linux ?? `macOS ${mac ?? '?'}`}, ${out('uname', ['-m'])}`;
}

/**
 * @param {string} serial
 * @param {string} report
 * @param {string} folder
 */
function android(serial, report, folder) {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const adb = sdk ? join(sdk, 'platform-tools/adb') : 'adb';
  /** @param {string} name */
  const prop = (name) => out(adb, ['-s', serial, 'shell', 'getprop', name]);
  const emulator = /version ([\d.]+)/.exec(
    out(sdk ? join(sdk, 'emulator/emulator') : 'emulator', ['-version']),
  )?.[1];
  const files = resultsIn(report);
  const commit = process.env.GITHUB_SHA ?? out('git', ['rev-parse', 'HEAD']);
  const head = {
    device: `Android emulator, ${prop('ro.product.model')}`,
    OS: `Android ${prop('ro.build.version.release')}, API ${prop('ro.build.version.sdk')} (${prop('ro.build.id')})`,
    Xcode: 'none',
    date: new Date().toISOString().slice(0, 10),
  };
  const by = emulator ? `, emulator ${emulator}` : '';
  writeSummary(
    folder,
    summary(files, head, [
      `Commit \`${commit}\`, on ${host()}${by}. The contract suite whole, keys, flows replayed by the built command line and a run's report.`,
    ]),
  );
  const suites = counts(files);
  const contract = suites.find((s) => s.suite === 'android.test.ts');
  const short = [
    ...(!contract || contract.passed + contract.failed === 0 || contract.skipped > 0
      ? [
          `the contract suite did not run whole: ${contract ? `${String(contract.passed + contract.failed)} ran, ${String(contract.skipped)} skipped` : 'not in the report'}`,
        ]
      : []),
    // the check of the whole report passes a run in which one suite tried something
    ...suites.filter((s) => s.passed + s.failed === 0).map((s) => `${s.suite} ran nothing`),
  ];
  if (short.length > 0) {
    console.error(short.join('\n'));
    process.exit(3);
  }
}

function main() {
  const [serial, report, folder] = process.argv.slice(2);
  if (!serial || !report || !folder) {
    console.error('usage: node scripts/device-summary.mjs <serial> <vitest JSON report> <folder>');
    process.exit(2);
  }
  android(serial, report, folder);
}

// scripts/sim-smoke.mjs takes the summary from here
if (realpathSync(process.argv[1] ?? '') === import.meta.filename) main();
