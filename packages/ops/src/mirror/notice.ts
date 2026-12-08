import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { deviceStateFile, readState, stateDir, writeState, type Device } from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { liveMirror } from '../mirror-state.js';
import { HANDOFF } from './handoff.js';

/** The same prompt seen again within this long of its last sight says nothing: once a prompt, not once a read. */
export const ONCE_MS = 60_000;

/** How long a notification waits for the device's name, a call of its own: the person is told within 2 s of the answer. */
const NAME_MS = 1_000;

const Notice = z.object({
  id: z.string(),
  what: z.string(),
  seen: z.number(),
  silent: z.boolean().optional(),
});
const noticeFile = (serial: string) => deviceStateFile(HANDOFF, `${serial}.notice`);

/** The app's switch, for every server on this Mac, where no tool call writes. */
const switchFile = () => join(stateDir(), HANDOFF, 'notices.json');
const Switch = z.object({ off: z.boolean() });

/** The last notice on a device, which its window shows a while. */
export const deviceNotice = (serial: string) => readState(noticeFile(serial), Notice);

/** The app's switch: notices on, as they are until a person turns them off, or off. */
export const setNotices = (on: boolean) => writeState(switchFile(), { off: !on });
export const noticesOn = () => readState(switchFile(), Switch)?.off !== true;

/**
 * Tells the person, unasked, that `device` waits for them for `what` (Face ID, a passcode), by the hand-off's road: a
 * window on it shows a banner with a sound, and with none a notification says which device. Once a prompt; off on a
 * server run --quiet and by the app's switch. Nothing waits on it, and a state folder it cannot write in costs the answer
 * nothing.
 */
export function noticePerson(ctx: ServerContext, device: Device, what: string) {
  if (ctx.person.quiet || !noticesOn()) return;
  const was = deviceNotice(device.serial);
  const now = Date.now();
  const again = was?.what === what && now - was.seen < ONCE_MS;
  try {
    writeState(noticeFile(device.serial), {
      id: again ? was.id : randomBytes(4).toString('hex'),
      what,
      seen: now,
      ...(ctx.person.silent && { silent: true }),
    });
  } catch {
    return;
  }
  const alert = ctx.person.alertPerson;
  if (again || !alert || liveMirror(device.serial)) return;
  // as a person names it, iPhone 17 Pro and not its id, where the device says so in time; else by what its agent said
  void Promise.race([
    device.hardware().catch(() => undefined),
    // the global timer, which keeps no process alive and which a test's fake clock runs
    new Promise<undefined>((r) => setTimeout(() => r(undefined), NAME_MS).unref()),
  ]).then((hw) =>
    alert(`${hw?.name ?? hw?.model ?? device.hello?.model ?? device.serial} waits for ${what}`),
  );
}
