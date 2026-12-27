import { phoneCrashes } from './crashes.js';
import { loadPhoneStream, PhoneMirror } from './mirror-phone.js';
import { PhoneEvents } from './phone-events.js';
import { PhoneApps, PhoneSettings, SAFARI, webLink } from './phone-manage.js';
import { PhoneLogs } from './phone-logs.js';
import type { PhoneBuild } from './phone-apns.js';
import { existsSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DeviceError, LOCKED_HINT, type Point } from '@appdyno/protocol';
import {
  leavingAfter,
  sleep,
  stateDir,
  swipePath,
  TIMEOUTS,
  type ScreenRecorder,
  type SystemSwipe,
  type TreeOptions,
  must,
  noteInAnswer,
  noteOnDevice,
} from '@appdyno/core';
import { IosDevice } from './device.js';
import { phoneDebug } from './debug.js';
import type { IosDeviceOps } from './device-ops.js';
import { phoneRecorder } from './record.js';
import { type RunnerTransport, IosRunnerLauncher } from './runner.js';
import { BUILD_LINE, iosProducts, rebuildHint } from './runner-build.js';
import { PHONE_CONTROLS } from './mirror-press.js';
import { PhoneInspector } from './phone-inspector.js';
import { PhoneLifecycle } from './phone-lifecycle.js';
import { PHONE_LINKS } from './settings-pages.js';
import { PhoneLive } from './phone-live.js';
import { phoneReadiness, runnerProfile } from './phone-ready.js';
import { signedRunner, type GivenSigning, phoneXctestrun } from './signing.js';
import { findPhoneSigning, RENEW_MS, type FoundSigning } from './signing-find.js';
import { phoneRunner } from './teams.js';
import { TRUST_HINT } from './runner-start.js';
import { assertBundle } from './simctl.js';
import { IosPhonePerf } from './phone-perf.js';
import { phoneRecorded, typeOnPhone } from './phone-passcode.js';
import { PhoneTraceNetwork } from './phone-network.js';
import { connectPort, listDevices } from './usbmux.js';
import { pairedPhones } from './wifi-paired.js';
import { Devicectl } from './devicectl.js';
import { careful, handsOf, type SettingsHands } from './settings-app.js';
import { LOCK_GOES_MS, LOCK_OPENED, LOCK_PRESSES, onLock, SETTINGS } from './phone-lock.js';

/** The runner built for phones (unsigned; signed for the profile at first use): built once when missing. */
export async function phoneRunnerApp(build = true): Promise<string> {
  const dir = await iosProducts('device', build);
  const app = dir && join(dir, 'Debug-iphoneos/Runner-Runner.app');
  if (!app || !existsSync(app))
    throw new DeviceError(
      'UNSUPPORTED',
      'the iPhone runner is not built',
      `build it: ${BUILD_LINE.device}`,
    );
  return app;
}

const TEXT_FIELDS = new Set(['TextField', 'SecureTextField', 'TextView', 'SearchField']);

const signedRunners = new Map<string, ReturnType<typeof signedRunner>>();

/** A phone: the runner signed for the profile, a port on the phone, reached over USB. */
function phoneTransport(udid: string, given?: GivenSigning) {
  const cache = join(stateDir(), 'ios-phone');
  // found once per open, and again where its profile has under a day left: a server outlives a profile
  let signing: FoundSigning | undefined;
  const find = async () => {
    if (
      signing?.profile &&
      !(signing.expires && Date.parse(signing.expires) < Date.now() + RENEW_MS)
    )
      return signing;
    try {
      signing = await findPhoneSigning(udid, { ...(given && { given }) });
    } catch (e) {
      // kept only in words of ours: a command's own would carry its arguments
      const failed =
        e instanceof DeviceError ? e.message : "the runner's signing could not be found";
      phoneRunner.update(udid, (was) => was && { ...was, failed });
      throw e;
    }
    if (signing.said) noteOnDevice(udid, signing.said);
    return signing;
  };
  const signed = async () => {
    const current = await find();
    const profile = must(current.profile, "the runner's profile");
    const app = await phoneRunnerApp();
    // the signed runner is looked up once per runner build and profile in this process (a reconnect
    // does not ask the keychain again)
    const key = [join(app, 'PlugIns/Runner.xctest/Runner'), profile]
      .map((f) => `${f}@${statSync(f).mtimeMs}`)
      .join(':');
    let result = signedRunners.get(key);
    if (!result) {
      result = signedRunner(app, { ...current, profile }, cache);
      signedRunners.set(key, result);
      result.catch(() => signedRunners.delete(key));
    }
    return {
      ...(await result),
      ...(current.team && { team: current.team }),
      ...(current.said && { said: current.said }),
      ...(current.failed && { failed: current.failed }),
    };
  };
  return {
    signed,
    async build() {
      const r = await signed();
      const xctestrun = join(stateDir(), `ios-${udid}.xctestrun`);
      await mkdir(stateDir(), { recursive: true, mode: 0o700 });
      await writeFile(xctestrun, phoneXctestrun(r.app, r.appId), { mode: 0o600 });
      return { xctestrun, sha256: r.key };
    },
    rebuild: () => rebuildHint('device'),
    port: () => Promise.resolve(20_000 + Math.floor(Math.random() * 20_000)),
    open: async (port) =>
      (await wifiOnly(udid))
        ? must(await loadPhoneStream(), 'the phone stream').portOnWifi(udid, port)
        : connectPort(udid, port),
    tunnels: () => pairedPhones().includes(udid),
  } satisfies RunnerTransport & { signed: unknown };
}

/** A phone paired for Wi-Fi with no cable, whose stream is in this build: the network is what reaches it. */
const wifiOnly = async (udid: string) => (await loadPhoneStream())?.onWifi(udid) ?? false;

function phoneOps(
  udid: string,
  ctl: Devicectl,
  logs: PhoneLogs,
  builds: Map<string, PhoneBuild>,
): IosDeviceOps {
  return {
    up: async () =>
      (await listDevices()).some(
        (d) => d.connection === 'USB' && d.serial.replace(/-/g, '') === udid.replace(/-/g, ''),
      ) || wifiOnly(udid),
    // the app's log is followed from its launch
    launch: (b) => logs.launch(b),
    terminate: (b) => ctl.terminate(b),
    openUrl: async (url, b) => {
      // a web link with no app named goes to Safari, as a simulator's does
      if (!b && webLink(url)) {
        await ctl.launch(SAFARI, url);
        noteInAnswer('opened in Safari: no app was named for the link');
        return;
      }
      if (!b)
        throw new DeviceError(
          'UNSUPPORTED',
          'on an iPhone or iPad a link is opened in a named app',
          'select the app first',
        );
      await ctl.launch(b, url);
    },
    setLocation: (lat, lon) => ctl.setLocation(lat, lon),
    clearLocation: () => ctl.clearLocation(),
    linkPrompt: false,
    settingsLinks: PHONE_LINKS,
    openSettings: async (link) => {
      await ctl.launch(SETTINGS, link);
    },
    logs: (q) => logs.read(q),
    crashes: (q) => phoneCrashes(ctl, q, builds.get(q.app)?.extensions),
    name: `iPhone ${udid}`,
    pid: (b) => ctl.pid(b),
    debug: phoneDebug(ctl, udid),
  };
}

/**
 * A real iPhone over USB: the runner signed for the development profile and installed when the phone
 * has another build under that id (another tool's runner, an older one); apps and links via devicectl.
 */
export class IosPhoneDevice extends IosDevice {
  readonly virtual = false;
  readonly mirror: PhoneMirror;
  private readonly transport: ReturnType<typeof phoneTransport>;
  readonly ctl: Devicectl;
  override async hardware() {
    const model = await this.ctl.marketingName().catch(() => undefined);
    return { ...(await super.hardware()), controls: PHONE_CONTROLS, ...(model && { model }) };
  }
  /** What Instruments and XCTest can read from a phone: what they cannot says why. */
  readonly measure: IosPhonePerf = new IosPhonePerf(this);

  constructor(serial: string, signing?: GivenSigning) {
    const transport = phoneTransport(serial, signing);
    const ctl = new Devicectl(serial);
    const logs = new PhoneLogs(ctl);
    const builds = new Map<string, PhoneBuild>();
    super(serial, phoneOps(serial, ctl, logs, builds), new IosRunnerLauncher(serial, transport));
    this.transport = transport;
    this.ctl = ctl;
    this.logKept = logs;
    this.mirror = new PhoneMirror(serial, undefined, undefined, undefined, undefined, {
      fieldAt: (x, y) => this.fieldAt(x, y),
      keys: (text, into) => this.keys(text, into),
    });
    this.apps = new PhoneApps(ctl, builds, async (pkg, service) => {
      await this.call('permission.reset', { pkg, service }, TIMEOUTS.action);
    });
    this.settings = new PhoneSettings(ctl, undefined, (run) => this.inSettings(run));
    this.events = new PhoneEvents(ctl, builds, logs);
    this.inspector = new PhoneInspector(ctl);
    this.network = new PhoneTraceNetwork(serial, ctl);
    this.liveMetrics = new PhoneLive(serial);
    this.recorder = phoneRecorder(serial);
    this.life = new PhoneLifecycle(ctl, this);
  }

  readonly recorder: ScreenRecorder;
  private readonly life: PhoneLifecycle;
  memoryWarning = (app: string, level?: string) => this.life.memoryWarning(app, level);
  endInBackground = (app: string) => this.life.endInBackground(app);
  shake = () => this.life.shake();
  addMedia = () => this.life.addMedia();
  readiness = async () => [
    // the lock screen as the runner sees it, where it runs: devicectl says only whether a passcode is wanted
    ...(await phoneReadiness(this.ctl, undefined, () =>
      this.agentUp && !this.underView ? super.tree().then(onLock) : Promise.resolve(undefined),
    )),
    await runnerProfile(this.serial),
  ];

  /**
   * That point of the text field under a share of the screen, false with none there; undefined when another app is in
   * front than the one chosen.
   */
  private async fieldAt(x: number, y: number) {
    const { windows, nodes } = await this.tree({ asItIs: true });
    const front = windows[0];
    if (!front || front.pkg !== this.targetApp) return undefined;
    const at = { x: x * front.b[2], y: y * front.b[3] };
    return nodes.some(
      ({ f, c, b }) =>
        f & 1 && TEXT_FIELDS.has(c) && at.x >= b[0] && at.x <= b[2] && at.y >= b[1] && at.y <= b[3],
    )
      ? at
      : false;
  }

  /** The first letters of a window start the runner, which it needs for nothing else. */
  private async keys(text: string, into?: Point) {
    await this.call('text.keys', { text, ...(into && { into }) }, TIMEOUTS.text);
  }

  /** By the phone's own service: the runner has the pasteboard only while it is in front. */
  override async setClipboard(text: string) {
    await this.ctl.writePasteboard(text);
  }

  override async getClipboard() {
    return (await this.ctl.readPasteboard()) || undefined;
  }

  /** By the phone's own service where it has it, which needs no runner but has one size; else as any device. */
  override async screenshot(opts: Parameters<IosDevice['screenshot']>[0] = {}) {
    if (opts.maxPx) return super.screenshot(opts);
    const own = await this.mirror.screenshot(opts.format ?? 'jpeg');
    if (!own) noteInAnswer("taken by the device agent: the phone's capture service gave none");
    return own ?? super.screenshot(opts);
  }
  readonly apps: PhoneApps;
  readonly settings: PhoneSettings;
  readonly events: PhoneEvents;

  /** The app's log as this session followed it, dropped as the session ends. */
  private readonly logKept: PhoneLogs;

  usualLog = () => this.logKept.usual();
  override close(forGood = false) {
    this.events.close();
    this.logKept.close();
    super.close(forGood);
  }
  readonly inspector: PhoneInspector;
  /** An app's requests by a trace, for an app signed for development. */
  readonly network: PhoneTraceNetwork;
  readonly liveMetrics: PhoneLive;

  /**
   * A phone locks itself about a minute after the last touch, and a swipe or a tap on its lock screen goes to the system
   * (one opened Spotlight): with no passcode a launch gets past it, and the read says so; with one, the read refuses by
   * name before anything touches it.
   */
  override async tree({ asItIs, ...opts }: TreeOptions = {}) {
    const read = await super.tree(opts);
    // Notification Center, opened here, has the lock screen's date
    if (asItIs || !onLock(read) || this.underView) return read;
    const after = await this.pastLock(opts);
    noteOnDevice(this.serial, LOCK_OPENED);
    return after;
  }

  /** Past a lock screen no passcode guards, by a launch: the read after; refused where one does, or where it stays. */
  private async pastLock(opts: TreeOptions) {
    if ((await this.ctl.lockState()).passcodeRequired)
      throw new DeviceError(
        'DEVICE_LOCKED',
        `${this.serial} is locked behind its passcode`,
        LOCKED_HINT,
      );
    // Home lights a dark screen, and on iPhone Duo (iOS 27.2.1) its lock screen stayed up after four presses: a launch
    // opens it, of the app under test, else of Settings, left by Home for the home screen. The home indicator's swipe
    // up, by XCUI's drag or the event synthesizer, left it dimmed and halfway, taking no touch until it locked again
    for (let press = 0; press < LOCK_PRESSES; press++) {
      await this.key('home', { settle: false });
      if (this.targetApp) await this.launch(this.targetApp);
      else {
        await this.ctl.launch(SETTINGS);
        await this.key('home', { settle: false });
      }
      await sleep(LOCK_GOES_MS);
      const after = await super.tree(opts);
      if (!onLock(after)) return after;
    }
    throw new DeviceError('DEVICE_LOCKED', `${this.serial} stays on its lock screen`, LOCKED_HINT);
  }

  /** An unlock asked where no passcode is wanted: a lock screen up, a dark one too, opened by a launch. */
  async openLock() {
    // Notification Center, opened here, has the lock screen's date
    if (this.underView || !onLock(await super.tree())) return 'not locked' as const;
    if ((await this.ctl.lockState()).passcodeRequired) return 'passcode' as const;
    await this.pastLock({});
    return 'opened' as const;
  }

  /**
   * The saved passcode on the phone's own lock screen (`phone-passcode.ts`), by the runner. Its own calls go past the
   * queue's wait for the span, as the others wait for it.
   */
  async typePasscode(secret: () => Promise<string>) {
    const passcode = (keys?: string) =>
      this.callInSpan('passcode.type', keys ? { keys } : {}, keys ? TIMEOUTS.text : TIMEOUTS.read);
    return typeOnPhone(
      this.serial,
      {
        wanted: () => this.ctl.passcodeWanted(),
        recorded: () => phoneRecorded(this.serial),
        entry: async () => (await passcode()).result.entry === true,
        home: async () => {
          await this.queue.run(() =>
            this.actByRunner({ kind: 'key', key: 'home' }, { settle: false }),
          );
        },
        type: async (keys) => (await passcode(keys)).result.confirmed !== false,
      },
      secret,
    );
  }

  /**
   * `run` with Settings driven by the runner, as a person's hands drive it; the app the session had in front comes back
   * after it, else the home screen, whatever `run` ended in.
   */
  protected inSettings<T>(run: (h: SettingsHands) => Promise<T>): Promise<T> {
    // one walk at a time: two would touch each other's pages
    const turn = this.settingsTurn.then(async () => {
      const was = this.targetApp;
      // a lock screen no passcode guards goes before Settings is opened, whose link it would cover
      await this.tree();
      const h = handsOf(this, () => this.ctl.pid(SETTINGS));
      const back = () =>
        was && was !== SETTINGS ? this.launch(was) : this.key('home', { settle: false });
      try {
        return await leavingAfter(
          () => run(careful({ ...h, link: (url) => this.settingsLink(url) })),
          () => back().catch(() => undefined),
        );
      } finally {
        // and where that launch failed, as on a lock screen, the next walk still comes back to it
        this.targetApp = was;
      }
    });
    this.settingsTurn = turn.catch(() => undefined);
    return turn;
  }

  private settingsTurn: Promise<unknown> = Promise.resolve();

  /** A phone takes a mirror's input only while a stream runs: by the runner. */
  protected async drag(way: SystemSwipe) {
    await this.act({
      kind: 'gesture',
      pointers: [swipePath(way, await this.touchScreen())],
    });
  }

  /** The app in front on a screen that is on: a launch brings a running app forward as it is and lights a dark screen. */
  async inFront(bundle: string) {
    await this.launch(assertBundle(bundle));
    await this.tree();
  }

  /** Whether the runner answered, or waits for its developer to be trusted: Connect a Phone ticks that step by it. */
  protected override async startAgent() {
    const mark = (key: 'hello' | 'untrusted') =>
      phoneRunner.update(this.serial, (was) => was && { ...was, [key]: new Date().toISOString() });
    try {
      const started = await super.startAgent();
      mark('hello');
      return started;
    } catch (e) {
      if (e instanceof DeviceError && e.hint === TRUST_HINT) mark('untrusted');
      throw e;
    }
  }

  /** Our runner on the phone: installed when the phone has another build under the profile's id. */
  override async prepareStart() {
    await super.prepareStart();
    const r = await this.transport.signed();
    const onPhone = await this.ctl.app(r.appId);
    if (onPhone?.bundleVersion !== r.stamp) await this.ctl.install(r.app);
    keepRunner(this.serial, r);
  }
}

/** This phone is driven by the runner from now on, until its profile runs out. */
const keepRunner = (udid: string, r: { team?: string; expires?: string; failed?: string }) =>
  phoneRunner.update(udid, (was) => ({
    ...(was?.hello && { hello: was.hello }),
    ...(was?.untrusted && { untrusted: was.untrusted }),
    ...(r.team && { team: r.team }),
    ...(r.expires && { expires: r.expires }),
    ...(r.failed && { failed: r.failed }),
  }));

/**
 * The runner signed for a phone now, as `appdyno ios build` does: Xcode provisions it where a team is named or is the
 * only one; nothing goes on the phone until a session opens it, by the runner. What signs it, in a line.
 */
export async function signPhoneRunner(udid: string, given?: GivenSigning): Promise<string> {
  const r = await phoneTransport(udid, given).signed();
  keepRunner(udid, r);
  const days = r.expires && Math.round((Date.parse(r.expires) - Date.now()) / 86_400_000);
  return (
    r.said ??
    `signed${r.team ? ` with team ${r.team}` : ''}${days === undefined ? '' : `, its profile lasts ${days} more days`}`
  );
}
