import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { projectRoot } from './flow/prepare.js';
import { namedHidden, type Hidden } from './hidden-values.js';

/** The project's list of headers and fields whose values a network capture hides: a name a line, a note after `#`. */
const REDACT_FILE = join('.appdyno', 'redact');

/** A list of names is small: a larger file, or what is no file, is not one and is not read. */
const MAX_BYTES = 64 * 1024;

/**
 * What hides the values the project of `dir` lists, in the root a run finds for it: the nearest folder at or above
 * with `.appdyno` or `.git`. A file that is not there or cannot be read names nothing, and nothing says so: where
 * `APPDYNO_SECRETS_FILE` unread would show what was to be hidden and so stops the start, this one only ever hides
 * more than a server with none does.
 */
export function projectHidden(dir = process.cwd()): Hidden {
  const file = join(projectRoot(dir), REDACT_FILE);
  try {
    const found = statSync(file);
    if (!found.isFile() || found.size > MAX_BYTES) return [];
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    return namedHidden(lines.map((l) => l.replace(/#.*/, '').trim()));
  } catch {
    return [];
  }
}
