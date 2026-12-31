import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stateDir } from '@appdyno/core';

/** What became of a device, and when: listed, live, waiting for something, stopped, gone. With no serial, of the Mac. */
type DeviceLine = { at: number; serial?: string; said: string };

/** Past this the log is put aside for a new one, and the one put aside before goes: weeks of a steady device. */
const MAX_BYTES = 300 * 1024;

const files = () => {
  const now = join(stateDir(), 'devices.log');
  return { now, before: `${now}.1` };
};

const last = new Map<string | undefined, string>();

/** Keeps what became of a device, once for as long as it stays so: no picture waits for it, and none fails by it. */
export function noteDevice(serial: string | undefined, said: string) {
  if (last.get(serial) === said) return;
  last.set(serial, said);
  const { now, before } = files();
  const line: DeviceLine = { at: Date.now(), ...(serial && { serial }), said };
  try {
    mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
    appendFileSync(now, `${JSON.stringify(line)}\n`, { mode: 0o600 });
    if (statSync(now).size > MAX_BYTES) renameSync(now, before);
  } catch {
    // a full disk costs the log, and not the device
  }
}

const read = (file: string) => {
  try {
    return readFileSync(file, 'utf8').split('\n');
  } catch {
    return [];
  }
};

/** The newest of what became of the devices, the newest last. */
export function deviceLog(count: number): DeviceLine[] {
  const { now, before } = files();
  return [...read(before), ...read(now)]
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as DeviceLine];
      } catch {
        return [];
      }
    })
    .slice(-count);
}
