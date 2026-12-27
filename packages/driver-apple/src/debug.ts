import { spawn, type ChildProcess } from 'node:child_process';
import { basename } from 'node:path';
import {
  adapterOf,
  must,
  notDebuggable,
  watchDebugged,
  type DebugAdapter,
  type DebugSource,
  type DebugTarget,
} from '@appdyno/core';
import type { Devicectl } from './devicectl.js';
import { sampleReport } from './sample-run.js';
import { LOOK, stacksOfSample } from './sample-stacks.js';
import type { Simctl } from './simctl.js';
import { installedXcodes, xcodeEnv, xcodeInUse, xcodeToDebug, xcodeTool } from './xcode-env.js';

/** An attach reads the symbols of a thousand modules: 4 s at load 13, 17 at 147, and an iPhone's come over its cable. */
const ATTACH_MS = { simulator: 90_000, phone: 180_000 };
/** Past the longest attach seen, which a debugger whose server was killed ends before it goes. */
const WATCH_MS = 25_000;

/** Swift's throws in the app's own code alone; an exception raised by a call of its own, a few of the system's away. */
const THROWS = { swift_throw: 1, objc_throw: 8, cpp_throw: 4 };

type Options = {
  start?: (command: string, args: string[], env: NodeJS.ProcessEnv) => ChildProcess;
  sample?: typeof sampleReport;
};

/** In a group of its own: a terminal's Ctrl-C is for appdyno, which lets the app go first. */
const inItsGroup = (command: string, args: string[], env: NodeJS.ProcessEnv) =>
  spawn(command, args, { env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] });

/** Xcode's debugger, by its Debug Adapter Protocol, with what watches over the app beside it. */
function xcodeDebugger(
  app: { pid?: number; wake?: readonly string[] },
  { start = inItsGroup }: Options,
  env = xcodeEnv(),
): DebugAdapter {
  const child = start(...xcodeTool('lldb-dap', [], env), env);
  const over = adapterOf(child);
  if (child.pid === undefined) return over;
  const watcher = watchDebugged({ adapter: child.pid, ...app, graceMs: WATCH_MS });
  return {
    ...over,
    close: async () => {
      await over.close();
      await watcher.close();
    },
  };
}

/** Whether a module, by its path, lies in the app's own folder: its code, its libraries and its frameworks. */
const inApp = (folder: string) => {
  const name = `/${must(/([^/]+\.app)\/?$/.exec(folder)?.[1], "the app's folder")}/`;
  return (path: string) => path.includes(name);
};

/** The Xcode whose debugger goes on an app of this simulator, by its iOS: undefined with no Xcode to be found. */
export async function debuggerXcode(
  simctl: Pick<Simctl, 'list'>,
  udid: string,
  inUse = xcodeInUse(),
  installed = installedXcodes(),
) {
  const ios = (await simctl.list()).find((s) => s.udid === udid)?.runtime;
  const [, major, minor] = /iOS-(\d+)-(\d+)$/.exec(ios ?? '') ?? [];
  if (!inUse) return undefined;
  return major ? xcodeToDebug(inUse, `${major}.${minor ?? '0'}`, installed) : { dir: inUse.dir };
}

/** A simulator's app is a process of this Mac. */
export const simulatorDebug = (
  simctl: Pick<Simctl, 'pid' | 'appContainer' | 'list'>,
  udid: string,
  options: Options = {},
): DebugSource => ({
  onThisMac: true,
  async open(app): Promise<DebugTarget> {
    const pid = await simctl.pid(udid, app);
    const own = inApp(await simctl.appContainer(udid, app));
    const xcode = await debuggerXcode(simctl, udid);
    const env = xcode ? { ...process.env, DEVELOPER_DIR: xcode.dir } : xcodeEnv();
    return {
      app,
      pid,
      own,
      throws: THROWS,
      attach: { pid },
      attachMs: ATTACH_MS.simulator,
      ...(xcode?.late && { late: xcode.late }),
      adapter: xcodeDebugger({ pid }, options, env),
    };
  },
  // the debugger's attach holds the app for the 4 to 17 s it takes, this for none, and its second tells a hang
  async stacks(app) {
    const { sample = sampleReport } = options;
    const report = await sample(await simctl.pid(udid, app), LOOK.seconds, LOOK.everyMs);
    const stacks = stacksOfSample(report);
    return stacks.threads.length > 0 ? stacks : undefined;
  },
});

/** An iPhone's, by the debugger's own way to a device: only an app signed for development lets one in. */
export const phoneDebug = (
  ctl: Pick<Devicectl, 'pid' | 'app'>,
  udid: string,
  options: Options = {},
): DebugSource => ({
  async open(app): Promise<DebugTarget> {
    // it goes into a command of lldb's
    if (!/^[\w-]+$/.test(udid)) throw new Error(`not a phone's udid: ${udid}`);
    const installed = await ctl.app(app);
    // asked of one of the App Store, still running on an iPhone 13 Pro Max (iOS 27.2.1), lldb says `process exited
    // during launch or attach`
    if (installed?.builtByDeveloper === false) throw notDebuggable(app);
    const pid = await ctl.pid(app);
    const url = installed?.url;
    const folder = decodeURIComponent(must(url, `the folder of ${basename(app)} on the phone`));
    const [tool, args] = xcodeTool(
      'devicectl',
      ['device', 'process', 'resume', '--device', udid, '--pid', String(pid)],
      xcodeEnv(),
    );
    return {
      app,
      pid,
      own: inApp(folder),
      throws: THROWS,
      attach: {
        attachCommands: [`device select ${udid}`, `device process attach --pid ${pid}`],
      },
      attachMs: ATTACH_MS.phone,
      adapter: xcodeDebugger({ wake: [tool, ...args] }, options),
    };
  },
});
