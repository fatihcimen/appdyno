import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readState, stateDir, updateState } from '@appdyno/core';
import { z } from 'zod';

/** The records of the runs made on this Mac, each by the SHA-256 of its `run.json`, newest first. */
const Runs = z.array(z.string().regex(/^[0-9a-f]{64}$/));
const runsFile = () => join(stateDir(), 'runs.json');
const KEPT = 500;

const digestOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** What this process noted last of each folder: a run writes its record after each file, and one note is enough. */
const last = new Map<string, string>();
/** The state file this process could not write: each try may wait seconds for a lock, and a run has many files. */
let unwritable: string | undefined;

/**
 * Notes the record written in `dir`, by its `text`, as one made here, in place of what this process noted of it before. No run fails for it: a
 * run that could not be noted is taken for another Mac's, and its files run again from a terminal.
 */
export function noteRun(dir: string, text: string) {
  const file = runsFile();
  if (file === unwritable) return;
  try {
    const digest = digestOf(text);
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

/** Whether a record's `text` is of one made here, to the byte, wherever it lies now. A list that cannot be read says no. */
export function isOwnRun(text: string) {
  try {
    return readState(runsFile(), Runs)?.includes(digestOf(text)) ?? false;
  } catch {
    return false;
  }
}
