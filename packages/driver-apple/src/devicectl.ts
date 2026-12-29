import { DeviceError } from '@appdyno/protocol';
import { run } from '@appdyno/core';
import { devicectlReady } from './first-launch.js';
import { launchLanguage } from './manage.js';
import type { PhoneProcess } from './phone-stream-port.js';
import { xcodeEnv, xcodeTool, assertBundle, notRunning } from './simctl.js';

/** An app's own arguments: what starts with a dash is the app's, not this tool's. */
const andArgs = (args: string[]) => (args.length > 0 ? ['--', ...args] : []);

/** How long an app told to stop has to go. */
const STOP_MS = 5_000;

const PHONE_UDID = /^[0-9A-F]{8}-[0-9A-F]{16}$|^[0-9a-f]{40}$/;

export const assertPhoneUdid = (u: string) => {
  if (!PHONE_UDID.test(u)) throw new DeviceError('INVALID_ARGUMENT', `not an iPhone UDID: ${u}`);
  return u;
};

type PhoneApp = {
  bundleIdentifier?: string;
  version?: string;
  bundleVersion?: string;
  url?: string;
  builtByDeveloper?: boolean;
};

/**
 * What the Mac knows of a paired phone, with no word to the phone: devicectl's `properties`, which its JSON version 5
 * (Xcode 27) brings, and the keys that version deprecates for it, which are all Xcode 26 gives.
 */
export type ListedPhone = {
  properties?: {
    hardware?: { udid?: string; marketingName?: string };
    connection?: { pairingState?: string };
    // a case with its values: `{ "enabled": { "mode": 1 } }`
    state?: { developerModeStatus?: Record<string, unknown> };
    software?: { osVersionNumber?: { stringValue?: string } };
  };
  hardwareProperties?: { udid?: string; marketingName?: string };
  connectionProperties?: { pairingState?: string };
  deviceProperties?: { developerModeStatus?: string; osVersionNumber?: string };
};

/** A phone's facts from devicectl's JSON, by `properties` where it has them. */
export function phoneFacts(d: ListedPhone) {
  const p = d.properties;
  const mode = p?.state?.developerModeStatus;
  return {
    udid: p?.hardware?.udid ?? d.hardwareProperties?.udid,
    marketingName: p?.hardware?.marketingName ?? d.hardwareProperties?.marketingName,
    pairingState: p?.connection?.pairingState ?? d.connectionProperties?.pairingState,
    developerModeStatus: (mode && Object.keys(mode)[0]) ?? d.deviceProperties?.developerModeStatus,
    osVersion: p?.software?.osVersionNumber?.stringValue ?? d.deviceProperties?.osVersionNumber,
  };
}

/** Of a phone's processes, those of the app at that URL: its own, not an extension inside its bundle (Settings has some). */
export function appProcesses(procs: PhoneProcess[], url: string): number[] {
  const base = url.endsWith('/') ? url : `${url}/`;
  return procs
    .filter((x) => x.executable?.startsWith(base) && !x.executable.slice(base.length).includes('/'))
    .map((x) => x.processIdentifier);
}

/** The process a launch started or brought forward, by its JSON. */
export function launched(j: Record<string, unknown>): PhoneProcess | undefined {
  const p = (j.result as { process?: PhoneProcess } | undefined)?.process;
  return typeof p?.processIdentifier === 'number' ? p : undefined;
}

/** Xcode's device tool, its JSON result: what it refuses with, its own words; one that takes too long, `TIMEOUT`. */
export async function devicectlJson(
  args: string[],
  timeoutMs = 60_000,
): Promise<Record<string, unknown>> {
  const env = xcodeEnv();
  await devicectlReady(env);
  try {
    const { stdout } = await run(
      ...xcodeTool('devicectl', ['--json-output', '-', '--quiet', ...args], env),
      { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env },
    );
    return JSON.parse(stdout) as Record<string, unknown>;
  } catch (e) {
    throw failed(e, args, timeoutMs);
  }
}

/** What a devicectl run failed with, by the words of its JSON, else of its error stream. */
function failed(e: unknown, args: string[], timeoutMs: number) {
  const err = e as { stdout?: string; stderr?: string; message: string; killed?: boolean };
  const asked = `devicectl ${args.slice(0, 3).join(' ')}`;
  if (err.killed) return new DeviceError('TIMEOUT', `${asked} took over ${timeoutMs} ms`);
  const detail = (() => {
    try {
      const j = JSON.parse(err.stdout ?? '') as {
        error?: { userInfo?: { NSLocalizedDescription?: { string?: string } } };
      };
      return j.error?.userInfo?.NSLocalizedDescription?.string;
    } catch {
      return undefined;
    }
  })();
  return new DeviceError(
    'INTERNAL',
    `${asked}: ${(detail ?? err.stderr ?? err.message).trim().slice(0, 300)}`,
  );
}

/** Xcode's device tool for one phone; JSON results. */
export class Devicectl {
  /**
   * Told right before this tool ends an app, or puts another build in its place: what follows its log lets go of it.
   * iOS 27's log service now and then stayed stuck after an app ended under a follow, a core busy until the phone was
   * started anew: with five follows at once within 50 ends, and in none of 298 with the follows let go first.
   */
  ending?: (bundle: string) => void;

  constructor(readonly udid: string) {
    assertPhoneUdid(udid);
  }

  json(args: string[], timeoutMs = 60_000) {
    return devicectlJson(args, timeoutMs);
  }

  /** The installed app with this bundle id (version, build, path), if any. */
  async app(bundle: string): Promise<PhoneApp | undefined> {
    // system apps (Settings, Safari) are listed only with --include-all-apps
    const j = await this.json([
      'device',
      'info',
      'apps',
      '--device',
      this.udid,
      '--include-all-apps',
      '--bundle-id',
      assertBundle(bundle),
    ]);
    const apps = ((j.result as { apps?: PhoneApp[] } | undefined)?.apps ?? []).filter(
      (a) => a.bundleIdentifier === bundle,
    );
    return apps[0];
  }

  async install(appPath: string) {
    await this.json(['device', 'install', 'app', '--device', this.udid, appPath], 600_000);
  }

  /**
   * Starts the app (`env` goes into its environment), or brings it forward as it is; with `url`, hands
   * the link to it (its state kept).
   */
  async launch(bundle: string, url?: string, env?: Record<string, string>, stopped = false) {
    return this.json([
      'device',
      'process',
      'launch',
      '--device',
      this.udid,
      ...(url ? ['--payload-url', url] : []),
      ...(env ? ['--environment-variables', JSON.stringify(env)] : []),
      // for an app that is not running: one that is, it ends and starts again
      ...(stopped ? ['--start-stopped'] : []),
      assertBundle(bundle),
      ...andArgs(launchLanguage(this.udid, bundle)),
    ]);
  }

  /** Lets a process launched stopped run. */
  async resume(pid: number) {
    await this.json(['device', 'process', 'resume', '--device', this.udid, '--pid', String(pid)]);
  }

  /** The phone's name as people know it. */
  async marketingName() {
    const r = await this.json(['device', 'info', 'details', '--device', this.udid]);
    return phoneFacts(r.result ?? r).marketingName;
  }

  /** This phone as the Mac lists it. */
  async listed(): Promise<ListedPhone | undefined> {
    const j = await this.json(['list', 'devices']);
    const all = (j.result as { devices?: ListedPhone[] } | undefined)?.devices ?? [];
    return all.find((d) => phoneFacts(d).udid === this.udid);
  }

  /** The text on the phone's pasteboard, '' with none. */
  async readPasteboard(timeoutMs?: number) {
    const stdout = await this.pasteboard('paste', undefined, timeoutMs);
    // with no text there, the tool says so on the same stream
    return stdout.startsWith('No text content') ? '' : stdout;
  }

  async writePasteboard(text: string, timeoutMs?: number) {
    await this.pasteboard('copy', text, timeoutMs);
  }

  private async pasteboard(action: 'copy' | 'paste', text?: string, timeoutMs = 60_000) {
    const env = xcodeEnv();
    await devicectlReady(env);
    const args = ['device', 'pasteboard', action, '--device', this.udid];
    const running = run(...xcodeTool('devicectl', args, env), { env, timeout: timeoutMs });
    // one that ended before it read its text says why by its own end
    running.child.stdin?.on('error', () => undefined);
    if (text !== undefined) running.child.stdin?.end(text);
    const { stdout } = await running.catch((e: unknown) => {
      throw failed(e, args, timeoutMs);
    });
    return stdout;
  }

  /**
   * Asks for the phone's developer services, which wakes them: Xcode 27.2's trace tool listed a connected phone offline,
   * and waited 30 s for it to boot, until this was asked.
   */
  async wakeDeveloperServices() {
    await this.json(['device', 'info', 'ddiServices', '--device', this.udid]);
  }

  /** Whether the phone wants its passcode now. */
  async lockState() {
    return { passcodeRequired: (await this.passcodeWanted()) === true };
  }

  /** Whether the phone wants its passcode now, in so many words: undefined where `devicectl` says neither. */
  async passcodeWanted() {
    const r = await this.json(['device', 'info', 'lockState', '--device', this.udid]);
    const said = ((r.result ?? r) as { passcodeRequired?: unknown }).passcodeRequired;
    return typeof said === 'boolean' ? said : undefined;
  }

  /** The phone's simulated position (Xcode's location simulation; it stays until cleared). */
  async setLocation(lat: number, lon: number) {
    await this.json([
      'device',
      'simulate',
      'location',
      'coordinate',
      '--device',
      this.udid,
      '--latitude',
      String(lat),
      '--longitude',
      String(lon),
    ]);
  }

  async clearLocation() {
    await this.json(['device', 'simulate', 'location', 'clear', '--device', this.udid]);
  }

  /** Process ids of the running app. */
  async pids(bundle: string): Promise<number[]> {
    const app = await this.app(bundle);
    if (!app?.url) return [];
    const j = await this.json(['device', 'info', 'processes', '--device', this.udid]);
    const procs =
      (j.result as { runningProcesses?: PhoneProcess[] } | undefined)?.runningProcesses ?? [];
    return appProcesses(procs, app.url);
  }

  /** The newest process of the app (right after a relaunch the old one may still be listed). */
  async pid(bundle: string): Promise<number> {
    const pid = Math.max(0, ...(await this.pids(bundle)));
    if (!pid) throw notRunning(bundle);
    return pid;
  }

  /** A memory warning to the process, as the system sends one when memory runs short. */
  async sendMemoryWarning(pid: number) {
    await this.json([
      'device',
      'process',
      'sendMemoryWarning',
      '--device',
      this.udid,
      '--pid',
      String(pid),
    ]);
  }

  /** The process ended by SIGKILL, which it cannot catch, as the system ends one in the background. */
  async kill(pid: number) {
    const args = ['device', 'process', 'terminate', '--device', this.udid, '--pid', String(pid)];
    await this.json([...args, '--kill']);
  }

  /**
   * Stops the app and waits until it is gone: a launch right after must not bring the dying one forward. Refused where
   * it still runs, with what the tool said of it: its data is replaced next, and a cold start timed, as if it had ended.
   */
  async terminate(bundle: string) {
    const pids = await this.pids(bundle);
    if (pids.length > 0) this.ending?.(bundle);
    let why: unknown;
    const kept = (e: unknown) => void (why = e);
    for (const pid of pids)
      await this.json([
        'device',
        'process',
        'terminate',
        '--device',
        this.udid,
        '--pid',
        String(pid),
      ]).catch(kept);
    const end = Date.now() + STOP_MS;
    while (pids.length > 0) {
      // a look that failed saw nothing: it is no word of the app being gone
      const left = await this.pids(bundle).catch(kept);
      if (left && !left.some((p) => pids.includes(p))) return;
      if (Date.now() >= end)
        throw new DeviceError(
          'INTERNAL',
          `${bundle} still runs${why instanceof Error ? `: ${why.message}` : ` ${STOP_MS / 1_000} s after it was told to stop`}`,
          'close it on the iPhone, then ask again',
        );
    }
  }
}
