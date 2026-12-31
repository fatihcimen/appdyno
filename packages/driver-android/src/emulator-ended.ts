import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { onMac } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { processes } from './emulator-processes.js';

/**
 * Why an emulator's process ended before its system was up. All emulators of a Mac share one netsimd, and a new one
 * finds it by a file in the temporary folder, where macOS clears what is some days old: with that file gone while
 * netsimd runs, each new emulator waits for it half a minute, and its own watchdog ends it with nothing said.
 */
export async function whyEnded(
  id: string,
  code: number | null,
  listed: () => Promise<string> = processes,
  folder = tmpdir(),
) {
  const ended = `the emulator ${id} ended before it was up`;
  const lost =
    onMac() &&
    !existsSync(join(folder, 'netsim.ini')) &&
    (await listed().catch(() => '')).split('\n').some((l) => basename(l.trim()) === 'netsimd');
  return lost
    ? new DeviceError(
        'INTERNAL',
        `${ended}: the network helper that running emulators share can no longer be found, as after days of one being open`,
        'shut down the emulators that are running, then start it again',
      )
    : new DeviceError(
        'INTERNAL',
        `${ended}${code === null ? '' : ` (code ${code})`}`,
        `start it in a terminal to read why: emulator -avd ${id}`,
      );
}
