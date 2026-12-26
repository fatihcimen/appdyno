import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PLATFORMS } from '@appdyno/protocol';
import { z } from 'zod';
import { isAlive, Owner, thisOwner } from './owner.js';
import { readState, safeName, stateDir, updateState, writeState } from './state.js';

/** A device appdyno made for lanes: only what `pool.json` lists is ever shut down or deleted by the pool. */
export const PoolDevice = z.object({
  serial: z.string(),
  platform: z.enum(PLATFORMS),
  name: z.string(),
  /** The simulator or AVD it was made from. */
  from: z.string(),
  made: z.string(),
  /** The simulator's device set, where it is not the default one. */
  set: z.string().optional(),
});
export type PoolDevice = z.infer<typeof PoolDevice>;

const Pool = z.object({ devices: z.array(PoolDevice) });

const poolDir = () => join(stateDir(), 'pool');

export const poolFile = () => join(poolDir(), 'pool.json');

/** The pool's devices: none where no pool was made. */
export const poolDevices = (): PoolDevice[] => readState(poolFile(), Pool)?.devices ?? [];

/** `pool.json` changed whole under its lock: what the pool's commands add and take out. */
export const changePool = (change: (devices: PoolDevice[]) => PoolDevice[]) =>
  updateState(poolFile(), Pool, (now) => ({ devices: change(now?.devices ?? []) }));

/** The folder of those who wait for what `line` names: a pool name, or a device's serial. */
const queueOf = (line: string) => join(poolDir(), 'queue', safeName(line));

/** Places this process took, so that two of its waiters in one millisecond have two files. */
let taken = 0;

/**
 * A place at the end of the line for `line`: a file whose name orders it by when it was taken, then by pid, gone when
 * `leave` is called. A process may hold several, one a waiter.
 */
export function joinLine(line: string, tool: string) {
  const file = join(queueOf(line), `${Date.now()}-${process.pid}-${taken++}.json`);
  writeState(file, thisOwner(tool));
  return { file, leave: () => rmSync(file, { force: true }) };
}

/**
 * Who waits for `line`, first first, by the names of their files: a dead waiter is no waiter, and its file is removed
 * by whoever reads it. Nothing coordinates but the file system, as with claims.
 */
export function waitersFor(line: string): { file: string; owner: Owner }[] {
  const dir = queueOf(line);
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort();
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const file = join(dir, name);
    const owner = readState(file, Owner);
    if (owner && isAlive(owner)) return [{ file, owner }];
    // only a file that says a dead owner goes: one that does not read says nothing to judge it by
    if (owner) rmSync(file, { force: true });
    return [];
  });
}
