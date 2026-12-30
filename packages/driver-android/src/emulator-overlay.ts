import { pause } from '@appdyno/core';
import type { Adb } from './adb.js';

/** Measured at 3.6 to 5.6 s after the system said it was up, on Android 14 to 17. */
const LOOK_MS = 12_000;
/** The overlays the system has, each with whether it is on, and its count of changes to what apps draw with. */
const LOOKS = 'cmd overlay list; dumpsys window | grep mGlobalConfiguration';

/**
 * Waits for the look of its display that the emulator gives a guest just made, by an overlay named as the hardware
 * profile it has (`profile`): its cutout and its corners. The emulator turns it on seconds after the system says it is
 * up, and the system then starts the app in front again. Its disk keeps it, so that a later start has it from the first,
 * as has a guest whose system lists none for that profile: one question tells. A guest whose look does not come is up
 * all the same.
 */
export async function overlaid(adb: Pick<Adb, 'exec'>, serial: string, profile?: string) {
  if (!profile) return;
  const off = `[ ] com.android.internal.emulation.${profile}`;
  const end = Date.now() + LOOK_MS;
  /** The count where the look was last seen off: it goes up as the system takes the look, up to 0.8 s after it is on. */
  let before: string | undefined;
  while (Date.now() < end) {
    const said = await adb.exec(serial, LOOKS).catch(() => '');
    const count = / as\.(\d+)/.exec(said)?.[1] ?? '';
    if (said.split('\n').some((l) => l.trim() === off)) before = count;
    else if (count !== before) return;
    await pause(250);
  }
}
