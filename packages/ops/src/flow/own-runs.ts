import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readState, stateDir, updateState } from '@appdyno/core';
import { z } from 'zod';

/** What a reproduction's page says of its bug: what was kept of it the first time, and whether it came `again`. */
const Bug = z.object({
  happened: z.enum(['crash', 'moment', 'steps']),
  again: z.boolean().optional(),
});
export type Bug = z.infer<typeof Bug>;

/**
 * The records of the runs made on this Mac, newest first: each by the SHA-256 of its `run.json`, with the real folder the
 * run was started in, where its paths begin, and the one it was kept in. One merged of runs started in several has no
 * `from`, and one noted before 1.8.0 no `dir`. A reproduction says its bug too, by its page's SHA-256 while it has no
 * record.
 */
const Runs = z.array(
  z.object({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    from: z.string().optional(),
    dir: z.string().optional(),
    bug: Bug.optional(),
  }),
);
type Noted = z.infer<typeof Runs>[number];
type Made = { from?: string | undefined; bug?: Bug };
const runsFile = () => join(stateDir(), 'runs.json');
const KEPT = 500;

/** What a record or a page is noted by. */
export const digestOf = (text: string) => createHash('sha256').update(text).digest('hex');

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
    const run = {
      sha256,
      ...(from !== undefined && { from: realpathSync(from) }),
      dir: resolve(dir),
      ...(made?.bug && { bug: made.bug }),
    };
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
  const sha256 = digestOf(text);
  return ownRuns().find((r) => r.sha256 === sha256);
}

/** All that is noted of the runs made here, newest first: nothing where the list cannot be read. */
export function ownRuns(): Noted[] {
  try {
    return readState(runsFile(), Runs) ?? [];
  } catch {
    return [];
  }
}
