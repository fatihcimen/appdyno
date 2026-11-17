import {
  holder,
  joinLine,
  pause,
  poolDevices,
  thisOwner,
  waitersFor,
  writeState,
  type PoolDevice,
} from '@appdyno/core';
import { PLATFORMS } from '@appdyno/protocol';
import { claim } from './claims.js';
import type { ServerContext } from './context.js';
import { ToolError } from './tool.js';

/** `pool`, a device of any platform, or `pool:ios`, `pool:android`: a free device of the pool, waited for. */
const POOL_NAME = new RegExp(`^pool(?::(${PLATFORMS.join('|')}))?$`);

export const isPoolName = (said: string | undefined): said is string =>
  said !== undefined && POOL_NAME.test(said);

/** `share` with a pool name: sharing is of a device another holds, and a lease is of one nobody holds. */
export const sharedPool = () =>
  new ToolError(
    'share is for a device named by its serial: a pool name leases a free one',
    'INVALID_ARGUMENT',
    'leave out share',
  );

/** How often a waiter looks again: a folder read, and once it is first, whether a device came free. */
const LOOK_MS = 500;

/** How a waiter takes a device, and says that it waits. */
export type Waiter = {
  tool: string;
  /** How this caller shares a held device, for a refusal to name. */
  how?: string | undefined;
  waitMs: number;
  say: (line: string) => void;
};

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && ['th', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
};

/** Who holds each of these, as a waiter's line names them. */
const heldIn = (devices: Pick<PoolDevice, 'serial' | 'name'>[]) =>
  devices
    .flatMap((d) => {
      const h = holder(d.serial);
      return h ? [`${d.name} by pid ${h.pid} (${h.tool}) since ${h.since}`] : [];
    })
    .join(', ') || 'none';

/**
 * `take` tried in line for `asked`: a waiter takes a device only once it is first among the live ones, so one that came
 * later never takes what came free between two looks of one before it. What it says changes with its place; past
 * `waitMs` it is refused, saying the same.
 */
async function inLine(
  asked: string,
  w: Waiter,
  take: () => Promise<string | undefined>,
  holders: () => string,
) {
  const began = Date.now();
  const place = joinLine(asked, w.tool);
  try {
    for (let said = ''; ;) {
      const line = waitersFor(asked);
      const ahead = line.findIndex((x) => x.file === place.file);
      // a place another waiter read as dead, as `ps` failing under load would say: taken back, where it was
      if (ahead < 0) writeState(place.file, thisOwner(w.tool));
      const serial = ahead === 0 ? await take() : undefined;
      if (serial) return { serial, queuedMs: Date.now() - began };
      const [at, of] = ahead < 0 ? [line.length + 1, line.length + 1] : [ahead + 1, line.length];
      const now = `queued: ${ordinal(at)} of ${of} for ${asked}; held: ${holders()}`;
      if (Date.now() - began >= w.waitMs)
        throw new ToolError(now, 'DEVICE_CLAIMED', 'ask again, or name a device');
      if (now !== said) w.say((said = now));
      await pause(LOOK_MS);
    }
  } finally {
    place.leave();
  }
}

/** A refusal of one held device is a reason to try the next or wait; any other is the caller's. */
const unlessHeld = (e: unknown) => {
  if ((e as ToolError).code !== 'DEVICE_CLAIMED') throw e;
  return undefined;
};

/**
 * A device by its serial, claimed: one another process holds is refused at once, as ever, or with `waitMs` waited for
 * in line. How long it waited, where it did.
 */
export async function claimNamed(serial: string, w: Waiter): Promise<number | undefined> {
  if (!w.waitMs) {
    await claim(serial, w.tool, w.how);
    return undefined;
  }
  const take = () => claim(serial, w.tool, w.how).then(() => serial, unlessHeld);
  return (await inLine(serial, w, take, () => heldIn([{ serial, name: serial }]))).queuedMs;
}

/**
 * A free device of the pool for a pool name, claimed: the first booted one no process holds, this one included, so
 * that two leases here are two devices; when every one is held, waited for in line. Only the asked name is matched
 * against the allow list: one that names the pool lets in every device of it.
 */
export async function leasePool(ctx: ServerContext, asked: string, w: Waiter) {
  ctx.checkDevice(asked);
  const platform = POOL_NAME.exec(asked)?.[1];
  const devices = poolDevices().filter((d) => !platform || d.platform === platform);
  const which = `${platform ? `${platform} ` : ''}device`;
  if (devices.length === 0)
    throw new ToolError(
      `the pool has no ${which}`,
      'NOT_FOUND',
      'appdyno pool up makes them, or name a device',
    );
  const booted = async (of: PoolDevice[]) => {
    const up = new Set((await ctx.devices()).flatMap((d) => (d.ready ? [d.serial] : [])));
    return of.filter((d) => up.has(d.serial));
  };
  // shortcut: a stopped pool device is not booted here, nor one made within --pool-max: the pool's own commands
  // add both, at this point, before a lease waits for a device that nothing would free
  if ((await booted(devices)).length === 0)
    throw new ToolError(
      `no ${which} of the pool is booted`,
      'NOT_FOUND',
      'appdyno pool up boots them',
    );
  const take = async () => {
    const free = devices.filter((d) => !holder(d.serial));
    for (const d of free.length ? await booted(free) : []) {
      // read again with nothing awaited before the claim: a holder in this process makes it no free one
      if (holder(d.serial)) continue;
      if (await claim(d.serial, w.tool, w.how).then(() => true, unlessHeld)) return d.serial;
    }
    return undefined;
  };
  return inLine(asked, w, take, () => heldIn(devices));
}

/** The waiters for a pool device of `platform`: those for its platform's name and for any device of the pool. */
export const waitingFor = (platform: PoolDevice['platform']) =>
  waitersFor(`pool:${platform}`).length + waitersFor('pool').length;
