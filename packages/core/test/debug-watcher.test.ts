import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { must, processAlive, watchDebugged } from '../src/index.js';

// what is stopped here is a process of this test's own, as a simulator's app is one of the Mac's
const here = process.platform === 'darwin' || process.platform === 'linux';
const made: ChildProcess[] = [];
const sleeper = () => {
  const p = spawn('sleep', ['60'], { stdio: 'ignore' });
  made.push(p);
  return must(p.pid, 'its pid');
};
const state = (pid: number) =>
  execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })[0];

afterEach(() => {
  for (const p of made.splice(0)) p.kill('SIGKILL');
});

describe.runIf(here)('what watches over an app in a debugger', () => {
  it('wakes the app its debugger left stopped, once that has gone', async () => {
    const [app, adapter] = [sleeper(), sleeper()];
    const watcher = watchDebugged({ adapter, pid: app, graceMs: 5_000 });
    process.kill(app, 'SIGSTOP');
    await expect.poll(() => state(app)).toBe('T');
    const closed = watcher.close();
    // not before: a debugger that still holds it takes the signal for itself
    await new Promise((r) => setTimeout(r, 400));
    expect(state(app)).toBe('T');
    process.kill(adapter, 'SIGTERM');
    await closed;
    expect(state(app)).toBe('S');
  });

  it('kills a debugger that stays, as one in an attach that never ends', async () => {
    const [app, adapter] = [sleeper(), sleeper()];
    process.kill(app, 'SIGSTOP');
    await watchDebugged({ adapter, pid: app, graceMs: 300 }).close();
    await expect.poll(() => processAlive(adapter)).toBe(false);
    expect(state(app)).toBe('S');
  });

  it('does it all when the process that holds the debugger is killed with no word', async () => {
    const [app, adapter] = [sleeper(), sleeper()];
    process.kill(app, 'SIGSTOP');
    const from = new URL('../src/debug/watcher.ts', import.meta.url).href;
    const server = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { watchDebugged } = await import(${JSON.stringify(from)});
         watchDebugged({ adapter: ${adapter}, pid: ${app}, graceMs: 300 });
         console.log('up'); setInterval(() => {}, 1000);`,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    made.push(server);
    await once(must(server.stdout, 'its stdout'), 'data');
    expect(state(app)).toBe('T');
    server.kill('SIGKILL');
    await expect.poll(() => state(app), { timeout: 10_000 }).toBe('S');
    // killed before the app was woken: this process may still have to reap it
    await expect.poll(() => processAlive(adapter)).toBe(false);
  });

  it('is waited for by a process that has nothing else to do, as a command is at its end', async () => {
    const [app, adapter] = [sleeper(), sleeper()];
    process.kill(app, 'SIGSTOP');
    const from = new URL('../src/debug/watcher.ts', import.meta.url).href;
    const command = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { watchDebugged } = await import(${JSON.stringify(from)});
         await watchDebugged({ adapter: ${adapter}, pid: ${app}, graceMs: 300 }).close();`,
      ],
      { stdio: 'ignore' },
    );
    made.push(command);
    // 13 is Node's for a wait that nothing was left to end
    expect((await once(command, 'exit'))[0]).toBe(0);
    expect(state(app)).toBe('S');
  });

  it('leaves an app that runs, or has gone, as it is', async () => {
    const app = sleeper();
    await watchDebugged({ adapter: 999_999, pid: app, graceMs: 300 }).close();
    expect(state(app)).toBe('S');
    await watchDebugged({ adapter: 999_999, pid: 999_998, graceMs: 300 }).close();
  });

  it('wakes an app of a phone by the command that does', async () => {
    const app = sleeper();
    process.kill(app, 'SIGSTOP');
    const wake = ['kill', '-CONT', String(app)];
    await watchDebugged({ adapter: 999_999, wake, graceMs: 300 }).close();
    expect(state(app)).toBe('S');
  });
});
