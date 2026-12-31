import { DeviceError } from '@appdyno/protocol';
import { reportProgress, sleep } from './call.js';
import { ago } from './clock.js';
import { nextStep } from './next-step.js';
import { isAlive, isThisProcess, Owner, thisOwner } from './owner.js';
import { z } from 'zod';
import { deviceState } from './state.js';

/**
 * A process's hold on a device. `lastCall`: when it last made a call on it, kept at most once a minute, so that a person
 * tells a holder in use from one whose client was left open for days. A holder before 1.3.3 kept none. `as` and
 * `selected`: the name its client holds the device by, and that it is the one that client's calls act on by default,
 * for the hub to mark it with; a holder before 1.4.0 kept neither. `client`: that client, as a person knows it; a holder
 * before 1.8.0 kept none.
 */
const Claim = Owner.extend({
  lastCall: z.string().optional(),
  as: z.string().optional(),
  selected: z.boolean().optional(),
  client: z.string().optional(),
});
type Claim = z.infer<typeof Claim>;

const claims = deviceState('claims', Claim);

/** How often a holder's calls are written down: a refusal says how long ago in minutes at the finest. */
const CALLS_KEPT_MS = 60_000;

/** When this process last wrote a call down, by device: a claim taken anew has none. */
const called = new Map<string, number>();

/** What puts back what a server that has gone left on a device: a hold a new session waits out. */
export const PUT_BACK_TOOL = 'appdyno put-back';

/** How long a session waits for that put-back: twice the 20 s a server's own end may take to put things back. */
const PUT_BACK_MS = 40_000;

/** How a server's or a command line's caller shares a device another process holds. */
const sharing = (serial: string) =>
  nextStep('use_device', { device: serial, share: true }, 'add --share');

/** The same for a program that calls the library. */
export const SHARE_BY_LIBRARY = 'share: true in the options';

/** How many holders in this process hold each device: the claim goes with the last of them. */
const holders = new Map<string, number>();

/** The live process that holds the device, if any: a dead owner's claim is no claim. */
export function holder(serial: string): Claim | undefined {
  const h = claims.read(serial);
  return h && isAlive(h) ? h : undefined;
}

/** A holder's last call where it keeps one, as a line that names the holder ends. */
export const lastCallText = (h: { lastCall?: string | undefined }, now = Date.now()) =>
  h.lastCall ? `, its last call ${ago(h.lastCall, now)}` : '';

/** Who holds a device, as a refusal says it: since when, and its last call where it keeps one. */
export const heldText = (name: string, h: Claim, now = Date.now()) =>
  `${name} is held by pid ${h.pid} (${h.tool}) since ${h.since}${lastCallText(h, now)}`;

/** A text with `heldText` in it, as a person reads it: the holder named by its command, with no process id or time. */
export const heldSaid = (text: string) =>
  text.replace(/ is held by pid \d+ \(([^()]+)\)(?: since [^,\s]+)?/, ' is in use by $1');

/**
 * This process takes the device for one more holder, or is refused with who holds it. A put-back's hold is waited out,
 * up to `waitMs`: a client that starts a server as soon as its last one ended would find its first call refused. `share`
 * is how this caller shares a held device, for the refusal to name: a library's option is not a server's tool.
 */
export async function claim(
  serial: string,
  tool: string,
  share: string | undefined = sharing(serial),
  waitMs = PUT_BACK_MS,
) {
  const end = Date.now() + waitMs;
  const puttingBack = () => {
    const h = holder(serial);
    return h?.tool === PUT_BACK_TOOL && h.pid !== process.pid;
  };
  if (puttingBack())
    reportProgress(`waiting while what the last session left on ${serial} goes back`);
  while (puttingBack() && Date.now() < end) await sleep(100);
  claims.update(serial, (now) => {
    const h = holder(serial);
    if (h && h.pid !== process.pid)
      throw new DeviceError(
        'DEVICE_CLAIMED',
        heldText(serial, h),
        `use another device${share ? `, or share this one: ${share}` : ''}`,
      );
    // a second holder here leaves the first's name, time and last call, which a refusal says
    if (h) return now;
    called.delete(serial);
    return thisOwner(tool);
  });
  holders.set(serial, (holders.get(serial) ?? 0) + 1);
}

/**
 * This process made a call on a device it holds: written down, at most once a minute. A holder that never says so, as a
 * program that calls the library, keeps no last call, as a holder before 1.3.3 kept none.
 */
export function calledOn(serial: string, now = Date.now()) {
  if (now - (called.get(serial) ?? 0) < CALLS_KEPT_MS) return;
  called.set(serial, now);
  // a process that shares the device writes nothing on its holder's claim
  if (!isThisProcess(claims.read(serial))) return;
  claims.update(serial, (h) =>
    h && isThisProcess(h) ? { ...h, lastCall: new Date(now).toISOString() } : h,
  );
}

/**
 * What this process's hold on a device says of it: the name it is held by, whether it is the selected one, and for which
 * client, which stays as it was where this call knows none.
 */
export function markClaim(
  serial: string,
  mark: { as?: string | undefined; selected: boolean; client?: string | undefined },
) {
  claims.update(serial, (h) => {
    if (!h || !isThisProcess(h)) return h;
    const { as: _as, selected: _selected, ...kept } = h;
    return {
      ...kept,
      ...(mark.as && { as: mark.as }),
      ...(mark.selected && { selected: true }),
      ...(mark.client && { client: mark.client }),
    };
  });
}

/** One holder in this process lets the device go: the claim stays for the others, as one's `close` is not theirs. */
export function release(serial: string) {
  const left = (holders.get(serial) ?? 1) - 1;
  if (left > 0) return void holders.set(serial, left);
  holders.delete(serial);
  called.delete(serial);
  claims.update(serial, (now) => (isThisProcess(now) ? undefined : now));
}
