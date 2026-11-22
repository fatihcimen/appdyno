import { X509Certificate } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  captureFolder,
  DartHttp,
  folderDetail,
  probeEntries,
  probeUnseen,
  readLog,
  run,
  unreadLog,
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
import { simDartVm } from './sim-dart-vm.js';
import { assertBundle, type Simctl } from './simctl.js';

/** The network probe's name among what an app's launches carry. */
const PROBE = NETWORK_PROBE;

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
 * this tool makes of it while the capture runs. A Flutter debug build's own profile of its requests beside.
 */
export class SimulatorNetwork implements NetworkSource {
  readonly sharesMacNetwork = true;
  private readonly dart: DartHttp;

  constructor(
    private readonly simctl: Simctl,
    private readonly udid: string,
    private readonly holds = new HeldLaunches(udid),
  ) {
    this.dart = new DartHttp(simDartVm(simctl, udid));
  }

  paths(): Promise<NetworkPath[]> {
    return Promise.resolve([
      this.holds.refused
        ? { via: 'probe', refused: this.holds.refused }
        : {
            via: 'probe',
            sees: "the URLSession requests of the app, restarted with the probe: method, URL, status, time, size; headers and text bodies with bodies; with mock its rules answer, fail, delay or send elsewhere what they take, and throttle slows them; a stream of server-sent events by each event as it comes, and a WebSocket task by the messages the app sends and receives on it, which rules and throttle do not reach. Through appdyno's proxy beside it, from a server where this Mac sets no proxy of its own, its web views' requests too: HTTPS whole where the app turns App Transport Security off for web content, or once the simulator trusts the capture's CA; else each connection is refused at the proxy, goes straight, and later ones pass by host. Not background sessions or Network.framework: read says how many background sessions the app made. While it is in, the app's own check of a server's certificate (pinning) and its answers to a login or client-certificate challenge are not asked: a server the app would refuse is let through, and one that asks the app for a certificate fails",
          },
      { via: 'packets', refused: 'a simulator has no packet trace of its own' },
      { via: 'bytes', refused: "a simulator's traffic is the Mac's: no count per app" },
      this.dart.path(),
    ]);
  }

  /** Where this Mac sets no proxy of its own, which a web view would keep: the probe then sends its web views to appdyno's. */
  proxyBeside = () =>
    macProxy().then(
      (p) => p === 'none',
      () => false,
    );

  /**
   * The probe into `app`, restarted with it; with `proxy`, appdyno's proxy beside it, whose folder is the capture's own:
   * its port and its CA, as DER, go to the probe.
   */
  async start(
    via: NetworkVia,
    app: string | undefined,
    bodies = false,
    proxy?: NetworkHandle,
  ): Promise<NetworkHandle> {
    if (via === 'dart') return this.dart.start(app, bodies);
    if (this.holds.refused) throw new DeviceError('UNSUPPORTED', this.holds.refused);
    if (via !== 'probe')
      throw new DeviceError(
        'UNSUPPORTED',
        `${via} is not a way of a simulator: use probe, dart or proxy`,
      );
    if (!app) throw new DeviceError('INVALID_ARGUMENT', 'the probe goes into one app: give app');
    // the capture's own folder: its log, what the probe is told, and the bodies it keeps, all gone with it
    const { dir, log } = proxy
      ? { dir: String(proxy.dir), log: String(proxy.log) }
      : captureFolder();
    const handle = { ...proxy, via, log, dir, app };
    this.control(handle, { bodies, rules: [] });
    const lib = await helperBinary('NetProbe');
    const ca = join(dir, 'ca.der');
    if (proxy)
      writeFileSync(ca, new X509Certificate(readFileSync(String(proxy.ca))).raw, { mode: 0o600 });
    const route = proxy && { APPDYNO_NET_PROXY: String(proxy.port), APPDYNO_NET_CA: ca };
    this.holds.hold(assertBundle(app), PROBE, { lib, env: { APPDYNO_NET_DIR: dir, ...route } });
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
    return h.via === 'dart' ? this.dart.detail(h, id) : folderDetail(h, id);
  }

  detailMany(h: NetworkHandle, ids: number[]) {
    return h.via === 'dart' ? this.dart.detailMany(h, ids) : undefined;
  }

  async read(h: NetworkHandle, bare = false): Promise<NetworkAnswer> {
    if (h.via === 'dart') return this.dart.read(h);
    const text = await readLog(h);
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
    if (h.via === 'dart') return this.dart.stop(h);
    // let go of first: a log that cannot be read leaves the probe in no launch, and says why after
    if (h.app) this.holds.drop(String(h.app), PROBE);
    const answer = await this.read(h).catch(unreadLog);
    // with its folder gone the probe in a running app does nothing more: no rule, no delay, no file
    if (h.dir) rmSync(String(h.dir), { recursive: true, force: true });
    else rmSync(String(h.log), { force: true });
    return {
      ...answer,
      note: 'the probe stays in the app until it next starts, and does nothing more there',
    };
  }
}
