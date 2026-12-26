import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readState, stateDir, updateState } from '@appdyno/core';
import { z } from 'zod';

/** The records of the runs made on this Mac, each by the SHA-256 of its `run.json`, newest first. */
const Runs = z.array(z.string().regex(/^[0-9a-f]{64}$/));
const runsFile = () => join(stateDir(), 'runs.json');
const KEPT = 500;

const digestOf = (dir: string) =>
  createHash('sha256')
    .update(readFileSync(join(dir, 'run.json')))
    .digest('hex');

/** What this process noted last of each folder: a run writes its record after each file, and one note is enough. */
const last = new Map<string, string>();
/** The state file this process could not write: each try may wait seconds for a lock, and a run has many files. */
let unwritable: string | undefined;

/**
 * Notes the record in `dir` as one made here, in place of what this process noted of it before. No run fails for it: a
 * run that could not be noted is taken for another Mac's, and its files run again from a terminal.
 */
export function noteRun(dir: string) {
  const file = runsFile();
  if (file === unwritable) return;
  try {
    const digest = digestOf(dir);
    const before = last.get(dir);
    updateState(file, Runs, (now = []) =>
      [digest, ...now.filter((d) => d !== digest && d !== before)].slice(0, KEPT),
    );
    last.set(dir, digest);
  } catch {
    // said by Run Again, where it matters
    unwritable = file;
  }
}

/** Whether the record in `dir` is one made here, to the byte, wherever it lies now. What cannot be read says no. */
export function isOwnRun(dir: string) {
  try {
    return readState(runsFile(), Runs)?.includes(digestOf(dir)) ?? false;
  } catch {
    return false;
  }
}
