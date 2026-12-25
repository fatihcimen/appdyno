// Stops the iOS runner an install left on a simulator, by the home folder it kept its state in.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A runner outlives its server: stopped here, or it would run on from files about to go.
 * @param {string} home
 * @param {string} udid
 */
export function stopRunner(home, udid) {
  const state = join(home, 'Library/Caches/appdyno', `ios-${udid}.json`);
  if (!existsSync(state)) return;
  try {
    /** @type {unknown} */
    const runner = JSON.parse(readFileSync(state, 'utf8'));
    process.kill(/** @type {{ pid: number }} */ (runner).pid, 'SIGTERM');
  } catch {
    /* gone already */
  }
}
