import { defineConfig } from 'vitest/config';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));

/**
 * Each run's own traces, which go with it: a suite's filled this Mac's own by tens of GB a run, where only the server
 * and a user's command line prune. Only the traces: the host's gate, and the line a recording leaves of its files, stay
 * in the state folder every process here shares. One a caller named is theirs to keep.
 */
if (process.env.APPDYNO_TRACES_DIR === undefined) {
  // by this run's pid, which device-tests/own-traces.ts goes by at the end
  const own = join(tmpdir(), 'appdyno-device-traces', String(process.pid));
  mkdirSync(own, { recursive: true });
  // here, and not in `test.env`: the end of the run reads it in this process, not in a worker
  process.env.APPDYNO_TRACES_DIR = own;
}

// Tests on a real emulator or device: APPDYNO_ANDROID_SERIAL names it (never a default: other devices may be attached).
export default defineConfig({
  resolve: {
    alias: {
      '@appdyno/protocol': src('protocol'),
      '@appdyno/core': src('core'),
      '@appdyno/driver-android': src('driver-android'),
      '@appdyno/driver-apple': src('driver-apple'),
      '@appdyno/flows': src('flows'),
      '@appdyno/perf': src('perf'),
      '@appdyno/ops': src('ops'),
      '@appdyno/hub': src('hub'),
      '@appdyno/mcp': src('mcp'),
      '@appdyno/cli': src('cli'),
      // the fakes are files of their own, each taken by its path
      '@appdyno/testing': fileURLToPath(new URL('./packages/testing/src', import.meta.url)),
      appdyno: src('appdyno'),
    },
  },
  test: {
    include: ['device-tests/**/*.test.ts'],
    setupFiles: [
      'device-tests/one-agent.ts',
      'device-tests/failed-screen.ts',
      'device-tests/as-found.ts',
    ],
    globalSetup: ['device-tests/own-traces.ts'],
    // a server a suite starts plays no sound and posts no notification for an ask_person: a run is no one's to answer
    env: { APPDYNO_SILENT: '1' },
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
  },
});
