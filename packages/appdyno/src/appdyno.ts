#!/usr/bin/env node
// What `appdyno` runs: the command line in main.js, with its code compiled once and kept, which is a third of what a
// short command takes. Node keeps it in the temporary folder, which the system empties by itself. What is read back from
// there is run as it is, so where others may write in that folder, as in a shared /tmp, none is kept.
import { statSync } from 'node:fs';
import * as module from 'node:module';
import { tmpdir } from 'node:os';

/** Only this person writes there. */
function own(folder: string) {
  try {
    const { uid, mode } = statSync(folder);
    return uid === process.getuid?.() && (mode & 0o022) === 0;
  } catch {
    return false;
  }
}

// Node 22 before 22.8 has no such call
if (own(tmpdir())) (module as Partial<typeof module>).enableCompileCache?.();
await import('./main.js');
