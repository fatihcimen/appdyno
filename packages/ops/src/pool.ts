import {
  callDeadline,
  holder,
  joinLine,
  lastCallText,
  pause,
  poolDevices,
  thisOwner,
  waitersFor,
  writeState,
  type PoolDevice,
} from '@appdyno/core';
import { PLATFORMS } from '@appdyno/protocol';
import { claim, release } from './claims.js';
import type { ServerContext } from './context.js';
import { another, asItself, growable, growth, upIn, type Up } from './pool-make.js';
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

/**
 * How long a place in line a call left past its client's time stands for the same call made again: one not made again
 * gives it up, as a place no call looks from holds up those behind it.
 */
export const STANDS_MS = 30_000;

/** Places in line calls left standing, by what they wait for: since when, and what gives each up. */
const standing = new Map<
  string,
  { place: ReturnType<typeof joinLine>; began: number; gone: NodeJS.Timeout }
>();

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

/** Who holds each of these, as a waiter's line names them; with `calls`, when each last called. */
const heldIn = (devices: Pick<PoolDevice, 'serial' | 'name'>[], calls: boolean) =>
  devices.flatMap((d) => {
    const h = holder(d.serial);
    return h
      ? [`${d.name} by pid ${h.pid} (${h.tool}) since ${h.since}${calls ? lastCallText(h) : ''}`]
      : [];
  });

/**
 * `take` tried in line for `asked`: a waiter takes a device only once it is first among the live ones, so one that came
 * later never takes what came free between two looks of one before it. What it says changes with its place; past
 * `waitMs` it is refused, saying the same. Past its client's time with some of `waitMs` left, the call is refused saying
 * so, and its place stands for the same call made again, which waits on from it.
 */
async function inLine(
  asked: string,
  w: Waiter,
  take: () => Promise<Up | undefined>,
  holders: (calls: boolean) => string[],
) {
  const was = standing.get(asked);
  standing.delete(asked);
  clearTimeout(was?.gone);
  const began = was?.began ?? Date.now();
  const place = was?.place ?? joinLine(asked, w.tool);
  const answerBy = callDeadline();
  let kept = false;
  try {
    for (let said = ''; ;) {
      const line = waitersFor(asked);
      const ahead = line.findIndex((x) => x.file === place.file);
      // a place another waiter read as dead, as `ps` failing under load would say: taken back, where it was
      if (ahead < 0) writeState(place.file, thisOwner(w.tool));
      const got = ahead === 0 ? await take() : undefined;
      // a boot is no wait in line
      if (got) return { ...got, queuedMs: Date.now() - began - (got.bootMs ?? 0) };
      const [at, of] = ahead < 0 ? [line.length + 1, line.length + 1] : [ahead + 1, line.length];
      // with none held, one behind another waits for the one ahead to take its device
      const none = at > 1 ? 'none yet, as the one ahead takes a device' : 'none';
      const lineOf = (calls: boolean) =>
        `queued: ${ordinal(at)} of ${of} for ${asked}; held: ${holders(calls).join(', ') || none}`;
      if (Date.now() - began >= w.waitMs)
        throw new ToolError(lineOf(true), 'DEVICE_CLAIMED', 'ask again, or name a device');
      if (Date.now() >= answerBy) {
        const stands = Math.min(began + w.waitMs - Date.now(), STANDS_MS);
        const gone = setTimeout(() => {
          // shortcut: one place a name, which a second call waiting on the same name meanwhile takes over
          if (standing.get(asked)?.place === place) standing.delete(asked);
          place.leave();
        }, stands);
        // a server with no call waiting ends as it would
        gone.unref();
        standing.set(asked, { place, began, gone });
        kept = true;
        throw new ToolError(
          `${lineOf(true)}; still waiting after ${Math.round((Date.now() - began) / 1000)} s, its place standing ${Math.round(stands / 1000)} s`,
          'DEVICE_CLAIMED',
          'make the same call again: it goes on waiting in this place',
        );
      }
      // said again where its place or a holder changed: a holder's last call ages each second
      const now = lineOf(false);
      if (now !== said) {
        said = now;
        w.say(lineOf(true));
      }
      await pause(LOOK_MS);
    }
  } finally {
    if (!kept) place.leave();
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
  const take = () => claim(serial, w.tool, w.how).then(() => ({ serial }), unlessHeld);
  return (await inLine(serial, w, take, (calls) => heldIn([{ serial, name: serial }], calls)))
    .queuedMs;
}

/**
 * A free device of the pool for a pool name, claimed: the first booted one no process holds, this one included, so
 * that two leases here are two devices; when every one is held, waited for in line. Only the asked name is matched
 * against the allow list: one that names the pool lets in every device of it.
 */
export async function leasePool(ctx: ServerContext, asked: string, w: Waiter) {
  ctx.checkDevice(asked);
  const platform = POOL_NAME.exec(asked)?.[1];
  // read at each look: another process may make or remove one meanwhile
  const ours = () => poolDevices().filter((d) => !platform || d.platform === platform);
  const devices = ours();
  const which = `${platform ? `${platform} ` : ''}device`;
  if (devices.length === 0)
    throw new ToolError(
      `the pool has no ${which}`,
      'NOT_FOUND',
      'appdyno pool up makes them, or name a device',
    );
  if ((await upIn(ctx, devices)).length === 0 && !growable(ctx, devices))
    throw new ToolError(
      `no ${which} of the pool is booted`,
      'NOT_FOUND',
      'appdyno pool up boots them',
    );
  const take = async () => {
    const now = ours();
    // with every one held and none to make, nothing is listed: a look in line is a read of files
    if (now.every((d) => holder(d.serial)) && !growth(ctx, now, []).like) return undefined;
    const up = await upIn(ctx, now);
    for (const d of up) {
      // read again with nothing awaited before the claim: a holder in this process makes it no free one
      if (holder(d.serial)) continue;
      if (!(await claim(d.serial, w.tool, w.how).then(() => true, unlessHeld))) continue;
      // as it runs: one booted before it was looked at, as by an older appdyno, is looked at once
      await asItself(ctx, d).catch((e: unknown) => {
        release(d.serial);
        throw e;
      });
      return { serial: d.serial };
    }
    // none booted is free: a stopped one booted, or within --pool-max one made, as another process may be doing
    return another(ctx, now, up, w).catch(unlessHeld);
  };
  return inLine(asked, w, take, (calls) => heldIn(ours(), calls));
}

/** The waiters for a pool device of `platform`: those for its platform's name and for any device of the pool. */
export const waitingFor = (platform: PoolDevice['platform']) =>
  waitersFor(`pool:${platform}`).length + waitersFor('pool').length;
