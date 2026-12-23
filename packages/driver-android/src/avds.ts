import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { studioSdk } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Adb } from './adb.js';
import { fetchable, fetchedEmulator } from './emulator-fetch.js';
import { emulatorRuns } from './emulator-runs.js';

export const sdkDir = () => process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? studioSdk();

/** The AVDs' folder: ANDROID_AVD_HOME, where both `avdmanager` and the emulator look when it is set. */
export const avdDir = () => process.env.ANDROID_AVD_HOME ?? join(homedir(), '.android/avd');

/** The SDK's emulator, or where it has none, the one appdyno fetched, once there is one. */
export const emulatorBin = () => {
  const own = join(sdkDir(), 'emulator/emulator');
  return existsSync(own) || !existsSync(fetchedEmulator()) ? own : fetchedEmulator();
};

const listAvds = () =>
  new Promise<string[]>((resolve, reject) => {
    if (!existsSync(emulatorBin()) && fetchable()) {
      resolve([]);
      return;
    }
    const p = spawn(emulatorBin(), ['-list-avds'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (b: Buffer) => (out += b.toString()));
    p.on('error', () =>
      reject(
        new DeviceError(
          'UNSUPPORTED',
          // which file was missing says nothing a person can act on
          'the Android emulator is not installed',
          "Android Studio's SDK Manager installs it, under SDK Tools",
        ),
      ),
    );
    p.on('close', () => resolve(out.split(/\r?\n/).filter((l) => /^[\w.-]+$/.test(l))));
  });

/** The AVDs last listed, and what listed them: the emulator, and their folder as it was. */
let listed: { of: string; names: string[] } | undefined;

/**
 * The AVDs the emulator lists, which are those it can start: none yet where it is not here but can be fetched. Listed
 * again only once their folder changed, as one made or removed changes it: the hub asks every 2 s, and a start of the
 * emulator's binary each time is work for nothing.
 */
export async function avdNames() {
  const made = statSync(avdDir(), { throwIfNoEntry: false })?.mtimeMs;
  // a folder that cannot be looked at says nothing of what it holds
  if (made === undefined) return listAvds();
  const of = `${emulatorBin()} ${avdDir()} ${made}`;
  if (listed?.of !== of) listed = { of, names: await listAvds() };
  return listed.names;
}

/** The AVD an emulator's process was read to run, by its pid: it runs that one until it ends. */
const avdOf = new Map<number, string>();

/** The AVD each running emulator runs, by its serial: asked of an emulator once a process, as the hub lists every 2 s. */
export async function runningAvds(adb: Adb) {
  const avds = new Map<string, string>();
  for (const { serial } of await adb.devices()) {
    if (!serial.startsWith('emulator-')) continue;
    const pid = emulatorRuns(serial).find((r) => r.alive)?.pid;
    const known = pid === undefined ? undefined : avdOf.get(pid);
    const said =
      known ?? (await adb.run(['-s', serial, 'emu', 'avd', 'name'], 10_000).catch(() => ''));
    const avd = said.split(/\r?\n/)[0]?.trim();
    if (!avd) continue;
    avds.set(serial, avd);
    if (pid !== undefined) avdOf.set(pid, avd);
  }
  return avds;
}
