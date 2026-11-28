import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach } from 'vitest';
import { stateDir } from './workspace.js';

/**
 * Every suite on a device, by the config: where a run keeps what it leaves (`APPDYNO_SMOKE_OUT`, as the smokes on a
 * hosted runner do, which no one watches), the device's screen as a case failed on it, named by the case, and on a
 * simulator the runner's log as it stood then, each start of a runner beginning it again, and the system's last minutes.
 */
const out = process.env.APPDYNO_SMOKE_OUT;
const udid = process.env.APPDYNO_IOS_UDID;
const serial = process.env.APPDYNO_ANDROID_SERIAL;
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
const SYSTEM =
  'process == "SpringBoard" OR subsystem BEGINSWITH "com.apple.launchservices" OR eventMessage CONTAINS[c] "appdyno"';

/** The screen, and what else tells why, of the one device the run has. */
function keep(named: string) {
  if (udid) {
    execFileSync('xcrun', ['simctl', 'io', udid, 'screenshot', `${named}.png`], {
      stdio: 'ignore',
      timeout: 30_000,
    });
    copyFileSync(join(stateDir(), `ios-${udid}.log`), `${named}.runner.log`);
    // what the home screen and the system did, as whether a link's "Open in …?" was opened or cancelled
    const system = execFileSync(
      'xcrun',
      [
        'simctl',
        'spawn',
        udid,
        'log',
        'show',
        '--last',
        '3m',
        '--style',
        'compact',
        '--predicate',
        SYSTEM,
      ],
      { timeout: 60_000, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    writeFileSync(`${named}.system.log`, system);
  } else if (serial) {
    const adb = sdk ? join(sdk, 'platform-tools/adb') : 'adb';
    const png = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], {
      timeout: 30_000,
      maxBuffer: 1 << 26,
    });
    writeFileSync(`${named}.png`, png);
  }
}

if (out && (udid || serial))
  beforeEach(({ task, onTestFailed }) => {
    onTestFailed(() => {
      try {
        keep(join(out, task.name.replace(/[^\w.-]+/g, '-').slice(0, 80)));
      } catch {
        // a screen or a log that cannot be taken leaves the failure as it was
      }
    });
  });
