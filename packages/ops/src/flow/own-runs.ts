import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { readState, stateDir, updateState } from '@appdyno/core';
import { z } from 'zod';

/**
 * The records of the runs made on this Mac, newest first: each by the SHA-256 of its `run.json`, with the real folder the
 * run was started in, where its paths begin. One merged of runs started in several has none.
 */
const Runs = z.array(
  z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), from: z.string().optional() }),
);
type Made = { from?: string | undefined };
const runsFile = () => join(stateDir(), 'runs.json');
const KEPT = 500;

const digestOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** What this process noted last of each folder: a run writes its record after each file, and one note is enough. */
const last = new Map<string, string>();
/** The state file this process could not write: each try may wait seconds for a lock, and a run has many files. */
let unwritable: string | undefined;

/**
 * Notes the record written in `dir`, by its `text`, as one made here, in place of what this process noted of it before:
 * started in this process's own folder, or in that of the runs it was `made` of. No run fails for it: a run that could
 * not be noted is taken for another Mac's, and its files run again from a terminal.
 */
export function noteRun(dir: string, text: string, made?: Made) {
  const file = runsFile();
  if (file === unwritable) return;
  try {
    const sha256 = digestOf(text);
    const from = made ? made.from : process.cwd();
    const run = { sha256, ...(from !== undefined && { from: realpathSync(from) }) };
    const before = last.get(dir);
    updateState(file, Runs, (now = []) =>
      [run, ...now.filter((r) => r.sha256 !== sha256 && r.sha256 !== before)].slice(0, KEPT),
    );
    last.set(dir, sha256);
  } catch {
    // said by Run Again, where it matters
    unwritable = file;
  }
}

/**
 * What was noted of a record's `text`, where it is of one made here, to the byte, wherever it lies now: nothing where it
 * is not, or where the list cannot be read.
 */
export function ownRun(text: string): Made | undefined {
  try {
    const sha256 = digestOf(text);
    return readState(runsFile(), Runs)?.find((r) => r.sha256 === sha256);
  } catch {
    return undefined;
  }
}
