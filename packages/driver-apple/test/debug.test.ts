import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { must } from '@appdyno/core';
import { phoneDebug, simulatorDebug } from '../src/debug.js';

const APP = 'dev.appdyno.fixture';
const FOLDER = '/Devices/D/data/Containers/Bundle/Application/A/Fixture.app';
const made: ChildProcess[] = [];
const started: { command: string; args: string[] }[] = [];

/** In place of Xcode's debugger, a process that ends with its stdin as it does. */
const start = (command: string, args: string[]) => {
  started.push({ command, args });
  const p = spawn(
    process.execPath,
    ['-e', 'process.stdin.on("end", () => process.exit()).resume()'],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  );
  made.push(p);
  return p;
};
/** An app's process of this test's own. */
const app = () => {
  const p = spawn('sleep', ['60'], { stdio: 'ignore' });
  made.push(p);
  return must(p.pid, 'its pid');
};

afterEach(() => {
  started.length = 0;
  for (const p of made.splice(0)) p.kill('SIGKILL');
});

describe("Xcode's debugger on a simulator's app", () => {
  it("attaches by the app's process on this Mac, and tells its modules from the system's", async () => {
    const pid = app();
    const ctl = { pid: () => Promise.resolve(pid), appContainer: () => Promise.resolve(FOLDER) };
    const target = await simulatorDebug(ctl, 'D', { start }).open(APP);
    expect(started[0]?.command).toMatch(/lldb-dap$|^xcrun$/);
    expect(target).toMatchObject({ app: APP, pid, attach: { pid } });
    expect(target.own(`${FOLDER}/Fixture.debug.dylib`)).toBe(true);
    expect(target.own(`${FOLDER}/Frameworks/Net.framework/Net`)).toBe(true);
    expect(target.own('/System/Library/Frameworks/SwiftUI.framework/SwiftUI')).toBe(false);
    await target.adapter.close();
    expect(made[1]?.exitCode).toBe(0);
  });

  it('reads the stacks with no debugger at all, or says that it could not', async () => {
    const ctl = { pid: () => Promise.resolve(7), appContainer: () => Promise.resolve(FOLDER) };
    const said = readFileSync(
      new URL('./fixtures/sample-app-running.txt', import.meta.url),
      'utf8',
    );
    const asked: number[][] = [];
    const read = (report: string) =>
      simulatorDebug(ctl, 'D', {
        start,
        sample: (...args) => (asked.push(args as number[]), Promise.resolve(report)),
      }).stacks?.(APP);
    expect((await read(said))?.threads).toHaveLength(5);
    expect(asked).toEqual([[7, 1, 20]]);
    expect(await read('sample cannot examine process 7')).toBeUndefined();
    expect(started).toEqual([]);
  });

  it('starts nothing for an app that does not run', async () => {
    const ctl = {
      pid: () => Promise.reject(new Error('it is not running')),
      appContainer: () => Promise.resolve(FOLDER),
    };
    await expect(simulatorDebug(ctl, 'D', { start }).open(APP)).rejects.toThrow('not running');
    expect(started).toEqual([]);
  });
});

describe("Xcode's debugger on an iPhone's app", () => {
  it('attaches on the phone by its commands, given nothing a shell or lldb would read otherwise', async () => {
    const ctl = {
      pid: () => Promise.resolve(812),
      app: () =>
        Promise.resolve({
          url: 'file:///private/var/containers/Bundle/Application/A/My%20Shop.app/',
        }),
    };
    const target = await phoneDebug(ctl, '00008110-000A1C2E3E90801E', { start }).open(APP);
    expect(target.attach).toEqual({
      attachCommands: [
        'device select 00008110-000A1C2E3E90801E',
        'device process attach --pid 812',
      ],
    });
    expect(target.own('/private/var/containers/Bundle/Application/A/My Shop.app/My Shop')).toBe(
      true,
    );
    expect(target.own('/usr/lib/dyld')).toBe(false);
    await expect(phoneDebug(ctl, 'x; platform shell ls', { start }).open(APP)).rejects.toThrow(
      'udid',
    );
  });
});
