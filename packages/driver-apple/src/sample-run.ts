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
    const asked = [String(pid), String(seconds), String(everyMs), '-mayDie', '-file', file];
    const { stdout } = await run('sample', asked, {
      timeout: (seconds + 60) * 1000,
      maxBuffer: 64 * 1024 * 1024,
      ...(signal && { signal }),
    });
    // one that saw nothing may write none: what it printed holds no sample either, and the caller says why
    return await readFile(file, 'utf8').catch(() => stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
