import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Where each run's own traces folder is, by the pid of its run (`vitest.device.config.ts`). */
const RUNS = join(tmpdir(), 'appdyno-device-traces');

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // one of another user's is there too
    return (e as { code?: string }).code === 'EPERM';
  }
};

/** What a run killed before its end left, a restart of this Mac among them: no process is there to take it away. */
export function setup() {
  // none yet where a caller named the run's folder
  mkdirSync(RUNS, { recursive: true });
  for (const name of readdirSync(RUNS)) {
    const pid = Number(name);
    if (Number.isInteger(pid) && pid !== process.pid && !alive(pid))
      rmSync(join(RUNS, name), { recursive: true, force: true });
  }
}

/** Takes away the run's own traces, and none a caller named. */
export function teardown() {
  const own = join(RUNS, String(process.pid));
  if (process.env.APPDYNO_TRACES_DIR === own) rmSync(own, { recursive: true, force: true });
}
