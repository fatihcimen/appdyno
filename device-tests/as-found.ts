import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect } from 'vitest';
import { changed, putBack, readState, type State } from './found-state.js';
import { devicesOfRun } from './run-devices.js';

/**
 * Every suite on a device, by the config: each device of the run stands after a file as it stood before it. What one
 * left was read by the suites after it, hours apart from its cause: a screen left in landscape failed the network
 * window, and a page of Settings left open the location prompt, in the emulator's sweep of 1.6.1. A file that leaves
 * something fails, and the device is put back, so that it fails alone.
 */
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
/** An agent lets go of what it holds 2 s after its last host, a record of a setting put back 3 s after it. */
const LETS_GO_MS = 12_000;
const LOOK_MS = 500;
const ASK_MS = 30_000;

const exec = promisify(execFile);
const run = async (file: string, args: string[]) => {
  const at = file === 'adb' && sdk ? join(sdk, 'platform-tools/adb') : file;
  return (await exec(at, args, { timeout: ASK_MS, maxBuffer: 1 << 24 })).stdout;
};

/** What `id` still has otherwise once it had the time to let go; none where it no longer answers. */
async function leftOf(id: string, was: State) {
  const end = Date.now() + LETS_GO_MS;
  for (;;) {
    const now = await readState(id, run);
    const left = now ? changed(was, now) : [];
    if (!now || left.length === 0 || Date.now() > end) return { now, left };
    await new Promise((r) => setTimeout(r, LOOK_MS));
  }
}

const devices = devicesOfRun();
if (devices.length > 0) {
  const before = new Map<string, State>();
  beforeAll(async () => {
    await Promise.all(
      devices.map(async (id) => {
        const was = await readState(id, run);
        if (was) before.set(id, was);
        // an iPhone, which has no command for it, or a device a suite boots itself
        else
          console.warn(`${id}: what this file leaves of it is not checked, its state was not read`);
      }),
    );
  }, 60_000);
  afterAll(async () => {
    const all = await Promise.all(
      [...before].map(async ([id, was]) => {
        const { now, left } = await leftOf(id, was);
        if (!now) console.warn(`${id}: what this file left of it is not known, it did not answer`);
        else
          for (const [file, args] of putBack(id, was, now))
            await run(file, args).catch((e: unknown) => {
              console.warn(`${id}: not put back: ${e instanceof Error ? e.message : String(e)}`);
            });
        return left.map((what) => `${id}: ${what}`);
      }),
    );
    expect(all.flat(), 'this file left a device otherwise than it found it').toEqual([]);
  }, 120_000);
}
