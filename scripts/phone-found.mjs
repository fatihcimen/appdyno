// What a release's sweep leaves on a person's own phone: nothing. The apps it has are read before the first suite, and
// after the last one what the sweep installed is taken off and the apps that were there are looked for again. Settings
// are not read here: device-tests/as-found.ts holds each suite to those. Run by `scripts/ci.sh`.
//
//   node scripts/phone-found.mjs before <serial> <file>   the phone's apps into the file, exit 2 where it says none
//   node scripts/phone-found.mjs after <serial> <file>    ours off, theirs there: exit 1 where one of theirs is gone
//   node scripts/phone-found.mjs install <serial> <apk>   by appdyno as built, which answers what the phone asks of it
//
// The file is a list of a person's apps: it stays on this Mac, in .ci, and `after` deletes it.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { kindOf } from './device-suites.mjs';

/** The apps only this repository's builds have: its fixtures, and its runner by each of the names signing gives it. */
const OURS = /^dev\.appdyno\.|\.appdynoRunner\.xctrunner$/i;
/** Where adb's own user may write, and the agent and its records are put. */
const TMP = '/data/local/tmp';

/** @typedef {{ apps: string[]; files: string[] }} Found */

/** @param {string} command @param {string[]} args */
const run = (command, ...args) => spawnSync(command, args, { encoding: 'utf8', timeout: 120_000 });

/** @param {string} serial */
function android(serial) {
  const adb = join(
    process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk'),
    'platform-tools/adb',
  );
  const on = (/** @type {string[]} */ ...args) => run(adb, '-s', serial, ...args);
  return {
    /** @returns {Found} */
    read: () => ({
      apps: on('shell', 'pm list packages -3')
        .stdout.split('\n')
        .flatMap((line) => /^package:(\S+)/.exec(line)?.[1] ?? []),
      files: on('shell', `ls ${TMP}`)
        .stdout.split('\n')
        .map((name) => name.trim())
        .filter((name) => /^appdyno[\w.-]*$/.test(name)),
    }),
    remove: (/** @type {string} */ app) => on('uninstall', app),
    forget: (/** @type {string} */ name) => on('shell', `rm -rf ${TMP}/${name}`),
  };
}

/** @param {string} udid */
function iphone(udid) {
  const ctl = (/** @type {string[]} */ ...args) => run('xcrun', 'devicectl', 'device', ...args);
  return {
    /** @returns {Found} */
    read: () => {
      const file = join('.ci', `apps-${String(process.pid)}.json`);
      ctl('info', 'apps', '--device', udid, '--include-all-apps', '--json-output', file);
      const said = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
      rmSync(file, { force: true });
      const { result } =
        /** @type {{ result?: { apps?: { bundleIdentifier: string; removable?: boolean }[] } }} */ (
          JSON.parse(said)
        );
      return {
        apps: (result?.apps ?? []).filter((a) => a.removable).map((a) => a.bundleIdentifier),
        files: [],
      };
    },
    remove: (/** @type {string} */ app) => ctl('uninstall', 'app', '--device', udid, app),
    forget: () => undefined,
  };
}

/** @param {number} n */
const appsThat = (n) => (n === 1 ? '1 app' : `${String(n)} apps`);

/** @param {string | undefined} command @param {string} serial @param {string} file */
function main(command, serial, file) {
  const phone = kindOf(serial) === 'iphone' ? iphone(serial) : android(serial);
  if (command === 'before') {
    const found = phone.read();
    // a phone with no app of its person's is none that was read
    if (!found.apps.length) {
      console.error('the phone did not say which apps it has, so what a sweep leaves is not known');
      return 2;
    }
    writeFileSync(file, JSON.stringify(found), { mode: 0o600 });
    console.log(`${appsThat(found.apps.length)} on the phone before the sweep`);
    return 0;
  }
  const was = /** @type {Found} */ (JSON.parse(readFileSync(file, 'utf8')));
  const ran = phone.read();
  for (const app of ran.apps.filter((a) => OURS.test(a) && !was.apps.includes(a))) {
    phone.remove(app);
    console.log(`taken off: ${app}`);
  }
  for (const name of ran.files.filter((f) => !was.files.includes(f))) phone.forget(name);
  const now = phone.read();
  if (!now.apps.length) {
    console.error(`the phone did not say which apps it has now: ${file} has those it had`);
    return 2;
  }
  const left = now.apps.filter((a) => OURS.test(a) && !was.apps.includes(a));
  const gone = was.apps.filter((a) => !now.apps.includes(a));
  const came = now.apps.filter((a) => !OURS.test(a) && !was.apps.includes(a));
  if (left.length) console.error(`still on the phone: ${left.join(', ')}`);
  if (gone.length) console.error(`gone from the phone: ${gone.join(', ')}`);
  if (came.length)
    console.log(`${appsThat(came.length)} came meanwhile, not by this sweep: left there`);
  rmSync(file);
  if (left.length || gone.length) return 1;
  console.log(`the ${appsThat(was.apps.length)} that were there are there`);
  return 0;
}

/** @param {string} serial @param {string} path */
async function install(serial, path) {
  // typed by its source: the build's own types are not there where a clean checkout is linted
  const built = '../packages/appdyno/dist/index.js';
  const { connect } = /** @type {typeof import('../packages/appdyno/src/index.js')} */ (
    await import(built)
  );
  const phone = connect({ device: serial });
  try {
    console.log((await phone.tool('manage_app', { action: 'install', path })).text);
  } finally {
    for (const line of (await phone.close()).cleanup) console.error(line);
  }
}

const [command, serial, file] = process.argv.slice(2);
if (command === 'install' && serial && file) await install(serial, file);
else if (['before', 'after'].includes(command ?? '') && serial && file)
  process.exitCode = main(command, serial, file);
else {
  console.error('usage: phone-found.mjs before | after <serial> <file>, install <serial> <apk>');
  process.exitCode = 2;
}
