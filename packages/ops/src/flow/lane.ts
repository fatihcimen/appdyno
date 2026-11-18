import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  exclusively,
  isAlive,
  isThisProcess,
  Owner,
  pause,
  readState,
  stateDir,
  thisOwner,
} from '@appdyno/core';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { isPoolName } from '../pool.js';
import { readRun } from './share.js';

/*
 * A lane of a parallel run is a child process of its own, `appdyno test --lane k/n`, with a folder of its own under the
 * run's. The lanes of one platform share one queue of files, in the run's folder, which nothing coordinates but the file
 * system.
 */

/** A lane's folder under the run's: what its files left, and its record. */
export const laneDir = (run: string, k: number) => join(run, `lane-${k}`);

/** Where the lanes of a run mark the files they took, a folder for each platform. */
export const takenDir = (run: string) => join(run, '.taken');

/** `pool:ios:3`: three lanes, each a device of the pool. */
const COUNTED = /^(.+):([1-9]\d*)$/;

/** The pool name and the number of lanes of `pool:ios:3`, where it is one. */
export const countedOf = (device: string) => {
  const m = COUNTED.exec(device);
  return m?.[1] && isPoolName(m[1]) ? { name: m[1], n: Number(m[2]) } : undefined;
};

/** A device each lane asks for, in order: `pool:ios:3` is three of `pool:ios`. */
export const lanesOf = (devices: string[]) =>
  devices.flatMap((d) => {
    const c = countedOf(d);
    return c ? Array.from({ length: c.n }, () => c.name) : [d];
  });

/** `values` with `{lane}` and `{serial}` put in, so that lanes do not share an account: `USER=qa+{lane}@example.com`. */
export const laneValues = (
  values: Record<string, string> | undefined,
  lane: number,
  serial: string,
) =>
  values &&
  Object.fromEntries(
    Object.entries(values).map(([k, v]) => [
      k,
      v.replaceAll('{lane}', String(lane)).replaceAll('{serial}', serial),
    ]),
  );

/** A file a lane took: who took it, which lane that is and on which device, as a lane that dies may leave no record. */
const Mark = Owner.extend({ lane: z.number().int(), serial: z.string() });

/** The queues a run's lanes took files from, a platform each: the devices that took any, and which took each. */
export function queuesOf(run: string) {
  const dir = takenDir(run);
  return (existsSync(dir) ? readdirSync(dir) : []).map((platform) => {
    const marks = new Map(
      readdirSync(join(dir, platform)).flatMap((f) => {
        const m = readState(join(dir, platform, f), Mark);
        return m ? [[f, m] as const] : [];
      }),
    );
    return {
      platform,
      serials: [...new Set([...marks.values()].map((m) => m.serial))],
      takerOf: (i: number) => marks.get(String(i)),
    };
  });
}

/**
 * The queue of a run's files for the lanes of one platform. A lane takes the next file by making its mark, which one
 * lane alone can make, so each file runs once whichever lane is free first, and a lane that dies leaves its untaken
 * files to the others.
 */
export function laneQueue(
  run: string,
  { platform, serial }: { platform: string; serial: string },
  lane: number,
  tool: string,
) {
  const dir = join(takenDir(run), platform);
  mkdirSync(dir, { recursive: true });
  const mark = (name: string) => {
    try {
      writeFileSync(join(dir, name), JSON.stringify({ ...thisOwner(tool), lane, serial }), {
        flag: 'wx',
      });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw e;
    }
  };
  /** Whether a lane's record holds a case of `label`: one that died after a file kept what it finished. */
  const ranIn = (k: number, label: string) => {
    try {
      return readRun(laneDir(run, k)).cases.some((c) => c.label === label);
    } catch {
      return false;
    }
  };
  return {
    take: (i: number) => mark(String(i)),
    /** The file at `i`, which a lane that has died took and left no case of: taken again, by one lane alone. */
    again(i: number, label: string) {
      const m = readState(join(dir, String(i)), Mark);
      if (!m || isThisProcess(m) || isAlive(m) || ranIn(m.lane, label)) return false;
      return mark(`${String(i)}.again`);
    },
  };
}

class Starting extends Error {}

/** How often a lane looks again whether it may start its device. */
const LOOK_MS = 500;

/**
 * A lane's device, opened while no other lane on this Mac starts one: three runners started at once are slower than
 * three in turn. A pool's device is leased first, outside that turn, as a wait in line can be long.
 */
export async function openLane(ctx: ServerContext, device: string | undefined) {
  const serial = device && isPoolName(device) ? await ctx.lease(device) : device;
  const file = join(stateDir(), 'pool', 'starting.lock');
  for (;;) {
    try {
      // shortcut: a named device another process holds is waited for within this turn, under --wait
      return await exclusively(
        file,
        ctx.options.tool ?? 'appdyno',
        () => new Starting(),
        () => (serial ? ctx.use(serial) : ctx.session()),
      );
    } catch (e) {
      if (!(e instanceof Starting)) throw e;
      await pause(LOOK_MS);
    }
  }
}
