import type { DeviceFeatures, LeanAsk } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Adb } from './adb.js';
import { avdDir, runningAvds } from './avds.js';
import { avdFeatures, setAvdLean } from './emulator-lean.js';
import { commandLines, qemuOn } from './emulator-processes.js';

/** An AVD by its name or by the serial it runs as; with no serial where it does not run. */
async function avdNamed(adb: Adb, id: string): Promise<{ avd: string; serial?: string }> {
  const [serial, avd] = [...(await runningAvds(adb))].find((r) => r.includes(id)) ?? [];
  return serial && avd ? { serial, avd } : { avd: id };
}

/** The features of an AVD as it starts next, and of one that runs, which it runs the other way until then. */
export async function emulatorFeatures(adb: Adb, id: string): Promise<DeviceFeatures> {
  const { serial, avd } = await avdNamed(adb, id);
  const line = serial && qemuOn(await commandLines(), serial);
  return {
    id: serial ?? avd,
    name: avd,
    running: serial !== undefined,
    ...avdFeatures(avdDir(), avd, line),
  };
}

/** Turns them on or off as asked, in the AVD's mark alone; one that can have none off is refused, saying why. */
export async function setEmulatorFeatures(adb: Adb, id: string, ask: LeanAsk) {
  const { avd } = await avdNamed(adb, id);
  const { why, hint } = setAvdLean(avdDir(), avd, ask);
  if (why !== undefined) throw new DeviceError('UNSUPPORTED', `${avd}: ${why}`, hint);
  return emulatorFeatures(adb, id);
}
