import { afterEach, expect, it } from 'vitest';
import { ViewerProcess } from '../src/index.js';

let pid: number | undefined;
afterEach(() => {
  try {
    if (pid) process.kill(pid, 'SIGKILL');
  } catch {
    // it went, as it should have
  }
});

it('a viewer that hears no signal to end is killed once its time to end a movie is up', async () => {
  // a stand-in that takes SIGTERM and goes on, as a viewer wedged in a framework does
  const wedged = `trap '' TERM; echo '{"op":"ready"}'; while :; do sleep 0.1; done`;
  const v = new ViewerProcess('/bin/sh', ['-c', wedged], undefined, 200);
  pid = v.pid;
  await new Promise<void>((r) => v.onMessage(() => r()));
  const gone = new Promise<string>((r) => v.onExit(r));
  v.kill();
  await expect(
    Promise.race([
      gone.then(() => 'gone'),
      new Promise((r) => setTimeout(r, 3_000, 'still there')),
    ]),
  ).resolves.toBe('gone');
});
