import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sleep, run, callSignal, cancelled, must, type LaunchOptions } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { refuseWhereSynced } from './sim-clipboard.js';
import { heldLaunch } from './sim-held.js';
import { schemeOf } from './sim-links.js';
import { heldList } from './sim-list.js';
import { xcodeEnv, xcodeTool } from './xcode-env.js';
import { xcodeNotReady } from './xcode-said.js';

export { chooseDeveloperDir, xcodeEnv, xcodeTool, xcodeTools } from './xcode-env.js';

/** An app with no process, where one was to be read. */
export const notRunning = (bundle: string) =>
  new DeviceError('APP_NOT_RUNNING', `${bundle} is not running`, 'launch it, then ask again');

/** Whether a look for an app's process found one: false only where it found none, as a look that failed tells nothing. */
export const runsBy = (pid: Promise<number>) =>
  pid.then(
    () => true,
    (e: unknown) => {
      if (e instanceof DeviceError && e.code === 'APP_NOT_RUNNING') return false;
      throw e;
    },
  );

const UDID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
export const assertUdid = (u: string) => {
  if (!UDID.test(u)) throw new DeviceError('INVALID_ARGUMENT', `not a simulator id: ${u}`);
  return u;
};

/** Whether a simulator is an Apple Watch, by its own file: it runs watchOS's runtime. */
export function isWatch(udid: string) {
  const folder = join(homedir(), 'Library/Developer/CoreSimulator/Devices', assertUdid(udid));
  try {
    return readFileSync(join(folder, 'device.plist'), 'utf8').includes('SimRuntime.watchOS-');
  } catch {
    return false;
  }
}

const BUNDLE = /^[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/;
export const assertBundle = (b: string) => {
  if (!BUNDLE.test(b)) throw new DeviceError('INVALID_ARGUMENT', `not a bundle id: ${b}`);
  return b;
};

export type Simulator = {
  udid: string;
  name: string;
  state: string;
  runtime: string;
  deviceType?: string;
};

const HOME_SCREEN = 'com.apple.springboard';
/** How long the simulator has to forget a process that crashed. */
const LAUNCH_AGAIN_MS = 1_000;

/** The Mac's list of processes with parents (`ps -o pid=,ppid=,stat=,command=`), a row each. */
const rowsOf = (processes: string) =>
  processes
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line))
    .filter((r): r is RegExpExecArray => !!r);

const launchdIn = (rows: RegExpExecArray[], udid: string) =>
  rows.find((r) => r[4]?.startsWith('launchd_sim ') && r[4].includes(`/Devices/${udid}/`))?.[1];

/** The pid of a simulator's launchd_sim in the Mac's list with parents: none where it is shut down. */
export function launchdOf(processes: string, udid: string): number | undefined {
  const pid = launchdIn(rowsOf(processes), udid);
  return pid === undefined ? undefined : Number(pid);
}

/**
 * The processes of one simulator in the Mac's list with parents (`ps -o pid=,ppid=,stat=,command=`), as `pidOfApp` reads
 * them: those its `launchd_sim` started. Undefined where none is that simulator's, as one shut down has none.
 */
export function ofSimulator(processes: string, udid: string): string | undefined {
  const rows = rowsOf(processes);
  const launchd = launchdIn(rows, udid);
  if (!launchd) return undefined;
  return rows
    .filter((r) => r[2] === launchd)
    .map((r) => `${r[1] ?? ''} ${r[3] ?? ''} ${r[4] ?? ''}`)
    .join('\n');
}

/**
 * The app's own process in the Mac's list (`ps -o pid=,stat=,command=`), by the folder its app is installed in on this
 * Mac: the executable right in that folder, not an extension's further in. One that is ending (`E`, `Z`) is left out,
 * and of two the newer is the one that runs now, as one just stopped is listed beside the one started after it.
 */
export function pidOfApp(processes: string, app: string): number | undefined {
  let found: number | undefined;
  for (const line of processes.split('\n')) {
    const [, pid, stat, command] = /^\s*(\d+)\s+(\S+)\s+(.*)$/.exec(line) ?? [];
    const executable =
      command?.startsWith(`${app}/`) && command.slice(app.length + 1).split(' ')[0];
    if (pid && executable && !executable.includes('/') && !/[EZ]/.test(stat ?? ''))
      found = Math.max(found ?? 0, Number(pid));
  }
  return found;
}

type Runtime = {
  identifier: string;
  version: string;
  platform?: string;
  isAvailable?: boolean;
  supportedDeviceTypes?: { name: string }[];
};

/** Of the runtimes that take this model, the newest, iOS's or a watch's: not each runs every model of its time. */
export const newestRuntimeOf = (runtimes: Runtime[], model: string) =>
  runtimes
    .filter((r) => r.isAvailable !== false && r.supportedDeviceTypes?.some((t) => t.name === model))
    .toSorted((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }))
    .at(-1);

/**
 * What a failed simctl said, in a line: its last two, or where it ended on an exception of its own, the line that
 * names it, as the lines after are its stack; where its last line points at the lines before ("Multiple errors were
 * returned; see stderr"), those, as `addmedia` names there why it did not take a file.
 */
export const simctlSaid = (stderr: string) => {
  const lines = stderr.trim().split('\n');
  const before = lines.at(-1)?.endsWith('see stderr')
    ? lines.slice(
        0,
        lines.findIndex((l) => l.startsWith('An error was encountered')),
      )
    : [];
  return (
    /^\*\*\* Terminating app due to uncaught exception .*$/m.exec(stderr)?.[0] ??
    (before.some((l) => l.trim()) ? before : lines.slice(-2)).join(' ').trim()
  ).slice(0, 300);
};

/** The simulator tool, always for one named simulator (never "booted": other simulators may run). */
/** Each Xcode's names of its kinds of device, by its developer dir. */
const typeNamesOf = new Map<string, Promise<Map<string, string>>>();

export class Simctl {
  constructor(private readonly env: NodeJS.ProcessEnv = xcodeEnv()) {}

  /**
   * The process id of a running app. A simulator's apps are this Mac's processes, and the Mac's list is a fraction of
   * launchctl's in the simulator, which spawns into it: 90 against 340 ms at load 22. That list tells an app installed
   * on this simulator by its folder in the simulator's own; a system app runs from the runtime's, as it does on every
   * simulator of that runtime, so it is told by its parent, the simulator's launchd_sim: launchctl's list took 0.5 to
   * 1.2 s of each launch of one at load 30. One not found so is asked of the simulator.
   */
  async pid(udid: string, bundle: string): Promise<number> {
    assertBundle(bundle);
    const app = bundle === HOME_SCREEN ? undefined : await this.appContainer(udid, bundle);
    const own = app?.includes(`/Devices/${udid}/`)
      ? await this.processes()
      : app && ofSimulator(await this.processes(true), udid);
    const seen = app && own !== undefined ? pidOfApp(own, app) : undefined;
    if (seen) return seen;
    // a system app missing there may run from a folder the list names otherwise: launchctl says whether it runs
    if (app?.includes(`/Devices/${udid}/`)) throw notRunning(bundle);
    const out = await this.exec(['spawn', udid, 'launchctl', 'list']);
    // the home screen is a system service: it has a label of its own, with capitals its bundle id has not
    const listed = (l: string) =>
      bundle === HOME_SCREEN
        ? l.endsWith('\tcom.apple.SpringBoard')
        : l.includes(`UIKitApplication:${bundle}[`);
    // a job that is not running is listed with - for its pid
    const pid = out
      .split('\n')
      .filter(listed)
      .map((l) => Number(l.trim().split(/\s+/)[0]))
      .find((n) => Number.isInteger(n) && n > 0);
    if (!pid) throw notRunning(bundle);
    return pid;
  }

  /** Whether the app runs now, by `pid`'s rules; what cannot be told is thrown. */
  running(udid: string, bundle: string): Promise<boolean> {
    return runsBy(this.pid(udid, bundle));
  }

  /** This Mac's processes, each with its state and its whole command line; `parents`: its parent's pid after its own. */
  async processes(parents = false): Promise<string> {
    const columns = parents ? 'pid=,ppid=,stat=,command=' : 'pid=,stat=,command=';
    const { stdout } = await run('/bin/ps', ['-axww', '-o', columns], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  }

  /**
   * What people call each kind of device: an id says less, and these do not change as a Mac runs, so a process asks
   * once for each Xcode, where each device object asked again as a hub's window opened, 160 ms of its switch.
   */
  typeNames() {
    const ask = () =>
      this.exec(['list', 'devicetypes', '-j']).then((out) => {
        const { devicetypes } = JSON.parse(out) as {
          devicetypes: { name: string; identifier: string }[];
        };
        return new Map(devicetypes.map((t) => [t.identifier, t.name]));
      });
    // a stand-in's answer is its own
    if (this.exec !== Simctl.prototype.exec) return (this.names ??= ask());
    const key = this.env.DEVELOPER_DIR ?? '';
    let names = typeNamesOf.get(key);
    if (!names) {
      names = ask();
      typeNamesOf.set(key, names);
      // a failure is never kept
      names.catch(() => {
        if (typeNamesOf.get(key) === names) typeNamesOf.delete(key);
      });
    }
    return names;
  }

  private names: Promise<Map<string, string>> | undefined;

  async exec(args: string[], timeoutMs = 60_000, env?: NodeJS.ProcessEnv): Promise<string> {
    const command = must(args[0], 'a simctl command');
    try {
      const all = { ...this.env, ...env };
      const signal = callSignal();
      const { stdout } = await run(...xcodeTool('simctl', args, all), {
        timeout: timeoutMs,
        maxBuffer: 64 * 1024 * 1024,
        env: all,
        ...(signal && { signal }),
      });
      return stdout;
    } catch (e) {
      const err = e as { stderr?: string; message: string; killed?: boolean; name?: string };
      if (err.name === 'AbortError') throw cancelled(`simctl ${command}`);
      if (err.killed)
        throw new DeviceError('TIMEOUT', `simctl ${command} took over ${timeoutMs} ms`);
      const msg = simctlSaid(err.stderr || err.message);
      // Xcode that cannot answer fails every simulator alike: said as that, with what to do
      const unready = xcodeNotReady(err.stderr || err.message);
      if (unready) throw unready;
      throw new DeviceError(
        /Invalid device|not found/i.test(msg) ? 'NOT_FOUND' : 'INTERNAL',
        `simctl ${command}: ${msg}`,
      );
    }
  }

  /** This Mac's simulators, asked of the tool only where its last answer may have changed (sim-list.ts). */
  list(): Promise<Simulator[]> {
    // a stand-in's answer is its own
    if (this.exec !== Simctl.prototype.exec) return this.listNow();
    return heldList(this.env.DEVELOPER_DIR ?? '', () => this.listNow());
  }

  /** The tool's answer now: a wait for a state reads this. */
  async listNow(): Promise<Simulator[]> {
    const j = JSON.parse(await this.exec(['list', '-j', 'devices'])) as {
      devices: Record<
        string,
        {
          udid: string;
          name: string;
          state: string;
          deviceTypeIdentifier?: string;
          isAvailable?: boolean;
        }[]
      >;
    };
    return Object.entries(j.devices).flatMap(([runtime, ds]) =>
      ds
        .filter((d) => d.isAvailable !== false)
        .map((d) => ({
          udid: d.udid,
          name: d.name,
          state: d.state,
          runtime,
          ...(d.deviceTypeIdentifier && { deviceType: d.deviceTypeIdentifier }),
        })),
    );
  }

  /** The newest runtime that takes this model; a refusal names the models there are. */
  async runtimeFor(model: string) {
    const { runtimes } = JSON.parse(await this.exec(['list', '-j', 'runtimes'])) as {
      runtimes: Runtime[];
    };
    const runtime = newestRuntimeOf(runtimes, model);
    if (!runtime) {
      const names = new Set(runtimes.flatMap((r) => r.supportedDeviceTypes?.map((t) => t.name)));
      throw new DeviceError(
        'NOT_FOUND',
        `no runtime on this Mac runs a ${model}`,
        `models here: ${[...names].filter(Boolean).slice(0, 30).join(', ')}`,
      );
    }
    return runtime.identifier;
  }

  async state(udid: string): Promise<string | undefined> {
    return (await this.listNow()).find((d) => d.udid === assertUdid(udid))?.state;
  }

  /** Boots and waits until the simulator has finished booting. */
  async boot(udid: string) {
    if ((await this.state(udid)) !== 'Booted')
      // a runner still alive on it may boot it first
      await this.exec(['boot', assertUdid(udid)], 120_000).catch((e: unknown) => {
        if (!(e instanceof DeviceError && /current state: Booted/i.test(e.message))) throw e;
      });
    await this.exec(['bootstatus', udid, '-b'], 300_000);
  }

  /**
   * Shuts down, asked once, and waits while the list says it is still going down. One asked again whenever it read
   * booted after its request took was booted by another, as Start pressed just after Stop, and shut down each time it
   * came up, for 3 minutes. What booted one again by itself was its runner, which `Simulators.shutdown` ends first.
   */
  async shutdown(udid: string) {
    if ((await this.state(udid)) === 'Shutdown') return;
    await this.exec(['shutdown', assertUdid(udid)], 120_000).catch((e: unknown) => {
      if (!(e instanceof DeviceError && /current state: Shutdown/i.test(e.message))) throw e;
    });
    const end = Date.now() + 60_000;
    while ((await this.state(udid)) === 'Shutting Down')
      if (Date.now() > end)
        throw new DeviceError('TIMEOUT', `simulator ${udid} did not finish shutting down`);
      else await sleep(1_000);
  }

  install(udid: string, appPath: string) {
    return this.exec(['install', assertUdid(udid), appPath], 300_000);
  }
  /** The simulator's clipboard, read from the Mac: refused where the Mac's own is synced there (`syncsToMac`). */
  async pbpaste(udid: string) {
    const id = assertUdid(udid);
    await refuseWhereSynced('read');
    return this.exec(['pbpaste', id]);
  }

  /** Puts `text` on the simulator's clipboard, from the Mac: refused where it would be synced to the Mac's. */
  async pbcopy(udid: string, text: string) {
    const id = assertUdid(udid);
    await refuseWhereSynced('write');
    return new Promise<void>((resolve, reject) => {
      const p = spawn(...xcodeTool('simctl', ['pbcopy', id], this.env), {
        env: this.env,
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      p.on('error', reject);
      p.on('close', (code) =>
        code === 0
          ? resolve()
          : reject(new DeviceError('INTERNAL', `simctl pbcopy exited with ${String(code)}`)),
      );
      p.stdin.end(text);
    });
  }

  /**
   * Starts the app (`vars` go into its environment), or brings it forward as it is when it runs. `stopped`: it waits
   * before its first instruction, as for a debugger.
   */
  launch(udid: string, bundle: string, vars: Record<string, string> = {}, stopped = false) {
    return this.start(stopped ? ['--wait-for-debugger'] : [], udid, bundle, { env: vars });
  }

  /** Starts the app afresh, a running one stopped first, with `own` on top of what it is held with. */
  restart(udid: string, bundle: string, own: LaunchOptions = {}) {
    return this.start(['--terminate-running-process'], udid, bundle, own);
  }

  /** Every launch of an app this tool makes, with what it is held with (`heldLaunch`). */
  private async start(flags: string[], udid: string, bundle: string, own: LaunchOptions) {
    const { args, env } = heldLaunch(assertUdid(udid), assertBundle(bundle), own);
    const child = Object.entries(env).map(([k, v]): [string, string] => [`SIMCTL_CHILD_${k}`, v]);
    const launch = () =>
      this.exec(['launch', ...flags, udid, bundle, ...args], 60_000, {
        ...this.env,
        ...Object.fromEntries(child),
      });
    try {
      return await launch();
    } catch (e) {
      // as the app has only just crashed, the simulator may still name the process that went: nothing was started
      if (!(e instanceof DeviceError && e.message.includes('did not return a process handle')))
        throw e;
      await sleep(LAUNCH_AGAIN_MS);
      return launch();
    }
  }
  async terminate(udid: string, bundle: string) {
    await this.exec(['terminate', assertUdid(udid), assertBundle(bundle)], 60_000).catch(
      (e: unknown) => {
        // not running is not an error
        if (!(
          e instanceof DeviceError && /found nothing to terminate|not running/i.test(e.message)
        ))
          throw e;
      },
    );
  }
  openUrl(udid: string, url: string) {
    return this.exec(['openurl', assertUdid(udid), url], 60_000).catch((e: unknown) => {
      if (!(
        e instanceof DeviceError &&
        e.message.includes('LSApplicationWorkspaceErrorDomain error 115')
      ))
        throw e;
      throw new DeviceError('NOT_FOUND', `no app on this simulator opens ${schemeOf(url)}://`);
    });
  }
  setLocation(udid: string, lat: number, lon: number) {
    return this.exec(['location', assertUdid(udid), 'set', `${lat},${lon}`]);
  }
  /** grant, revoke or reset a privacy service (location, photos, …) for an app. */
  privacy(udid: string, action: 'grant' | 'revoke' | 'reset', service: string, bundle: string) {
    return this.exec(['privacy', assertUdid(udid), action, service, assertBundle(bundle)]);
  }
  /** An app's folder on this Mac, kept while it stands: a reinstall puts the app in a new one and removes the old. */
  async appContainer(udid: string, bundle: string): Promise<string> {
    const key = `${udid} ${bundle}`;
    const known = this.containers.get(key);
    if (known && existsSync(known)) return known;
    const found = (
      await this.exec(['get_app_container', assertUdid(udid), assertBundle(bundle)])
    ).trim();
    this.containers.set(key, found);
    return found;
  }
  private readonly containers = new Map<string, string>();
}
