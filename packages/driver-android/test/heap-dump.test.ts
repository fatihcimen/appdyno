import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { heapDump } from '../src/perf/memory.js';
import type { PerfDevice } from '../src/perf/shared.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A device whose `am dumpheap` says `said`, and whose file then grows to its size, or never comes. */
function phone(said: string, sizes: number[]) {
  const pull = vi.fn(() => Promise.resolve());
  const shell = (cmd: string) => {
    if (cmd.includes('dumpheap')) return Promise.resolve(said);
    if (cmd.startsWith('stat')) return Promise.resolve(`${String(sizes.shift() ?? '')}\n`);
    return Promise.resolve(cmd.startsWith('rm') ? '' : '4242\n');
  };
  return { d: { shell, pull } as unknown as PerfDevice, pull };
}

it('is refused at once for a build that a store gives, in a line and not in a trace', async () => {
  // Android 16, a store's build: the command had refused, and 60 s went by for a file that would not come
  const { d } = phone(
    [
      'File: /data/local/tmp/appdyno-7add6cca.hprof',
      '',
      "Exception occurred while executing 'dumpheap':",
      'java.lang.SecurityException: Process not debuggable: com.example.app',
      '\tat com.android.server.am.ActivityManagerService.dumpHeap(ActivityManagerService.java)',
    ].join('\n'),
    [],
  );
  const began = Date.now();
  await expect(heapDump(d, 'com.example.app', '/tmp/x.hprof')).rejects.toThrow(
    /^a heap dump needs a debuggable build of com\.example\.app: Process not debuggable: com\.example\.app$/,
  );
  expect(Date.now() - began).toBe(0);
});

it('waits for the file to stop growing, as the app writes it after the command returned', async () => {
  const { d, pull } = phone('File: /data/local/tmp/x.hprof\n', [0, 10, 900, 900]);
  const dumped = heapDump(d, 'com.example.app', '/tmp/x.hprof');
  await vi.runAllTimersAsync();
  expect((await dumped).value.bytes).toBe(900);
  expect(pull).toHaveBeenCalledOnce();
});
