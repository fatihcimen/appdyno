import { existsSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  captureFolder,
  folderDetail,
  probeEntries,
  probeUnseen,
  run,
  writeControl,
  type NetworkAnswer,
  type NetworkControl,
  type NetworkDetail,
  type NetworkHandle,
  type NetworkPath,
  type NetworkSource,
  type NetworkVia,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { probeHead } from './probe.js';
import { HeldLaunches, NETWORK_PROBE } from './sim-held.js';
import { helperBinary } from './simhelper.js';
import { assertBundle, type Simctl } from './simctl.js';

/** The network probe's name among what an app's launches carry. */
const PROBE = NETWORK_PROBE;

/**
 * The probe's log: none yet, in the capture's folder, is no request yet. A folder gone or a log that cannot be read is
 * refused, as a list read as empty would pass what no one checked.
 */
const logOf = (h: NetworkHandle) =>
  readFile(String(h.log), 'utf8').catch((e: unknown) => {
    const dir = dirname(String(h.log));
    const gone = (e as NodeJS.ErrnoException).code === 'ENOENT';
    if (gone && existsSync(dir)) return '';
    throw new DeviceError(
      'NOT_FOUND',
      gone ? `the capture's folder is gone: ${dir}` : (e as Error).message,
    );
  });

/** The Mac's HTTP proxy as `host:port`, or `none`: what a simulator's apps go through. */
export async function macProxy(): Promise<string> {
  const { stdout } = await run('scutil', ['--proxy']);
  const word = (k: string) => new RegExp(`\\b${k} : (\\S+)`).exec(stdout)?.[1];
  return word('HTTPEnable') === '1'
    ? `${String(word('HTTPProxy'))}:${String(word('HTTPPort'))}`
    : 'none';
}

/**
 * An app on a simulator with the probe in it (`ios/SimHelper/NetProbe.m`), which logs to a file here; held in each launch
 * this tool makes of it while the capture runs.
 */
export class SimulatorNetwork implements NetworkSource {
  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
    private readonly holds = new HeldLaunches(udid),
  ) {}

  paths(): Promise<NetworkPath[]> {
    return Promise.resolve([
      {
        via: 'probe',
        sees: "the URLSession requests of the app, restarted with the probe: method, URL, status, time, size; headers and text bodies with bodies; with mock its rules answer, fail, delay or send elsewhere what they take, and throttle slows them; a stream of server-sent events by each event as it comes, and a WebSocket task by the messages the app sends and receives on it, which rules and throttle do not reach. Not background sessions, WKWebView or Network.framework: read says how many of these the app made. While it is in, the app's own check of a server's certificate (pinning) and its answers to a login or client-certificate challenge are not asked: a server the app would refuse is let through, and one that asks the app for a certificate fails",
      },
      { via: 'packets', refused: 'a simulator has no packet trace of its own' },
      { via: 'bytes', refused: "a simulator's traffic is the Mac's: no count per app" },
    ]);
  }

  async start(via: NetworkVia, app: string | undefined, bodies = false): Promise<NetworkHandle> {
    if (via !== 'probe')
      throw new DeviceError(
        'UNSUPPORTED',
        `${via} is not a way of a simulator: use probe or proxy`,
      );
    if (!app) throw new DeviceError('INVALID_ARGUMENT', 'the probe goes into one app: give app');
    // the capture's own folder: its log, what the probe is told, and the bodies it keeps, all gone with it
    const { dir, log } = captureFolder();
    const handle = { via, log, dir, app };
    this.control(handle, { bodies, rules: [] });
    const lib = await helperBinary('NetProbe');
    this.holds.hold(assertBundle(app), PROBE, { lib, env: { APPDYNO_NET_DIR: dir } });
    await this.simctl.restart(this.udid, app).catch((e: unknown) => {
      this.holds.drop(app, PROBE);
      rmSync(dir, { recursive: true, force: true });
      throw e;
    });
    return handle;
  }

  control(h: NetworkHandle, control: NetworkControl) {
    writeControl(String(h.dir), control);
  }

  detail(h: NetworkHandle, id: number): Promise<NetworkDetail | undefined> {
    return folderDetail(h, id);
  }

  async read(h: NetworkHandle, bare = false): Promise<NetworkAnswer> {
    const text = await logOf(h);
    const entries = probeEntries(text);
    const unseen = probeUnseen(text);
    if (bare) return { entries, ...unseen };
    const notes = [
      ...(!entries.some((e) => !e.inFlight)
        ? ['no request has finished in the app since the probe went in']
        : []),
      ...(h.app ? [await this.outside(String(h.app), text)] : []),
    ].filter(Boolean);
    return { entries, ...(notes.length > 0 && { note: notes.join('; ') }), ...unseen };
  }

  /** What a read says where the app runs as another process than the one the probe last went into. */
  private async outside(app: string, text: string) {
    const probed = probeHead(text).pid;
    const pid = await this.simctl.pid(this.udid, app).catch(() => undefined);
    return probed !== undefined && pid !== undefined && pid !== probed
      ? `${app} runs as a process the probe is not in: its requests since are not seen`
      : undefined;
  }

  async stop(h: NetworkHandle): Promise<NetworkAnswer> {
    const answer = await this.read(h);
    // with its folder gone the probe in a running app does nothing more: no rule, no delay, no file
    if (h.dir) rmSync(String(h.dir), { recursive: true, force: true });
    else rmSync(String(h.log), { force: true });
    if (h.app) this.holds.drop(String(h.app), PROBE);
    return {
      ...answer,
      note: 'the probe stays in the app until it next starts, and does nothing more there',
    };
  }
}
