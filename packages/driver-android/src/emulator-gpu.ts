import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Check } from '@appdyno/core';
import { avdDir } from './avds.js';
import { commandLines, qemuOn } from './emulator-processes.js';

/** What the emulator settled on as it started, which it writes in the AVD's folder: `auto` comes to a renderer there. */
function settledOn(avd: string | undefined) {
  if (!avd) return undefined;
  try {
    const written = readFileSync(join(avdDir(), `${avd}.avd`, 'hardware-qemu.ini'), 'utf8');
    return /^hw\.gpu\.mode\s*=\s*(\S+)/m.exec(written)?.[1];
  } catch {
    return undefined;
  }
}

/** Whether an emulator draws on this host's GPU, as doctor says it; none where its processes cannot be read. */
export async function gpuCheck(serial: string): Promise<Check | undefined> {
  const listed = await commandLines().catch(() => undefined);
  if (listed === undefined) return undefined;
  const line = qemuOn(listed, serial);
  const said = (flag: string) => line && new RegExp(`\\s-${flag} (\\S+)`).exec(line)?.[1];
  const gpu = settledOn(said('avd')) ?? said('gpu');
  return {
    name: 'emulator gpu',
    ok: gpu === 'host',
    warn: gpu !== 'host',
    detail: gpu ?? 'unknown',
    ...(gpu !== 'host' && {
      fix: 'start the emulator with -gpu host: software rendering makes every read many times slower',
    }),
  };
}
