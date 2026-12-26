import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { captures } from '@appdyno/ops';

/** How long a stop has to take back what the capture set on its device, once its folder is gone. */
const STOP_MS = 5_000;

/**
 * Whether the capture a refused read was of has ended, or ends now, by an agent's stop or a person's: its folder goes
 * first and its record last. The pane says that it ended; what the window asked by itself meanwhile is no news.
 */
export async function endedMeanwhile(serial: string) {
  const was = captures.read(serial);
  const log = was?.handle?.log;
  if (was && (typeof log !== 'string' || existsSync(dirname(log)))) return false;
  const stands = () => was && captures.read(serial)?.since === was.since;
  for (const by = Date.now() + STOP_MS; stands() && Date.now() < by;) await sleep(100);
  return !stands();
}
