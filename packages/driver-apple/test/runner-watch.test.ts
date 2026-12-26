import { spawn, type ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { launchdOf } from '../src/simctl.js';
import { watchRunner } from '../src/runner-watch.js';

const UDID = 'FAC55233-3F44-498D-A3A6-9EE0DE3EAFF0';
const TEST = 'only-testing:Runner/RunnerTests/testServe';
const started: ChildProcess[] = [];

/** A process that runs until it is ended, its command line naming these words. */
const standIn = (...words: string[]) => {
  const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', ...words], {
    stdio: 'ignore',
  });
  started.push(p);
  return p;
};
/** How it ended, or `running` where it had not within `ms`. */
const endOf = (p: ChildProcess, ms: number) =>
  new Promise<string>((resolve) => {
    const t = setTimeout(() => resolve('running'), ms);
    p.once('exit', (code, signal) => {
      clearTimeout(t);
      resolve(signal ?? String(code));
    });
  });

afterEach(() => {
  for (const p of started.splice(0)) p.kill('SIGKILL');
});

describe("a simulator's runner", () => {
  it('is found to be watched by the launchd_sim of its own simulator, and none where that is down', () => {
    const ps = [
      '  300     1 S    launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/FAC55233-3F44-498D-A3A6-9EE0DE3EAFFF/data/var/run/launchd_bootstrap.plist',
      `  301     1 S    launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/${UDID}/data/var/run/launchd_bootstrap.plist`,
    ].join('\n');
    expect(launchdOf(ps, UDID)).toBe(301);
    expect(launchdOf(ps.split('\n')[0] ?? '', UDID)).toBeUndefined();
  });

  it('ends by SIGTERM once its simulator has gone, whatever became of the host that started it', async () => {
    const xcodebuild = standIn(`id=${UDID}`, TEST);
    const simulator = standIn('launchd_sim');
    watchRunner(Number(xcodebuild.pid), Number(simulator.pid), UDID, TEST);
    expect(await endOf(xcodebuild, 1_500)).toBe('running');
    simulator.kill('SIGKILL');
    expect(await endOf(xcodebuild, 5_000)).toBe('SIGTERM');
  });

  it('leaves alone a process its pid went to, of another command line', async () => {
    const other = standIn(`id=${UDID}`);
    const simulator = standIn('launchd_sim');
    watchRunner(Number(other.pid), Number(simulator.pid), UDID, TEST);
    simulator.kill('SIGKILL');
    expect(await endOf(other, 2_500)).toBe('running');
  });
});
