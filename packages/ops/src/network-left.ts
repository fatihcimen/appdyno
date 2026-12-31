import {
  dropLeft,
  inCall,
  leftFolder,
  readCaptured,
  type Device,
  type NetworkAnswer,
} from '@appdyno/core';
import { networkAnswers } from './network-answer.js';
import type { Capture } from './network-capture.js';
import { WINDOW } from './context-options.js';
import { tieByTime } from './network-ties.js';
import type { Policy } from './policy.js';

/**
 * What a capture that another process ended left to this one's window (`readsFolder`): answered as the window's own stop
 * is, its requests listed whole and saved to `save` with their headers and bodies, as clean; and what came `after` the
 * request a person cleared the list at, where they did. None where nothing was left, or it could not be read: the window
 * then has the list it read last.
 */
export async function leftCapture(
  device: Device,
  policy: Policy,
  was: Capture,
  save: string,
  after?: number,
) {
  const handle = leftFolder(was.handle);
  if (!handle) return undefined;
  const c = { ...was, handle };
  const { answer } = networkAnswers({ policy });
  const told = async (saw: NetworkAnswer, asked: { save?: string; after?: number }) =>
    (await answer({ device }, c, saw, { ...asked, overwrite: true }, c.via, undefined, true)).data;
  try {
    const { entries, unseen } = await readCaptured(handle);
    const saw = { entries, ...(unseen && { unseen }) };
    tieByTime(device.serial, c.since, entries);
    return await inCall({ client: WINDOW }, async () => ({
      data: await told(saw, { save }),
      ...(after !== undefined && { since: await told(saw, { after }) }),
    }));
  } catch {
    return undefined;
  } finally {
    dropLeft(was.handle);
  }
}
