// Which device suites a device can take, and whether a run of them ran anything: vitest exits 0 on a file that skipped
// all it holds, so a green run could mean nothing was tried. Run by `scripts/ci.sh`.
//
//   node scripts/device-suites.mjs of <serial>         its variable, then a suite a line: each file that reads it,
//                                                      in the order a sweep runs them
//   node scripts/device-suites.mjs of <serial> release  the same, of a phone only those a release runs on it
//   node scripts/device-suites.mjs measuring           the suites that measure, a name a line
//   node scripts/device-suites.mjs windows             the suites that open a window of the Mac app, a name a line
//   node scripts/device-suites.mjs check <report>      exit 3 where a vitest JSON report ran nothing, each test named
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const SUITES = join(import.meta.dirname, '../device-tests');

/** A suite's name, by its file. */
/** @param {string} file */
export const nameOf = (file) => file.replace(/^device-tests\/|\.test\.ts$/g, '');

/** What names a device to a suite. A suite gates on these, and never takes a device by default. */
/** @type {Record<string, string>} */
const VARIABLES = {
  android: 'APPDYNO_ANDROID_SERIAL',
  simulator: 'APPDYNO_IOS_UDID',
  iphone: 'APPDYNO_IPHONE_UDID',
};

/** A simulator's id is a UUID, an iPhone's is its chip and a number; anything else is what adb names. */
/** @param {string} serial */
export const kindOf = (serial) =>
  /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(serial)
    ? 'simulator'
    : /^[0-9A-F]{8}-[0-9A-F]{16}$|^[0-9a-f]{40}$/i.test(serial)
      ? 'iphone'
      : 'android';

/** What a release calls a device: a phone is a person's own, and no emulator answers for it. */
/** @param {string} serial */
export const releaseKindOf = (serial) => {
  const kind = kindOf(serial);
  return kind === 'android' && !serial.startsWith('emulator-') ? 'android-phone' : kind;
};

/**
 * What a release runs on a phone, by its kind there: a person's own phone, with their apps, messages and photos on it.
 * Each of these suites drives the fixture alone, which the sweep installs and takes off again. None opens another app,
 * reads the home or the lock screen, the clipboard or a notification, or changes a setting it does not put back. What
 * needs one of those runs on the emulator and the simulator, whose sweeps take every suite.
 * @type {Partial<Record<string, string[]>>}
 */
export const ON_A_PHONE = {
  iphone: [
    'app-browse',
    'app-data',
    'covered',
    'flows',
    'iphone-logs',
    'iphone-mcp',
    'journey',
    'live.iphone',
    'measures-iphone',
    'picture-words',
    'scroll',
    'watch',
  ],
  'android-phone': [
    'app-browse',
    'app-data',
    'battery',
    'covered',
    'crashes',
    'exits',
    'flows',
    'journey',
    'mcp-stdio',
    'measures-android',
    'network-h2.android',
    'perf',
    'picture-words',
    'scroll',
    'start-info',
    'surface',
    'views.android',
    'vitals',
    'watch',
  ],
};

/** A suite that gates on helpers.ts's IPHONE reads the iPhone's variable there, not in its own text. */
const BY_HELPERS = {
  APPDYNO_IPHONE_UDID: /import \{[^}]*\bIPHONE\b[^}]*\} from '\.\/helpers\.js'/,
};

/**
 * The suites whose cases hold a measured time, rate or share of a core to a bound, which this Mac's load moves: a sweep
 * runs them first, each once the Mac is quiet, as one read in the load a boot or the suites before it left failed its
 * whole sweep.
 */
export const MEASURING = [
  'baseline-profile',
  'frame-cause',
  'function-diff',
  'gate-why',
  'ios-perf',
  'journey',
  'mac-speed',
  'mac-use',
  'measure-wrap',
  'measures-android',
  'measures-sim',
  'mirror.record',
  'perf',
  'perf-compare',
  'readme-pictures',
  'start-info',
  'timeline',
  'vitals',
];
/**
 * The suites that shut a device down, boot one or kill one: a sweep runs them last, as a boot loads this Mac for
 * minutes after it says booted. One that measures too is here, and waits for the quiet itself.
 */
export const RESTARTING = [
  'driving',
  'hub',
  'hub-switch',
  'hub.pool',
  'lean.emulator',
  'lean.simulator',
  'lifecycle',
  'mirror.android',
  'mirror.simulator',
  'pool',
  'simulator-create',
];

/**
 * What a suite's text says where it opens a window of the Mac app: it starts the viewer, or the hub, which starts one. A
 * sweep asks before each such suite whether macOS still lets it click, as Accessibility taken from the app mid-sweep
 * failed every window suite after it.
 */
const OPENS_WINDOW = /\bViewerProcess\b|\bviewerBinary\b|\brunHub\(/;

/** The suites that open a window of the Mac app, a name each. */
const windowSuites = () =>
  readdirSync(SUITES)
    .filter((f) => f.endsWith('.test.ts'))
    .filter((f) => OPENS_WINDOW.test(readFileSync(join(SUITES, f), 'utf8')))
    .map((f) => f.replace(/\.test\.ts$/, ''));

/**
 * Within its part a sweep runs a suite by its file's name, but these two. mac-use keeps every core but two busy while
 * it runs, and a measure after it would wait out the load it leaves: it is the last of the measures. hub-switch waits
 * for a quiet Mac before it times a choice, and waited some 5 minutes for one after driving's reboots: it is the first of
 * the suites that restart a device, which a release's soak runs just before.
 */
const LAST_MEASURE = 'mac-use';
const FIRST_RESTART = 'hub-switch';

/** Where a sweep runs a suite, by its file: the measuring ones, the rest, then the restarting ones. */
/** @param {string} file */
const place = (file) => {
  const name = file.replace(/\.test\.ts$/, '');
  const part = RESTARTING.includes(name) ? 2 : MEASURING.includes(name) ? 0 : 1;
  return part * 3 + (name === FIRST_RESTART ? 0 : name === LAST_MEASURE ? 2 : 1);
};

/** @param {string} variable */
const suites = (variable) =>
  readdirSync(SUITES)
    .filter((f) => f.endsWith('.test.ts'))
    .filter((f) => {
      const text = readFileSync(join(SUITES, f), 'utf8');
      const helpers = /** @type {Record<string, RegExp | undefined>} */ (BY_HELPERS)[variable];
      return text.includes(variable) || !!helpers?.test(text);
    })
    .sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1))
    .map((f) => `device-tests/${f}`);

/** The suites a release runs on a kind of device, as `of` lists them: every one it takes, and of a phone its own. */
/** @param {string} kind */
export const suitesOf = (kind) => {
  const all = suites(VARIABLES[kind === 'android-phone' ? 'android' : kind] ?? '');
  const some = ON_A_PHONE[kind];
  return some ? all.filter((f) => some.includes(nameOf(f))) : all;
};

function main() {
  const [command, argument, of] = process.argv.slice(2);
  if (command === 'of' && argument) {
    const variable = VARIABLES[kindOf(argument)] ?? '';
    const taken = of === 'release' ? suitesOf(releaseKindOf(argument)) : suites(variable);
    console.log([variable, ...taken].join('\n'));
  } else if (command === 'measuring') {
    console.log(MEASURING.join('\n'));
  } else if (command === 'restarting') {
    console.log(RESTARTING.join('\n'));
  } else if (command === 'windows') {
    console.log(windowSuites().join('\n'));
  } else if (command === 'check' && argument) {
    /** @type {unknown} */
    const report = JSON.parse(readFileSync(argument, 'utf8'));
    const {
      numPassedTests,
      numFailedTests,
      numTotalTests,
      testResults = [],
    } = /** @type {{ numPassedTests: number; numFailedTests: number; numTotalTests: number; testResults?: { assertionResults: { fullName: string }[] }[] }} */ (
      report
    );
    if (numPassedTests + numFailedTests === 0) {
      console.log(`ran nothing: all ${numTotalTests} tests skipped`);
      // each by its name, into the step's log: the count alone says nothing of which gate kept them
      for (const t of testResults)
        for (const a of t.assertionResults) console.log(`  ${a.fullName}`);
      process.exit(3);
    }
  } else {
    console.error(
      'usage: device-suites.mjs of <serial> [release] | measuring | restarting | windows | check <report.json>',
    );
    process.exit(2);
  }
}

// release-evidence.mjs reads the lists too
if (realpathSync(process.argv[1] ?? '') === import.meta.filename) main();
