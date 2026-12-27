import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { debuggerXcode, phoneDebug, simulatorDebug } from '../src/debug.js';

const APP = 'dev.appdyno.fixture';
const FOLDER = '/Devices/D/data/Containers/Bundle/Application/A/Fixture.app';
const made: ChildProcess[] = [];
const started: { command: string; args: string[] }[] = [];
/** A simulator of an iOS every Xcode knows. */
const list = () =>
  Promise.resolve([
    {
      udid: 'D',
      name: 'iPhone',
      state: 'Booted',
      runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-9-0',
    },
  ]);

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
    const ctl = {
      list,
      pid: () => Promise.resolve(pid),
      appContainer: () => Promise.resolve(FOLDER),
    };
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
    const ctl = {
      list,
      pid: () => Promise.resolve(7),
      appContainer: () => Promise.resolve(FOLDER),
    };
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
      list,
      pid: () => Promise.reject(new Error('it is not running')),
      appContainer: () => Promise.resolve(FOLDER),
    };
    await expect(simulatorDebug(ctl, 'D', { start }).open(APP)).rejects.toThrow('not running');
    expect(started).toEqual([]);
  });
});

describe('the Xcode whose debugger it is', () => {
  const xcode = (version: string) => ({ dir: `/X-${version}.app/Contents/Developer`, version });
  const [old, new1, new2] = [xcode('26.5'), xcode('27.1'), xcode('27.2')];
  const on = (runtime: string) => () =>
    Promise.resolve([{ udid: 'D', name: 'iPhone', state: 'Booted', runtime }]);
  const iOS27 = on('com.apple.CoreSimulator.SimRuntime.iOS-27-2');

  it('is the one in use, but one as new as the simulator where that is older', async () => {
    const chosen = (inUse: typeof old, installed: (typeof old)[], runtime = iOS27) =>
      debuggerXcode({ list: runtime }, 'D', inUse, installed);
    expect(await chosen(new1, [old, new1, new2])).toEqual({ dir: new1.dir });
    expect(await chosen(old, [new2, old, new1])).toEqual({ dir: new2.dir });
    // with none here the older one is tried, which reads the symbols of a system it does not know for minutes
    const { dir, late } = (await chosen(old, [old])) ?? {};
    expect(dir).toBe(old.dir);
    expect(late).toContain('Xcode 26.5');
    expect(late).toContain('iOS 27.2');
    expect(late).toContain('install Xcode 27 or newer');
    expect(await chosen(old, [old, new2], on('…SimRuntime.iOS-26-5'))).toEqual({ dir: old.dir });
  });
});

describe("Xcode's debugger on an iPhone's app", () => {
  it('refuses an app of the App Store before a debugger is started, which would say that the app had ended', async () => {
    const start = vi.fn();
    const pid = vi.fn();
    const ctl = {
      pid,
      app: () =>
        Promise.resolve({ bundle: APP, url: 'file:///x/Shop.app/', builtByDeveloper: false }),
    } as unknown as Parameters<typeof phoneDebug>[0];
    await expect(
      phoneDebug(ctl, '00008110-000A1C2E3E90801E', { start }).open(APP),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: `${APP} may not be debugged`,
      hint: 'only an app built for debugging may: install its Debug build',
    });
    expect(start).not.toHaveBeenCalled();
    expect(pid).not.toHaveBeenCalled();
  });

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
