import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { processAlive } from '@appdyno/core';

/**
 * Where a running emulator describes itself on a Mac: `pid_<its pid>.ini`, written as it starts and taken away as it
 * shuts down. One whose process no longer runs ended otherwise.
 */
const runningDir = () => join(homedir(), 'Library/Caches/TemporaryItems/avd/running');

export type EmulatorRun = {
  pid: number;
  alive: boolean;
  value: (key: string) => string | undefined;
};

/** The run files of the emulator with this serial, each with whether its process still runs. */
export function emulatorRuns(serial: string, dir = runningDir()): EmulatorRun[] {
  const console = serial.replace(/^emulator-/, '');
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const runs: EmulatorRun[] = [];
  for (const name of names) {
    const pid = Number(/^pid_(\d+)\.ini$/.exec(name)?.[1]);
    if (!pid) continue;
    let lines: string[];
    try {
      lines = readFileSync(join(dir, name), 'utf8').split('\n');
    } catch {
      // taken away as it was listed: an emulator that shut down meanwhile
      continue;
    }
    const value = (key: string) =>
      lines
        .find((l) => l.startsWith(`${key}=`))
        ?.slice(key.length + 1)
        .trim();
    if (value('port.serial') === console) runs.push({ pid, alive: processAlive(pid), value });
  }
  return runs;
}

/** The process of the emulator with this serial that ended and left its run file, where none of that serial runs. */
export function endedEmulator(serial: string, dir?: string): number | undefined {
  const runs = emulatorRuns(serial, dir);
  return runs.some((r) => r.alive) ? undefined : runs[0]?.pid;
}
