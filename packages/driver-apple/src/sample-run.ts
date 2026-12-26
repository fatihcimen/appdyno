import { readFile, rm } from 'node:fs/promises';
import { callSignal, run } from '@appdyno/core';

/** What macOS's `sample` saw of a process of this Mac in `seconds`, every `everyMs`: it never holds the process. */
export async function sampleReport(pid: number, seconds: number, everyMs = 1) {
  const signal = callSignal();
  const { stdout } = await run(
    'sample',
    [String(pid), String(seconds), String(everyMs), '-mayDie'],
    {
      timeout: (seconds + 60) * 1000,
      maxBuffer: 64 * 1024 * 1024,
      ...(signal && { signal }),
    },
  );
  const file = /written to file (\S+)/.exec(stdout)?.[1];
  return file ? readFile(file, 'utf8').finally(() => rm(file, { force: true })) : stdout;
}
