import { readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A run's own traces folder, in the temporary folder: this and the pid of its run (`vitest.device.config.ts`). */
export const RUN_TRACES = 'appdyno-device-traces-';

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
  for (const name of readdirSync(tmpdir())) {
    if (!name.startsWith(RUN_TRACES)) continue;
    const pid = Number(name.slice(RUN_TRACES.length));
    if (Number.isInteger(pid) && pid !== process.pid && !alive(pid))
      rmSync(join(tmpdir(), name), { recursive: true, force: true });
  }
}

/** Takes away the run's own traces, and none a caller named. */
export function teardown() {
  const own = join(tmpdir(), `${RUN_TRACES}${process.pid}`);
  if (process.env.APPDYNO_TRACES_DIR === own) rmSync(own, { recursive: true, force: true });
}
