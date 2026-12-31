import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { RunRecord } from '@appdyno/flows';
import { digestOf, ownRuns, type Bug } from './flow/own-runs.js';
import { REPLAY, REPRO_FLOW } from './repro-page.js';

/** A run kept in its folder as it was made: its record, and what a reproduction's page says of its bug. */
export type KeptRun = { dir: string; at: number; record?: RunRecord; bug?: Bug };

/** A file as it was noted, to the byte; nothing where it is gone, or another took its place. */
function asNoted(file: string, sha256: string) {
  try {
    const text = readFileSync(file, 'utf8');
    return digestOf(text) === sha256 ? text : undefined;
  } catch {
    return undefined;
  }
}

/** A run inside another's folder is a part of it, as a lane or a replay is. */
function inside(dir: string, others: ReadonlySet<string>) {
  for (let up = dirname(dir); up !== dirname(up); up = dirname(up)) if (others.has(up)) return true;
  // the replay of a reproduction whose page is not written yet, which is a goal under way
  return basename(dir) === REPLAY && existsSync(join(dirname(dir), REPRO_FLOW));
}

function recordOf(text: string) {
  try {
    return RunRecord.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

/**
 * The runs made on this Mac that still lie where they were kept, newest first, one a folder. Each is read as it is asked
 * for, its record alone: a caller that wants five of hundreds opens five files, and none of a folder's others.
 */
export function* keptRuns(): Generator<KeptRun, undefined> {
  const newest = new Map<string, ReturnType<typeof ownRuns>[number]>();
  for (const run of ownRuns()) if (run.dir && !newest.has(run.dir)) newest.set(run.dir, run);
  const folders = new Set(newest.keys());
  for (const [dir, { sha256, bug }] of newest) {
    if (inside(dir, folders)) continue;
    const text = asNoted(join(dir, 'run.json'), sha256);
    const record = text === undefined ? undefined : recordOf(text);
    if (record) yield { dir, at: Date.parse(record.ended), record, ...(bug && { bug }) };
    else if (bug) {
      const page = join(dir, 'index.html');
      if (asNoted(page, sha256) !== undefined) yield { dir, at: statSync(page).mtimeMs, bug };
    }
  }
  return undefined;
}
