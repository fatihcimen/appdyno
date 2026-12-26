import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callSignal, run } from '@appdyno/core';

/** What macOS's `sample` saw of a process of this Mac in `seconds`, every `everyMs`: it never holds the process. */
export async function sampleReport(pid: number, seconds: number, everyMs = 1) {
  const signal = callSignal();
  // told no file it writes one of its own to /tmp too, and leaves it there
  const dir = await mkdtemp(join(tmpdir(), 'appdyno-sample-'));
  const file = join(dir, 'report.txt');
  try {
    await run('sample', [String(pid), String(seconds), String(everyMs), '-mayDie', '-file', file], {
      timeout: (seconds + 60) * 1000,
      maxBuffer: 64 * 1024 * 1024,
      ...(signal && { signal }),
    });
    return await readFile(file, 'utf8');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
