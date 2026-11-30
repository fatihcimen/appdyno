import {
  DeviceError,
  type ActParams,
  type ActResult,
  type AuditResult,
  type AuditType,
  type Method,
  type Tree,
} from '@appdyno/protocol';
import {
  assertLatLon,
  must,
  pastPasscode,
  RETRY_SAFE,
  RpcDevice,
  swipeThrough,
  SYSTEM_SWIPES,
  TIMEOUTS,
  type ActOptions,
  type TreeOptions,
  type CrashesQuery,
  type Device,
  type Framework,
  type LogsQuery,
  type PassiveSource,
  type Mirror,
  type RpcClient,
  type SettingsPage,
  type SystemView,
  type UiElement,
} from '@appdyno/core';
import { Adb, amStartError, assertPkg, assertSerial, shq, wholeAnswer } from './adb.js';
import { keepOffTheMac } from './clipboard.js';
import { androidCrashes, androidCrashing, androidRunning, stopIfHeld } from './crashes.js';
import { androidLogs, androidNotifications } from './logs.js';
import { auditScreen } from './audit.js';
import { AndroidAgentLauncher } from './agent.js';
import { AgentReach } from './reach.js';
import { clearStaleTestLocation, clearTestLocation, setTestLocation } from './location.js';
import { AndroidApps } from './apps.js';
import type { InstallAnswers } from './install-consent.js';
import { linkRefused } from './links.js';
import { AndroidEvents } from './events.js';
import { AndroidSettings, emulatorConsole } from './settings.js';
import { AndroidLifecycle } from './lifecycle.js';
import { AndroidMedia } from './media.js';
import { AndroidNetwork } from './network.js';
import { androidPassive } from './passive.js';
import { AndroidPerf } from './perf/index.js';
import { AndroidMirror } from './mirror.js';
import { androidHardware } from './hardware.js';
import { EmulatorMirror } from './mirror-emulator.js';
import { androidScreen } from './platform-screen.js';
import { AndroidRecorder } from './record.js';
import { typeOnKeyguard } from './passcode.js';
import { ANDROID_PAGES, openSearch, openSettingsAt } from './settings-pages.js';
import { AndroidWeb } from './web.js';
import { currentFocus, focusSteady, lockedError, wakeScreen } from './wake.js';
import { androidViews } from './view-placing.js';
import { engineShipped, shipsRead } from './views.js';
import { noWindowHint } from './window-dump.js';

/** The AVD's name as an emulator of API 30 and later says it, as one before, and a device's serial number. */
const IDENTITY =
  'getprop ro.boot.qemu.avd_name; getprop ro.kernel.qemu.avd_name; getprop ro.serialno';

export type AndroidOptions = {
  /**
   * How long the first call after a drop waits for an unplugged or rebooting device to come back before it reaches the
   * agent (0: not at all); later calls are refused at once until adb lists it again. Only a read is sent again on a
   * connection that dropped under it: an action may have happened.
   */
  reconnectWaitMs?: number;
  takeover?: boolean | undefined;
  /** Off: the device's animations are off while this host is connected (docs/reference/protocol.md "Animations"). */
  animations?: 'on' | 'off' | undefined;
  /** What an install may answer on the phone (docs/reference/protocol.md "A phone's install prompts"). */
  installAnswers?: InstallAnswers | undefined;
};

/**
 * An Android device or emulator driven through its agent: every command has a timeout, commands never
 * overlap, failures are typed DeviceErrors. App lifecycle, links and location go through adb's own
 * protocol (no adb process per call).
 */
export class AndroidDevice extends RpcDevice implements Device {
  readonly platform = 'android' as const;
  readonly platformScreen = androidScreen;
  readonly settingsPages = ANDROID_PAGES;
  protected readonly retrySafe = new Set<Method>([...RETRY_SAFE, 'a11y.read']);
  private readonly launcher: AndroidAgentLauncher;

  private readonly reach: AgentReach;
  private animations: 'on' | 'off';

  constructor(
    readonly serial: string,
    private readonly adb: Adb = new Adb(),
    {
      reconnectWaitMs = 0,
      takeover = false,
      animations = 'on',
      installAnswers,
    }: AndroidOptions = {},
  ) {
    super();
    assertSerial(serial);
    this.animations = animations;
    this.launcher = new AndroidAgentLauncher(adb, serial, takeover);
    this.reach = new AgentReach(adb, serial, this.launcher, reconnectWaitMs);
    this.apps = new AndroidApps(
      adb,
      serial,
      {
        currentFocus: () => currentFocus(this.sh),
        focusSteady: () => focusSteady(this.sh, true),
        ensureAwake: () => this.ensureAwake(),
        tree: () => this.tree(),
        press: (p, ms) => this.longPress(p, ms, { settle: false }),
        shell: (c) => this.shell(c),
      },
      installAnswers,
      async () => (await this.call('app.labels', {}, TIMEOUTS.action)).result.apps,
    );
    this.settings = new AndroidSettings(
      adb,
      serial,
      () => this.releaseAnimations(),
      async (set) => (await this.call('locales', set ? { set } : {}, TIMEOUTS.action)).result.tags,
    );
    this.events = new AndroidEvents(adb, serial, () => this.tree());
    const sh = (command: string) => this.shell(command, TIMEOUTS.app);
    this.life = new AndroidLifecycle(
      sh,
      (what, ...words) => emulatorConsole(adb, serial, what, words),
      this.virtual,
      this,
    );
    this.addedMedia = new AndroidMedia(adb, serial, sh);
    this.recorder = new AndroidRecorder(adb, serial);
    this.network = new AndroidNetwork(adb, serial);
    this.passive = androidPassive(adb, serial);
    this.web = new AndroidWeb(adb, serial);
    const mirror = new AndroidMirror(adb, serial, this.launcher);
    this.mirror = this.virtual ? new EmulatorMirror(serial, mirror) : mirror;
  }

  get virtual() {
    return this.serial.startsWith('emulator-');
  }

  readonly mirror: Mirror;
  readonly recorder: AndroidRecorder;
  readonly network: AndroidNetwork;
  readonly passive: PassiveSource;
  readonly web: AndroidWeb;
  logs = (q: LogsQuery) => androidLogs(this.adb, this.serial, q);
  crashes = (q: CrashesQuery) => androidCrashes(this.adb, this.serial, q);
  notifications = (app: string) => androidNotifications(this.adb, this.serial, app);
  appPid = async (app: string) =>
    (await wholeAnswer(this.adb, this.serial, `pidof ${shq(assertPkg(app))}`))
      .trim()
      .split(/\s+/)[0] || undefined;
  appRunning = (app: string) => androidRunning(this.adb, this.serial, app);
  /** An emulator's AVD name, else the device's own serial number: two AVDs of one image have the same build. */
  identity = async () =>
    (await wholeAnswer(this.adb, this.serial, IDENTITY)).trim().split(/\s*\n/)[0] ?? '';
  /**
   * The views of the activity in front, from the system's own dump of it: no agent, probe or debuggable build, with
   * Compose's nodes of the screen's `elements` in them. One view's layout parameters are read from inside a debuggable
   * build, by a debugger's connection to its process.
   */
  views = (placing?: number, elements?: UiElement[]) =>
    androidViews(
      (command, timeoutMs) => this.shell(command, timeoutMs),
      (pid) => this.adb.open(this.serial, `jdwp:${String(pid)}`),
      placing,
      elements,
    );
  appCrashing = (app: string) => androidCrashing(this.adb, this.serial, app);
  /** What each app's package ships, read once: an app's id keeps its framework through a rebuild. */
  private readonly engines = new Map<string, Framework | undefined>();
  /** The engine the app's package ships, Flutter's or React Native's, by the files only they leave in it. */
  appFramework = async (app: string) => {
    if (!this.engines.has(app)) this.engines.set(app, engineShipped(await this.sh(shipsRead(app))));
    return this.engines.get(app);
  };
  readonly apps: AndroidApps;
  readonly settings: AndroidSettings;
  readonly events: AndroidEvents;
  readonly addedMedia: AndroidMedia;
  private readonly life: AndroidLifecycle;
  memoryWarning = (app: string, level?: string) => this.life.memoryWarning(app, level);
  shake = () => this.life.shake();
  /** The saved passcode on the keyguard's own entry (`passcode.ts`). */
  typePasscode = (secret: () => Promise<string>) =>
    typeOnKeyguard(this.serial, this.sh, (p) => this.callInSpan('passcode.type', p), secret);
  // React Native's own page gives the menu key; a debug build opens its menu on it, Metro or none
  devMenu = () => this.sh('input keyevent 82').then(() => 'the menu key');
  endInBackground = (app: string) => this.life.endInBackground(app);
  addMedia = (files: string[]) => this.addedMedia.add(files);
  dismissKeyboard = async () => {
    await this.key('back', { settle: false, read: 'none' });
  };

  protected async startAgent() {
    const agent = await this.reach.connect();
    if (this.animations === 'off')
      await agent.rpc
        .call('animations.set', { off: true }, { timeoutMs: TIMEOUTS.action })
        .catch((e: unknown) => {
          agent.rpc.close();
          throw e;
        });
    // a new agent: a host that died without stopping its own may have left test providers
    if (agent.started) await this.clearStaleLocation().catch(() => undefined);
    return agent;
  }

  /** The display as apps see it now, which the agent answers at once, beside any work it does. */
  async screenNow() {
    const { result } = await (
      await this.ensure()
    ).call('stream.status', {}, { timeoutMs: TIMEOUTS.read });
    const { density } = must(this.helloInfo, "the agent's hello").screen;
    return { w: result.w, h: result.h, density, rotation: result.rotation };
  }

  /** An emulator's clipboard may be this Mac's: a call that would use it is refused first (`keepOffTheMac`). */
  protected override beforeCall(method: Method, params: unknown) {
    return keepOffTheMac(this.serial, method, params);
  }

  protected async restartStuck(rpc: RpcClient) {
    if (this.rpc === rpc) this.rpc = undefined;
    rpc.close();
    await this.launcher.stop();
    // a touch on an app that is not responding waits on it, and the agent with it; the system's dialog stays until answered.
    // Not through `shell`: this runs inside the stuck call's own turn of the queue
    const dialog = await this.shellAlongside(
      "dumpsys window windows 2>/dev/null | grep -m 1 -o 'Application Not Responding: [^ }]*'",
    ).catch(() => '');
    const app = /Application Not Responding: (\S+)/.exec(dialog)?.[1];
    return (
      app &&
      `${app} is not responding, and the system asks whether to wait for it or close it: that alert is answered as any of the system's`
    );
  }

  /** A screen that went dark or locked comes back, and says what it did (`wake.ts`). */
  ensureAwake() {
    return wakeScreen(this.sh, () => this.helloInfo?.screen);
  }

  private readonly sh = (command: string) => this.shell(command);

  async tree({ asItIs, ...limits }: TreeOptions = {}): Promise<Tree> {
    const noWindow = (e: unknown) => noWindowHint(e, () => currentFocus(this.sh));
    const read = async () =>
      (await this.call('tree.get', limits, TIMEOUTS.read).catch(noWindow)).result;
    // what the agent found goes with the refusal: an app that does not answer is told from a dark screen by it
    let refusal = new DeviceError('NOT_FOUND', 'no window to read');
    const t = await read().catch((e: unknown) => {
      if (!(e instanceof DeviceError && e.code === 'NOT_FOUND')) throw e;
      refusal = e;
      return undefined;
    });
    if (asItIs) {
      if (t) return t;
      throw refusal;
    }
    // no app window at all: a dark or locked screen; once awake, read again
    if (t && !t.dark && t.windows.some((w) => w.type === 1)) return t;
    const s = await this.ensureAwake();
    if (s.locked) throw lockedError(this.serial);
    if (!s.woke && !s.unlocked) {
      if (t) return t;
      throw refusal;
    }
    return read();
  }

  async act(action: ActParams, opts: ActOptions = {}): Promise<ActResult> {
    await pastPasscode(this.serial);
    const once = () => this.queue.run(() => this.actNow(action, opts, durationOf(action)));
    return once().catch(async (e: unknown) => {
      // the agent refuses a touch on a dark screen before it is made: it would reach nothing
      if (!(e instanceof DeviceError && e.code === 'SCREEN_OFF')) throw e;
      if ((await this.ensureAwake()).locked) throw lockedError(this.serial);
      return once();
    });
  }

  /** The screen's accessibility issues, by the host's checks (`auditScreen`). */
  async audit(opts: { types?: AuditType[]; maxIssues?: number } = {}): Promise<AuditResult> {
    return auditScreen(
      {
        open: () => this.open(),
        read: async () => (await this.call('a11y.read', {}, TIMEOUTS.read)).result,
        screenshot: () => this.screenshot({ format: 'png' }),
        textScale: () => this.settings.get('text_size'),
      },
      opts,
    );
  }

  /**
   * Opens a link (`am start -W` with VIEW); `pkg` keeps it in that app, stopped first if the system holds it for its
   * crash dialog, which no start reaches.
   */
  async openUrl(url: string, pkg?: string) {
    const out = await this.shell(
      `${pkg ? `${stopIfHeld(pkg)}; ` : ''}am start -W -a android.intent.action.VIEW -d ${shq(url)}${pkg ? ` -p ${assertPkg(pkg)}` : ''} 2>&1`,
      TIMEOUTS.app,
    );
    const error = amStartError(out);
    if (error) throw linkRefused(url, pkg, error);
    if (out.includes('intent has been delivered to currently running top-most instance'))
      return { toFront: true as const };
    return undefined;
  }

  /** Over another tool's automation this session is refused, and must have left the device alone. */
  protected override startAlongside(pkg: string) {
    return this.launcher.holders().then(async (others) => {
      if (others.length > 0) return false;
      await this.apps.start(pkg);
      return true;
    });
  }

  hardware() {
    const read = (command: string) =>
      this.adb.exec(this.serial, command).then(
        (out) => out.trim(),
        () => '',
      );
    return androidHardware(read, this.virtual);
  }

  /** Quick Settings is Android's Control Center; its search is the app that answers the system's request for one. */
  async openView(view: SystemView) {
    if (view === 'spotlight') return openSearch(this.startActivity);
    await swipeThrough(
      view === 'control_center' ? SYSTEM_SWIPES.quickSettings : SYSTEM_SWIPES.notifications,
      (e) => this.mirror.input(e),
    );
  }

  private readonly startActivity = async (intent: string) =>
    amStartError(await this.shell(`am start -W ${intent} 2>&1`, TIMEOUTS.app));

  /** Stopped by name, as `am start -S` refuses an intent several activities answer, on a Samsung. */
  async openSettings(to: { page: SettingsPage } | { app: string }) {
    // an intent to Settings while it shows another page only brings that page back
    await this.terminate('com.android.settings');
    await openSettingsAt(to, this.startActivity);
    return {};
  }

  /** Starts the app's launcher activity and waits for it (`am start -W`). */
  async launch(pkg: string) {
    if (!(await this.launchedAlongside(pkg))) await this.queue.run(() => this.apps.start(pkg));
  }

  async terminate(pkg: string) {
    await this.shell(`am force-stop ${assertPkg(pkg)}`, TIMEOUTS.app);
  }

  async setLocation(lat: number, lon: number) {
    assertLatLon(lat, lon);
    await setTestLocation((c, ms) => this.shell(c, ms), lat, lon);
  }

  async clearLocation() {
    await clearTestLocation((c, ms) => this.shell(c, ms));
  }

  /** Not through `shell`: it runs while connecting, inside the queue. */
  private clearStaleLocation() {
    return clearStaleTestLocation((c, ms = TIMEOUTS.action) =>
      this.adb.exec(this.serial, c, { timeoutMs: ms }),
    );
  }

  /** A shell command on the device (adb protocol, no adb process); output with stderr when redirected. */
  async shell(command: string, timeoutMs: number = TIMEOUTS.action): Promise<string> {
    return this.queue.run(() => this.adb.exec(this.serial, command, { timeoutMs }));
  }

  /**
   * As `shell`, but not queued behind the device's other commands: a recording that runs while the
   * caller acts on the device (its own adb connection).
   */
  async shellAlongside(command: string, timeoutMs: number = TIMEOUTS.action): Promise<string> {
    return this.adb.exec(this.serial, command, { timeoutMs });
  }

  /** As `shell`, the output as bytes. */
  async shellBuffer(command: string, timeoutMs: number = TIMEOUTS.action): Promise<Buffer> {
    return this.queue.run(() => this.adb.execBuffer(this.serial, command, { timeoutMs }));
  }

  /** Copies a file from the device (adb's file transfer). */
  async pull(remote: string, local: string): Promise<void> {
    await this.queue.run(() => this.adb.run(['-s', this.serial, 'pull', remote, local], 300_000));
  }

  /**
   * A measurement must see what a user sees, and only that: animations are back on for the rest of the session,
   * and the transition an answer can come before has ended (its frames are not the app's).
   */
  async readyToMeasure() {
    await this.releaseAnimations();
    await this.ensureAwake();
    await this.call('rest.wait', {}, TIMEOUTS.action + 5_000);
  }

  /** The session's animations-off option ends here, for the rest of the session. */
  private async releaseAnimations() {
    if (this.animations !== 'off') return;
    this.animations = 'on';
    if (this.rpc && !this.rpc.closed)
      await this.call('animations.set', { off: false }, TIMEOUTS.action);
  }

  /** The app's and the device's performance (frames, memory, CPU, launch, device state). */
  get measure(): AndroidPerf {
    return (this.perfTools ??= new AndroidPerf(this));
  }
  private perfTools: AndroidPerf | undefined;

  /** Stops the agent on the device (the UI automation connection is released); its test providers go. */
  async stopAgent() {
    this.close();
    await this.clearLocation().catch(() => undefined);
    await this.launcher.stop();
  }

  /** A phone's agent and files go at a session's end, unless `APPDYNO_KEEP_AGENT=1` keeps them for a faster next start. */
  get leaves() {
    return !this.virtual && process.env.APPDYNO_KEEP_AGENT !== '1';
  }

  async leave() {
    if (!this.leaves) return undefined;
    this.close();
    await this.clearLocation().catch(() => undefined);
    return (await this.launcher.remove())
      ? 'the agent and its files taken off the phone'
      : undefined;
  }
}

function durationOf(a: ActParams): number {
  if (a.kind === 'longPress' || a.kind === 'swipe') return a.durationMs;
  if (a.kind === 'gesture') return Math.max(...a.pointers.map((p) => must(p.at(-1), 'a point').t));
  return 0;
}
