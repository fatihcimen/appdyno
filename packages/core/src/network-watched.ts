import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { NetworkHandle } from './device-network.js';
import { ownerIn, thisOwner } from './owner.js';
import { writeState } from './state.js';

/** The file in a capture's folder that names the process whose window reads it. */
const READER = 'window.json';
/** What the folder of a capture that ended is called while that process has it still to read. */
const ENDED = '.ended';

const readerOf = (h: NetworkHandle | undefined) =>
  typeof h?.dir === 'string' && existsSync(h.dir) ? join(h.dir, READER) : undefined;

/**
 * This process's window reads the capture: whoever ends it, an agent's server or a command line, leaves its folder to
 * this process, as what a person looks at does not go because another pressed stop.
 */
export function readsFolder(h: NetworkHandle | undefined) {
  const file = readerOf(h);
  if (!file || existsSync(file)) return;
  try {
    writeState(file, thisOwner('appdyno'));
  } catch (e) {
    // it ended in this moment, and there is nothing to be left
    if (readerOf(h)) throw e;
  }
}

/** The window reads it no more, or ends it itself: its folder goes with it. */
export function leavesFolder(h: NetworkHandle | undefined) {
  const file = readerOf(h);
  if (file) rmSync(file, { force: true });
}

/** A capture's folder at its end: gone, or left to the process whose window reads it, while that one runs. */
export function folderGone(dir: string) {
  if (existsSync(join(dir, READER)) && ownerIn(join(dir, READER)))
    try {
      renameSync(dir, `${dir}${ENDED}`);
      return;
    } catch {
      // nothing is left of a capture that could not be put aside
    }
  rmSync(dir, { recursive: true, force: true });
}

/** The capture of that handle where its end left it to this process, to be read once and then `dropLeft`; else none. */
export function leftFolder(h: NetworkHandle | undefined): NetworkHandle | undefined {
  if (typeof h?.dir !== 'string') return undefined;
  const dir = `${h.dir}${ENDED}`;
  return existsSync(dir) ? { ...h, dir, log: join(dir, basename(String(h.log))) } : undefined;
}

/** What an end left to this process is read, or wanted no more. */
export function dropLeft(h: NetworkHandle | undefined) {
  if (typeof h?.dir === 'string') rmSync(`${h.dir}${ENDED}`, { recursive: true, force: true });
}

/** Folders left to a process that has gone since: nobody reads them, and they hold what the app sent. */
export function sweepLeft(root: string) {
  if (!existsSync(root)) return;
  for (const name of readdirSync(root))
    if (name.endsWith(ENDED) && !ownerIn(join(root, name, READER)))
      rmSync(join(root, name), { recursive: true, force: true });
}
