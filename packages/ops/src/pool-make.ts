import { join } from 'node:path';
import { availableParallelism, loadavg } from 'node:os';
import {
  hostCan,
  needsMac,
  changePool,
  exclusively,
  holder,
  listAll,
  must,
  noteInAnswer,
  poolDevices,
  reportProgress,
  stateDir,
  waitersFor,
  type PoolDevice,
  type VirtualDevices,
} from '@appdyno/core';
import { PLATFORMS, type DeviceError, type Platform } from '@appdyno/protocol';
import { claim, release } from './claims.js';
import type { ServerContext } from './context.js';
import { namedVirtual, virtuals } from './device-names.js';
import { checkCreate, checkLocked } from './policy.js';
import { checkRoom, freeMb, mostUp } from './pool-room.js';
import { ToolError } from './tool.js';

/** What the pool's devices are named, with a number: simulators show in Xcode's list by it. */
export const POOL_PREFIX = 'appdyno-pool-';

/**
 * A device of the pool up for a lease, and how long it took from asking until it could be driven, where it was not up;
 * `note`: what it said once of itself, as a copy made its own.
 */
export type Up = { serial: string; bootMs?: number; note?: string };

const virtualOf = (ctx: ServerContext, platform: Platform): VirtualDevices | undefined =>
  ctx.providers.find((p) => p.virtual?.platform === platform)?.virtual;

/** A copy that is kept when it stops, and so may be booted again, is one its driver deletes: a simulator's clone. */
const kept = (ctx: ServerContext, d: PoolDevice) => !!virtualOf(ctx, d.platform)?.remove;

/**
 * Those of `of` that are up, by the drivers' lists. An instance that keeps nothing is up only where its serial still
 * runs its AVD, where the driver says what runs: once it ends, another emulator may start on its port.
 */
export async function upIn(ctx: ServerContext, of: PoolDevice[]) {
  const { listed: all, unread } = await listAll(ctx.providers);
  // read as down while its driver cannot say, an instance that keeps nothing would be forgotten as it runs
  const why = of.map((d) => unread(d.serial)).find((e) => e);
  if (why) throw why;
  const up = new Set(all.flatMap((d) => (d.ready ? [d.serial] : [])));
  const listed = of.filter((d) => up.has(d.serial));
  if (listed.every((d) => kept(ctx, d) || !virtualOf(ctx, d.platform))) return listed;
  const runs = new Map(
    (await virtuals(ctx)).flatMap(({ d }) => (d.serial ? [[d.serial, d.name] as const] : [])),
  );
  return listed.filter(
    (d) => kept(ctx, d) || !virtualOf(ctx, d.platform) || runs.get(d.serial) === d.from,
  );
}

/**
 * The pool as it stands: an instance that kept nothing and is no longer up is gone, and forgotten by whoever reads it.
 * shortcut: a driver that lists nothing for a moment makes a running instance forgotten, left for a person to stop;
 * a second look before forgetting would close it, once a pool is seen to lose one.
 */
async function poolNow(ctx: ServerContext) {
  const all = poolDevices();
  const up = await upIn(ctx, all);
  const gone = all.filter((d) => !kept(ctx, d) && !up.includes(d));
  if (gone.length > 0)
    changePool((ds) => ds.filter((d) => !gone.some((g) => g.serial === d.serial)));
  return { devices: all.filter((d) => !gone.includes(d)), up };
}

async function booted(ctx: ServerContext, d: PoolDevice): Promise<Up> {
  const v = virtualOf(ctx, d.platform);
  if (!v) throw new ToolError(`no driver here boots ${d.name}`, 'UNSUPPORTED');
  reportProgress(`starting ${d.name}`);
  const began = Date.now();
  const serial = await v.boot(d.serial);
  const note = await asItself(ctx, { ...d, serial }, true);
  return { serial, bootMs: Date.now() - began, ...(note && { note }) };
}

/** Copies seen to run their own apps by this process, by serial and when made: they stay so. */
const own = new Set<string>();

/**
 * A copy of the pool, up, running its own apps where its driver tells: at each boot, and once a process for one leased
 * as it runs. One that ran its base's app and kept its data in the base's folder, as a simulator's clone made with its
 * base's records did, is made its own by its driver, which is said, once; one that cannot be is shut down and deleted,
 * never handed out as it stands, or where it cannot be deleted left the pool's to remove.
 */
export async function asItself(ctx: ServerContext, d: PoolDevice, boot = false) {
  const v = virtualOf(ctx, d.platform);
  const key = `${d.serial} ${d.made}`;
  if (!v?.settled || (!boot && own.has(key))) return undefined;
  reportProgress(`${d.name} is up once its apps are its own`);
  let repaired: boolean;
  try {
    repaired = await v.settled(d.serial);
  } catch (e) {
    await v.shutdown(d.serial).catch(() => undefined);
    const gone = await v.remove?.(d.serial).then(
      () => {
        changePool((ds) => ds.filter((x) => x.serial !== d.serial));
        return true;
      },
      () => false,
    );
    // said as the pool comes up short: what it listed elsewhere, and where, is the driver's refusal
    const why = `${d.name} is ${gone ? 'deleted' : "shut down, the pool's to remove"}: ${(e as Error).message}`;
    reportProgress(why);
    const { code = 'INTERNAL', hint } = e as Partial<DeviceError>;
    throw new ToolError(why, code, hint);
  }
  own.add(key);
  if (!repaired) return undefined;
  const note = `${d.name} ran its base's app and data; it was made its own`;
  reportProgress(note);
  noteInAnswer(note);
  return note;
}

/**
 * One more device of the pool, like `from`, booted, and up once it is itself where its driver waits for that; claimed
 * for `w`, a lease. It is in `pool.json` before it boots, so that what was made is the pool's to remove even where its
 * boot failed. One process makes one at a time: the next number is then its own, and none is made where the pool has
 * `most` of the platform already, as another process may have made one meanwhile.
 */
async function made(
  ctx: ServerContext,
  platform: Platform,
  from: string,
  most = Infinity,
  w?: { tool: string; how?: string | undefined },
): Promise<Up | undefined> {
  checkLocked(ctx.policy, 'making a device of the pool');
  checkCreate(ctx.policy);
  const v = virtualOf(ctx, platform);
  if (!v?.copy) throw noMaker(platform);
  const copy = v.copy.bind(v);
  const busy = (h: { pid: number; tool: string }) =>
    new ToolError(
      `pid ${String(h.pid)} (${h.tool}) is making a device of the pool`,
      'DEVICE_CLAIMED',
    );
  const tool = ctx.options.tool ?? 'appdyno';
  return exclusively(join(stateDir(), 'pool', 'making.lock'), tool, busy, async () => {
    const all = poolDevices();
    if (all.filter((d) => d.platform === platform).length >= most) return undefined;
    const names = new Set(all.map((d) => d.name));
    let k = 1;
    while (names.has(`${POOL_PREFIX}${String(k)}`)) k++;
    const name = `${POOL_PREFIX}${String(k)}`;
    reportProgress(`making ${name} from ${from}`);
    const began = Date.now();
    const id = await copy(from, name);
    // held before the pool lists it, by the lease that asked, or by pool up until it runs its own apps: no other lease
    // boots or takes it meanwhile
    const hold = w ?? (v.settled ? { tool, how: undefined } : undefined);
    if (hold) await claim(id, hold.tool, hold.how);
    const device = { serial: id, platform, name, from, made: new Date().toISOString() };
    changePool((ds) => [...ds, device]);
    try {
      const up = await booted(ctx, device);
      // the lease keeps its hold
      if (!w && hold) release(id);
      return { ...up, bootMs: Date.now() - began };
    } catch (e) {
      if (hold) release(id);
      throw e;
    }
  });
}

/** What a device of `platform` is made from: a simulator or an AVD this Mac has, shut down, by its id or name. */
/** No driver here makes devices of `platform`: on a host with no iOS, that is iOS alone. */
const noMaker = (platform: Platform) =>
  new ToolError(
    hostCan('iOS') ? `no driver here makes a ${platform} device` : needsMac('iOS'),
    'UNSUPPORTED',
  );

async function baseOf(ctx: ServerContext, platform: Platform, from: string) {
  const x = await namedVirtual(ctx, from, platform);
  const same = x.on.platform === platform;
  if (!same) throw new ToolError(`${x.d.name} is no ${platform} device`, 'INVALID_ARGUMENT');
  if (x.d.state !== 'stopped')
    throw new ToolError(
      `${x.d.name} runs: a device is copied shut down`,
      'INVALID_ARGUMENT',
      `manage_simulator shutdown ${x.d.id} stops it`,
    );
  return x.d.id;
}

/** What a lease may boot or make where no booted device is free: the pool's stopped copies, and one to make more like. */
export function growth(ctx: ServerContext, devices: PoolDevice[], up: PoolDevice[]) {
  const most = ctx.policy.poolMax ?? 0;
  return {
    stopped: devices.filter((d) => !up.includes(d) && kept(ctx, d)),
    like: devices.find((d) => devices.filter((x) => x.platform === d.platform).length < most),
  };
}

/** Whether a lease could boot or make a device of `devices`, with none of them up. */
export const growable = (ctx: ServerContext, devices: PoolDevice[]) => {
  const { stopped, like } = growth(ctx, devices, []);
  return stopped.length > 0 || !!like;
};

/**
 * A device for a lease where no booted one is free: one of the pool's stopped ones, else, within `--pool-max`, one more
 * made like the others. Claimed before it boots, so two leases never boot one. Past this Mac's room none is booted:
 * refused where none of the pool is up to come free, else waited for.
 */
export async function another(
  ctx: ServerContext,
  devices: PoolDevice[],
  up: PoolDevice[],
  w: { tool: string; how?: string | undefined },
): Promise<Up | undefined> {
  const { stopped, like } = growth(ctx, devices, up);
  const room = (platform: Platform) => {
    try {
      checkRoom({ [platform]: 1 }, up.length, 'appdyno pool up --force');
      return true;
    } catch (e) {
      if (up.length > 0) return false;
      throw e;
    }
  };
  for (const d of stopped) {
    if (holder(d.serial)) continue;
    if (!room(d.platform)) return undefined;
    await claim(d.serial, w.tool, w.how);
    try {
      return await booted(ctx, d);
    } catch (e) {
      release(d.serial);
      throw e;
    }
  }
  if (!like || !room(like.platform)) return undefined;
  return made(ctx, like.platform, like.from, ctx.policy.poolMax, w);
}

/**
 * A device of the pool named by its serial, as a lane's file run again names one, booted where it was shut down, within
 * this Mac's room, as a lease boots one; its boot time where it booted it. Nothing for a serial the pool does not keep.
 */
export async function wakePooled(ctx: ServerContext, serial: string) {
  // a read of a file: a serial of no pool lists no device
  if (!poolDevices().some((d) => d.serial === serial)) return undefined;
  const { devices, up } = await poolNow(ctx);
  const d = devices.find((x) => x.serial === serial);
  if (!d) return undefined;
  if (up.includes(d)) {
    await asItself(ctx, d);
    return undefined;
  }
  checkRoom({ [d.platform]: 1 }, up.length, 'appdyno pool up --force');
  return (await booted(ctx, d)).bootMs;
}

/** Each platform's count and what to copy, as `pool up` is asked. */
export type Wanted = Partial<Record<Platform, { n: number; from?: string | undefined }>>;

/**
 * The pool brought to `want` devices up of each platform: its stopped ones booted first, then ones made like `from`,
 * or like the pool's others. Refused past this Mac's room, unless `force`.
 */
export async function poolUp(ctx: ServerContext, want: Wanted, force: boolean) {
  const { devices, up } = await poolNow(ctx);
  const plans = [];
  for (const platform of PLATFORMS) {
    const asked = want[platform];
    if (!asked) continue;
    if (!virtualOf(ctx, platform)) throw noMaker(platform);
    const mine = devices.filter((d) => d.platform === platform);
    const more = Math.max(0, asked.n - up.filter((d) => d.platform === platform).length);
    const stopped = mine.filter((d) => !up.includes(d)).slice(0, more);
    const making = more - stopped.length;
    // what the pool's others were made of is known, though an AVD runs while its instances do
    const from =
      asked.from && !mine.some((d) => d.from === asked.from)
        ? await baseOf(ctx, platform, asked.from)
        : (asked.from ?? mine[0]?.from);
    if (making > 0 && !from)
      throw new ToolError(
        `the pool has no ${platform} device to make more like`,
        'INVALID_ARGUMENT',
        `--from names the ${virtualOf(ctx, platform)?.kind ?? 'device'} to copy`,
      );
    plans.push({ platform, stopped, making, from: from ?? '' });
  }
  if (!force && plans.some((p) => p.stopped.length + p.making > 0))
    checkRoom(
      Object.fromEntries(plans.map((p) => [p.platform, p.stopped.length + p.making])),
      up.length,
      '--force',
    );
  const said: string[] = [];
  const s = (ms = 0) => `${String(Math.round(ms / 1_000))} s`;
  const tool = ctx.options.tool ?? 'appdyno';
  for (const p of plans) {
    let held = 0;
    for (const d of p.stopped) {
      // held while it boots and is looked at: one a lease took meanwhile is that lease's to boot
      const free = await claim(d.serial, tool).then(
        () => true,
        () => false,
      );
      if (!free) {
        held++;
        continue;
      }
      const one = await booted(ctx, d).finally(() => release(d.serial));
      said.push(
        `${d.name} (${d.serial}) booted in ${s(one.bootMs)}`,
        ...(one.note ? [one.note] : []),
      );
    }
    for (let i = 0; i < p.making; i++) {
      const one = must(await made(ctx, p.platform, p.from), 'a device made');
      said.push(
        `made ${one.serial} from ${p.from}, up in ${s(one.bootMs)}`,
        ...(one.note ? [one.note] : []),
      );
    }
    const n =
      up.filter((d) => d.platform === p.platform).length + p.stopped.length - held + p.making;
    said.push(`${p.platform}: ${String(n)} up${held ? `, ${String(held)} held by a lease` : ''}`);
  }
  return said;
}

/** Refused where another process holds one of `of`: a pool command never pulls a device from under a lane. */
function heldElsewhere(of: PoolDevice[]) {
  const held = of.flatMap((d) => {
    const h = holder(d.serial);
    return h && h.pid !== process.pid ? [`${d.name} by pid ${String(h.pid)} (${h.tool})`] : [];
  });
  if (held.length > 0)
    throw new ToolError(`held: ${held.join(', ')}`, 'DEVICE_CLAIMED', 'once they let go');
}

/** The pool's booted devices shut down: a simulator's clone is kept to boot again, an instance that kept nothing gone. */
export async function poolDown(ctx: ServerContext) {
  const { up } = await poolNow(ctx);
  heldElsewhere(up);
  for (const d of up) {
    reportProgress(`shutting down ${d.name}`);
    await virtualOf(ctx, d.platform)?.shutdown(d.serial);
  }
  if (up.length > 0) await poolNow(ctx);
  return up.length > 0 ? `shut down ${up.map((d) => d.name).join(', ')}` : 'none of the pool is up';
}

/** Every device of the pool shut down and deleted, and forgotten: only what `pool.json` lists. */
export async function poolRemove(ctx: ServerContext) {
  const { devices, up } = await poolNow(ctx);
  heldElsewhere(devices);
  for (const d of devices) {
    const v = virtualOf(ctx, d.platform);
    reportProgress(`removing ${d.name}`);
    if (up.includes(d)) await v?.shutdown(d.serial);
    // one a person deleted by hand is gone all the same
    await v?.remove?.(d.serial).catch((e: unknown) => {
      if ((e as ToolError).code !== 'NOT_FOUND') throw e;
    });
    changePool((ds) => ds.filter((x) => x.serial !== d.serial));
  }
  return devices.length > 0
    ? `removed ${devices.map((d) => d.name).join(', ')}`
    : 'the pool has no device';
}

/** What `pool status` and `poolStatus()` say: each device of the pool, who waits for one, and this Mac's room. */
export type PoolStatus = {
  devices: (PoolDevice & {
    state: 'running' | 'stopped';
    heldBy?: { pid: number; tool: string; since: string };
  })[];
  /** In line, first first, for a pool name or a device of the pool by its serial. */
  waiting: { for: string; pid: number; tool: string; since: string }[];
  host: { freeMb: number; load: number; cores: number; mostUp: number };
};

export async function poolStatus(ctx: ServerContext): Promise<PoolStatus> {
  const { devices, up } = await poolNow(ctx);
  const lines = ['pool', ...PLATFORMS.map((p) => `pool:${p}`), ...devices.map((d) => d.serial)];
  return {
    devices: devices.map((d) => {
      const h = holder(d.serial);
      return {
        ...d,
        state: up.includes(d) ? 'running' : 'stopped',
        ...(h && { heldBy: { pid: h.pid, tool: h.tool, since: h.since } }),
      };
    }),
    waiting: lines.flatMap((line) =>
      waitersFor(line).map(({ owner: o }) => ({
        for: line,
        pid: o.pid,
        tool: o.tool,
        since: o.since,
      })),
    ),
    host: {
      freeMb: freeMb(),
      load: loadavg()[0] ?? 0,
      cores: availableParallelism(),
      mostUp: mostUp(),
    },
  };
}
