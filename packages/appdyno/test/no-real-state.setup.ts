import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { userInfo } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/**
 * Runs in every worker of a unit test run, before any test: a call on this host's own state folders is a breach,
 * whoever makes it and whatever swallows the error, as the prune's own `catch` did. It throws, and it leaves a line that
 * fails the run at its end (`no-real-state.teardown.ts`). Real traces were pruned this way once, by tests that looked at
 * them.
 */
const home = userInfo().homedir;
/** An XDG folder as `core/src/host.ts` takes it: the variable where it is an absolute path, else its default. */
const xdg = (name: string, otherwise: string) => {
  const said = process.env[name];
  return said && isAbsolute(said) ? said : join(home, otherwise);
};
/** A Mac's, and on any host Linux's too: a test may be Linux on a Mac, and the other way round. */
export const REAL = [
  ...new Set(
    [
      join(home, 'Library/Caches'),
      // where a saved passcode's wrong tries are counted, whatever a variable says
      join(home, 'Library/Application Support'),
      join(home, '.local/state'),
      xdg('XDG_STATE_HOME', '.local/state'),
      xdg('XDG_CACHE_HOME', '.cache'),
    ].map((dir) => join(dir, 'appdyno')),
  ),
];
const real = REAL.map((dir) => `${dir.toLowerCase()}/`);

/** Every call that takes a path first, or a path second for those that copy or move. */
const CALLS = [
  'access',
  'appendFile',
  'chmod',
  'copyFile',
  'cp',
  'exists',
  'lstat',
  'mkdir',
  'mkdtemp',
  'open',
  'opendir',
  'readdir',
  'readFile',
  'readlink',
  'realpath',
  'rename',
  'rm',
  'rmdir',
  'stat',
  'symlink',
  'truncate',
  'unlink',
  'utimes',
  'writeFile',
];

const breachFile = process.env.APPDYNO_TEST_BREACH_FILE;
if (breachFile === undefined)
  throw new Error('APPDYNO_TEST_BREACH_FILE is missing: vitest.config.ts sets it');
const note = fs.appendFileSync;

const run = process.env.APPDYNO_STATE_DIR;
if (run === undefined) throw new Error('APPDYNO_STATE_DIR is missing: vitest.config.ts sets it');
// each test file's own, within the run's: a fake device keeps its files by its serial, which files in two workers share
process.env.APPDYNO_STATE_DIR = fs.mkdtempSync(join(run, 'file-'));

/** A test of this guard itself sets this: what it provokes is no breach. */
export const provoked = { now: false };

const isReal = (p: unknown): p is string | URL | Buffer => {
  const path = p instanceof URL ? p.pathname : Buffer.isBuffer(p) ? p.toString() : p;
  if (typeof path !== 'string') return false;
  const at = `${resolve(path).toLowerCase()}/`;
  return real.some((dir) => at.startsWith(dir));
};

const watch = (on: Record<string, unknown>, name: string, promised = false) => {
  const real = on[name];
  if (typeof real !== 'function') return;
  const watched = function (this: unknown, ...args: unknown[]) {
    const hit = args.slice(0, 2).find(isReal);
    if (hit === undefined) return real.apply(this, args) as unknown;
    if (!provoked.now) note(breachFile, `${name} ${String(hit)}\n`);
    const refused = new Error(`a unit test reached this host's own state: ${name} ${String(hit)}`);
    if (promised) return Promise.reject(refused);
    throw refused;
  };
  // `realpathSync.native` is a call of its own, watched as the one it hangs on
  on[name] = Object.assign(watched, real);
  watch(on[name] as Record<string, unknown>, 'native');
};

for (const call of CALLS) {
  watch(fs, call);
  watch(fs, `${call}Sync`);
  watch(fs.promises, call, true);
}
syncBuiltinESMExports();
