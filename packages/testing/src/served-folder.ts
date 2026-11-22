import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stateDir } from '@appdyno/core';

/**
 * A new folder in `under`, this run's temporary one by default, with an empty file of each name, as a package or a
 * dSYM a call names must be there to be read.
 */
export function madeFiles(names: string[], under = tmpdir()) {
  const dir = mkdtempSync(join(under, 'appdyno-files-'));
  for (const name of names) writeFileSync(join(dir, name), '');
  return dir;
}

/** A new folder a tool call reads and writes in with no `--allow-write`: one in the state folder's `exports`. */
export function servedFolder() {
  const exports = join(stateDir(), 'exports');
  mkdirSync(exports, { recursive: true });
  return mkdtempSync(join(exports, 'flows-'));
}
