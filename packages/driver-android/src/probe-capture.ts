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

/** What the probe sees, and what not: `paths` says it, and the docs. */
export const PROBE_SEES =
  "the requests of a debuggable build, restarted with the probe, which holds its start 0.1 to 0.2 s on an emulator, 0.3 s on a phone: each client that asks the system's proxy (HttpURLConnection, OkHttp, their WebSockets and streams), through appdyno's proxy by the device's reverse port, no device setting changed; bodies, mock and throttle as a simulator's. HTTPS whole but for a host the app's network security config gives trust of its own; a pin in the app's code (OkHttp's CertificatePinner) fails its request, never sent, and the host is listed with why. The app speaks HTTP/1.1 to the proxy; servers see this Mac's address. Not a release build (via proxy). Not tried: clients that name their own proxy or none, and Flutter's dart:io (unseen); gRPC and Cronet (may fail without HTTP/2)";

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
      await this.adb.run(['-s', this.serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);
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
      await this.adb
        .run(['-s', this.serial, 'reverse', '--remove', `tcp:${String(p.port)}`])
        .catch(() => undefined);
    });
  }

  /** The requests; with notes, whether any has ended, and whether the app runs as a process the probe is not in. */
  async read(h: NetworkHandle, bare = false): Promise<NetworkAnswer> {
    const entries = probeEntries(await readLog(h));
    if (bare) return { entries };
    const app = assertPkg(String(h.app));
    const now = Number((await this.sh(`pidof ${shq(app)}`)).trim().split(/\s+/)[0]) || undefined;
    const pid = probed.read(this.serial)?.pid;
    const notes = [
      ...(entries.some((e) => !e.inFlight)
        ? []
        : ['no request has finished in the app since the probe went in']),
      ...(pid && now && now !== pid
        ? [`${app} runs as a process the probe is not in: its requests since are not seen`]
        : []),
    ];
    return { entries, ...(notes.length > 0 && { note: notes.join('; ') }) };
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
