import { callBy, deviceState, doneInTime, type NetworkAnswer } from '@appdyno/core';
import { z } from 'zod';
import { byOwnProxy, captures, readCapture, wayOf, type Capture } from './network-capture.js';
import { connectedPhone } from './network-connect.js';
import { closeOwnProxy } from './network-own.js';
import type { Session } from './session.js';
import { restoreCondition } from './conditions-change.js';
import { ToolError } from './tool.js';

/**
 * Ends a capture read only once it has ended, as an iPhone's trace, which takes its tool about a minute, no later than
 * the call is to be answered by: one still saving then is refused as such and stays, and the same stop made again, or a
 * read, takes what it saved. A command line and the library wait for it whole.
 */
export async function endedInTime(s: Session, c: Capture) {
  const end = c.handle && !byOwnProxy(c) ? s.device.network?.end?.(c.handle) : undefined;
  if (end && !(await doneInTime(end)))
    throw new ToolError(
      `the ${c.via} on ${s.device.serial} is still being saved: its tool takes about a minute from the stop`,
      'TIMEOUT',
      'capture_network stop again lists its requests once it is saved, and nothing of it is lost meanwhile',
    );
}

/** All a capture saw, for save at its stop: a way read only once it has ended, as an iPhone's trace, is ended first. */
export async function readToEnd(s: Session, c: Capture) {
  if (c.handle && !byOwnProxy(c)) await s.device.network?.end?.(c.handle);
  return readCapture(s, c);
}

/**
 * How a device's last capture ended: which one, by when it began, and who ended it, as a capture's `by` names one. For
 * a window that showed it, which says who; a label, and never a check.
 */
export const endings = deviceState(
  'network-ended',
  z.object({ since: z.number(), by: z.string().optional() }),
);

/** Said before the capture is gone, so that a window which finds it gone finds this; no stop fails for want of it. */
function sayEnding(s: Session, c: Capture) {
  // a session's end is no call of anyone's: it ends what that session's client began. A command line has no session
  const by = callBy() ?? (s.owner ? c.by : 'cli');
  try {
    endings.write(s.device.serial, { since: c.since, ...(by && { by }) });
  } catch {
    // the window says that it ended, and not who ended it
  }
}

/**
 * Ends a device's capture, its proxy put back; what the way saw to the end. A log that could not be read is in the
 * answer's `unread`, once all is taken back: a stop that throws for it would leave the rest where it is.
 */
export async function endCapture(s: Session): Promise<NetworkAnswer | undefined> {
  const serial = s.device.serial;
  const c = captures.read(serial);
  if (!c) return undefined;
  let answer: NetworkAnswer = { entries: [] };
  const phone = connectedPhone(s, c);
  // the phone's own setting first, while the proxy still takes what it sends: a walk in its Settings takes some
  // seconds, and one pointed at a proxy that has ended has no network
  const back = phone.proxyBack();
  await back.catch(() => undefined);
  try {
    const way = wayOf(s, c);
    if (c.handle && way) answer = await way.stop(c.handle);
  } finally {
    // a probe's proxy, where it runs here, whatever its device did: it would end by itself once it saw its folder gone
    if (c.via === 'probe' && c.handle?.port !== undefined) closeOwnProxy(c.handle);
    if (c.via === 'proxy') await restoreCondition(s, 'proxy');
    await phone.caBack();
    await back;
    sayEnding(s, c);
    captures.remove(serial);
  }
  const note = [answer.note, phone.over()].filter(Boolean).join('; ');
  return note ? { ...answer, note } : answer;
}
