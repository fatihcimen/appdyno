import { rmSync } from 'node:fs';
import { basename } from 'node:path';
import {
  inCall,
  probeEntries,
  readLog,
  unreadLog,
  type NetworkAnswer,
  type NetworkHandle,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { assertPkg, shq, type Adb } from './adb.js';
import {
  PROBE_SDK,
  probed,
  stageProbe,
  startProbed,
  unstageProbe,
  type Probed,
} from './net-probe.js';
import { leadAgain, leadPort, unleadPort } from './reverse.js';

/** What the probe sees, and what not: `paths` says it, and the docs. */
export const PROBE_SEES =
  "the requests of a debuggable build, restarted with the probe: each client that asks the system's proxy (HttpURLConnection, OkHttp, their WebSockets and streams), through appdyno's proxy, no device setting changed; bodies, mock and throttle. HTTPS whole but for a host the app's network security config trusts apart; a pinned request fails, unsent, and says why. Not a release build (via proxy), nor Flutter's dart:io";

/** Why a device takes no probe, if it does not. */
export const probeRefusal = (sdk: number) =>
  sdk < PROBE_SDK ? `the probe needs Android 14; this is SDK ${sdk}` : undefined;

/**
 * A capture by the probe in an Android app: it sends the app's requests to appdyno's proxy, whose folder this reads as
 * a simulator's probe's is read.
 */
export class ProbeCapture {
  constructor(
    private readonly adb: Adb,
    private readonly serial: string,
    private readonly sdk: () => Promise<number>,
  ) {}

  private sh = (c: string) => this.adb.exec(this.serial, c);

  /**
   * The probe in `app`, restarted with it: a file in the app that keeps it on, the proxy's port reversed to this Mac's,
   * and a launch under its debugger. Each launch of the app by this tool puts it in again until the capture stops. What
   * the start changed is taken back where it fails.
   */
  async start(app: string, proxy: NetworkHandle | undefined): Promise<NetworkHandle> {
    const { port, ca, dir } = proxy ?? {};
    if (typeof port !== 'number' || typeof ca !== 'string' || typeof dir !== 'string')
      throw new DeviceError('INVALID_ARGUMENT', "the probe sends to appdyno's proxy: give it one");
    const refused = probeRefusal(await this.sdk());
    if (refused) throw new DeviceError('UNSUPPORTED', refused);
    const marker = await stageProbe(this.adb, this.serial, app, basename(dir));
    const p: Probed = { app, port, ca, marker };
    try {
      await leadPort(this.adb, this.serial, port);
      probed.write(this.serial, p);
      probed.write(this.serial, { ...p, pid: await startProbed(this.adb, this.serial, p) });
    } catch (e) {
      await this.takeBack(p);
      throw e;
    }
    return { ...proxy, via: 'probe', app, marker };
  }

  /** The probe's file, its port and its hold taken back, each where it is there: a dead session's sweep does this too. */
  private takeBack(p: Probed) {
    if (probed.read(this.serial)?.marker === p.marker) probed.remove(this.serial);
    // outside the call: a start its client cancelled leaves nothing on the device either
    return inCall({}, async () => {
      await unstageProbe(this.adb, this.serial, p).catch(() => undefined);
      await unleadPort(this.adb, this.serial, p.port);
    });
  }

  /**
   * The requests; with notes, whether any has ended, whether the app runs as a process the probe is not in, and whether
   * its way to the proxy was lost, which is made again.
   */
  async read(h: NetworkHandle, bare = false): Promise<NetworkAnswer> {
    const entries = probeEntries(await readLog(h));
    if (bare) return { entries };
    const app = assertPkg(String(h.app));
    const now = Number((await this.sh(`pidof ${shq(app)}`)).trim().split(/\s+/)[0]) || undefined;
    const pid = probed.read(this.serial)?.pid;
    const lacks =
      pid && now && now !== pid
        ? `${app} runs as a process the probe is not in: its requests since are not seen`
        : undefined;
    const lost = await leadAgain(this.adb, this.serial, Number(h.port));
    const notes = [
      ...(entries.some((e) => !e.inFlight)
        ? []
        : ['no request has finished in the app since the probe went in']),
      ...(lacks ? [lacks] : []),
      ...(lost ? [lost] : []),
    ];
    return {
      entries,
      ...(notes.length > 0 && { note: notes.join('; ') }),
      ...(lacks && { lacks }),
      ...(lost && { lost }),
    };
  }

  /**
   * What it saw; its file, port and folder gone, so the probe left in a running app does nothing more. A log that
   * cannot be read takes back no less, and the answer says why.
   */
  async stop(h: NetworkHandle): Promise<NetworkAnswer> {
    // read before its port goes, as a request that goes with it would read as failed
    const answer = await this.read(h, true).catch(unreadLog);
    await this.takeBack({
      app: String(h.app),
      port: Number(h.port),
      ca: String(h.ca),
      marker: String(h.marker),
    });
    rmSync(String(h.dir), { recursive: true, force: true });
    return {
      ...answer,
      note: 'the probe stays in the app until it next starts, and does nothing more there',
    };
  }
}
