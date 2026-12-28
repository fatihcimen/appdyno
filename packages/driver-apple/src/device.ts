import {
  dragUntilMoved,
  sleep,
  type LogsQuery,
  type CrashesQuery,
  RETRY_SAFE,
  RpcDevice,
  type AppManager,
  type Device,
  type DeviceEvents,
  type DeviceHardware,
  type DeviceSettings,
  type MeasureSource,
  type Mirror,
  type ScreenRecorder,
  type RpcClient,
  TIMEOUTS,
  type ActOptions,
  assertLatLon,
  SYSTEM_SWIPES,
  SETTINGS_PAGES,
  type SettingsPage,
  type SystemSwipe,
  type SystemView,
  must,
  pastPasscode,
  INSTALLED_APPS,
  type PlatformScreen,
} from '@appdyno/core';
import { auditWithContrast } from './contrast.js';
import type { IosDeviceOps, RunnerTurn } from './device-ops.js';
import { APPLE_CONTROLS } from './mirror-press.js';
import {
  type Tree,
  type Method,
  DeviceError,
  type ActParams,
  type ActResult,
  type Modifier,
  type AuditType,
  type AuditResult,
  type Point,
} from '@appdyno/protocol';
import { IosRunnerLauncher } from './runner.js';
import { keepTreeDump } from './tree-dump.js';
import {
  HOME_SCREEN_APP,
  SPOTLIGHT_APP,
  keyboardCloser,
  tappedBack,
  iosScreen,
  staticTexts,
} from './platform-screen.js';
import { untilTaken } from './sim-open.js';
import { openSettingsLink, SETTINGS_APP } from './settings-pages.js';
import { assertBundle, runsBy } from './simctl.js';
import { pageToCome } from './simpage.js';
import { launchSettling } from './simsettle.js';
import { ownScreen } from './shown-screen.js';

/** How long a field has to report the focus before the keys go to whatever has the keyboard. */
const KEYS_AFTER_MS = 2_000;

/** The app goes 0.9 to 1.8 s after home, at load 7 to 40 on a simulator, by either input. */
const LEAVES_MS = 5_000;

/** How long a link to an app is watched for its prompt and its screen; the screen's first change ends it. */
const LINK_LOOK_MS = 10_000;

/**
 * An iOS device driven through the runner: every command has a timeout, commands never overlap, failures are typed
 * DeviceErrors. App lifecycle, links and location go through the device's own tool (`ops`). Coordinates are points.
 */
export abstract class IosDevice extends RpcDevice implements Device {
  readonly platform = 'ios' as const;
  readonly platformScreen: PlatformScreen = { ...iosScreen, settling: launchSettling, pageToCome };
  abstract readonly virtual: boolean;
  abstract readonly apps: AppManager;
  abstract readonly settings: DeviceSettings;
  abstract readonly events: DeviceEvents;
  abstract readonly recorder: ScreenRecorder;
  abstract readonly mirror: Mirror;
  abstract readonly measure: MeasureSource;
  protected readonly retrySafe = new Set<Method>([...RETRY_SAFE, 'app.target']);
  /** The app the runner reads and acts on (set by launch, openUrl with a bundle, or target). */
  protected targetApp: string | undefined;

  constructor(
    readonly serial: string,
    protected readonly ops: IosDeviceOps,
    private readonly launcher: IosRunnerLauncher,
  ) {
    super();
  }

  logs = (q: LogsQuery) => this.ops.logs(q);
  crashes = (q: CrashesQuery) => this.ops.crashes(q);
  get passive() {
    return this.ops.passive;
  }
  get debug() {
    return this.ops.debug;
  }
  appRunning = (app: string) => runsBy(this.ops.pid(app));

  /** iOS has no call to close a keyboard: a touch where one closes it (`keyboardCloser`). */
  dismissKeyboard = async () => {
    await this.tap(keyboardCloser(await this.tree()), { settle: false, read: 'none' });
  };

  /** The turn by the runner, for settings that write it down: a read alone starts no runner. */
  protected runnerTurn(): RunnerTurn {
    return {
      start: () => this.queue.run(() => this.ensure()).then(() => undefined),
      now: async () =>
        this.agentUp
          ? (await this.call('orientation.get', {}, TIMEOUTS.read)).result.rotation
          : undefined,
      set: (rotation) => this.setOrientation(rotation),
    };
  }

  /** Before a new runner starts: the device must be up (a new runner would boot a shut-down simulator). */
  protected async prepareStart(): Promise<void> {
    if (!(await this.ops.up()))
      throw new DeviceError(
        'DEVICE_GONE',
        `${this.ops.name} is not up`,
        'boot or connect it first',
      );
  }

  protected async startAgent() {
    const agent = await this.launcher.connect(this.targetApp, () => this.prepareStart());
    if (this.targetApp)
      await agent.rpc.call('app.target', { pkg: this.targetApp }, { timeoutMs: TIMEOUTS.action });
    return agent;
  }

  /** A runner whose main thread stays stuck: stopped (its xcodebuild ends), the next call starts one. */
  protected async restartStuck(rpc: RpcClient) {
    if (this.rpc === rpc) this.rpc = undefined;
    // no shutdown asked: it is a job of the lane that is stuck, and on an iPhone waited its 6 s for nothing
    rpc.close();
    await this.launcher.stop();
    return undefined;
  }

  async tree(opts: { maxDepth?: number; maxNodes?: number } = {}): Promise<Tree> {
    const t = (await this.call('tree.get', opts, TIMEOUTS.read)).result;
    // of a foldable's two displays the home screen app says the cover's frame, whichever it is on
    if (t.windows[0]?.pkg !== HOME_SCREEN_APP) this.appRead = t;
    await this.keepDump(t);
    return t;
  }
  private appRead: Tree | undefined;

  /** Diagnostics: a read kept on this machine, where its flag file asks for it. */
  protected keepDump(t: Tree) {
    return keepTreeDump(this.serial, t);
  }

  async act(action: ActParams, opts: ActOptions = {}): Promise<ActResult> {
    await pastPasscode(this.serial);
    return this.queue.run(() => this.actByRunner(action, opts));
  }

  /** The action done by the runner, for one already in the queue. */
  protected actByRunner(action: ActParams, opts: ActOptions): Promise<ActResult> {
    const extra = action.kind === 'longPress' || action.kind === 'swipe' ? action.durationMs : 0;
    return this.actNow(action, opts, extra);
  }

  override async key(key: string, opts?: ActOptions, modifiers?: Modifier[]) {
    const back = key === 'back' && !modifiers?.length ? await tappedBack(this, opts) : undefined;
    if (back) return back;
    if (key === 'home' && this.underView) {
      const { app } = this.underView;
      this.underView = undefined;
      const r = await super.key(key, { settle: {}, read: 'none' });
      if (app) await this.target(app);
      return opts?.read === 'tree' ? { ...r, tree: await this.tree() } : r;
    }
    if (key === 'appSwitch') {
      // iOS has no such key: the home indicator's slow drag up, held until the switcher shows, on a phone
      const { w, h } = await this.touchScreen();
      // an iPhone on its side shows no switcher by that drag, nor by any other tried; no iPad is as narrow
      if (w > h && h < 600)
        throw new DeviceError(
          'UNSUPPORTED',
          `${this.serial} is on its side, where the drag that opens the app switcher opens nothing`,
          'stand the phone upright first',
        );
      const [x, y] = [Math.round(w / 2), Math.round(h * 0.55)];
      return this.act(
        {
          kind: 'gesture',
          pointers: [
            [
              { x, y: h - 4, t: 0 },
              { x, y, t: 400 },
              { x, y, t: 900 },
            ],
          ],
        },
        opts,
      );
    }
    // only an app in front at the press goes: from the switcher, home brings back the app it was opened over
    const was = key === 'home' && opts?.read === 'tree' ? await this.frontNow() : undefined;
    const r = await super.key(key, opts, modifiers);
    const app = r.tree?.windows[0]?.pkg;
    return app && app === was && app !== HOME_SCREEN_APP ? this.onceGone(app, r) : r;
  }

  /**
   * Home's answer once the app has left the front: it reads alike while it goes, so the settle saw nothing move and
   * answered with the app still there, and a second press went home.
   */
  private async onceGone(app: string, r: ActResult): Promise<ActResult> {
    const end = Date.now() + LEAVES_MS;
    while ((await this.foreground()) === app) {
      if (Date.now() >= end) return r;
      await sleep(20);
    }
    return { ...r, tree: await this.tree() };
  }

  get settingsPages() {
    return SETTINGS_PAGES.filter((p) => p in this.ops.settingsLinks);
  }

  /** An app's page has no link any more: its row is on Apps. */
  async openSettings(to: { page: SettingsPage } | { app: string }) {
    const link = this.ops.settingsLinks['app' in to ? 'apps' : to.page];
    if (!link)
      throw new DeviceError(
        'UNSUPPORTED',
        `${this.ops.name} has no ${'page' in to ? to.page : 'apps'} page in Settings`,
        'open general or apps, and tap your way from there',
      );
    const row = 'app' in to ? await this.appName(to.app) : undefined;
    await this.settingsLink(link);
    return row ? { row } : {};
  }

  /** Settings in front at `link`. */
  protected async settingsLink(link: string) {
    await this.target(SETTINGS_APP);
    await this.queue.run(() => openSettingsLink((l) => this.ops.openSettings(l), link));
  }

  private async appName(app: string) {
    const entry = (await this.apps.listApps(true)).find((a) => a.id === app);
    if (!entry?.name)
      throw new DeviceError('NOT_FOUND', `${app} is not on ${this.ops.name}`, INSTALLED_APPS);
    return entry.name;
  }

  /**
   * A person's drag from the screen's top; Spotlight is the keyboard's, from the home screen, as an app may keep the
   * shortcut. The drags' views are the home screen app's: an app under one is still in front, and a read of it would
   * miss the view. Spotlight is an app of its own, read once it is in front.
   */
  async openView(view: SystemView) {
    this.underView ??= { app: this.targetApp };
    await this.target(HOME_SCREEN_APP);
    if (view === 'spotlight') {
      await super.key('home', { settle: {}, read: 'none' });
      await super.key('space', { settle: false, read: 'none' }, ['command']);
      // read as the home screen app's it showed nothing of itself, but its keyboard: a second late by the runner's keys
      await this.target(SPOTLIGHT_APP);
      await this.spotlightFront();
    } else {
      const way = SYSTEM_SWIPES[view === 'control_center' ? 'controlCenter' : 'notifications'];
      await dragUntilMoved(() => this.drag(way), this.tree.bind(this));
    }
  }

  /**
   * A Face ID sheet and a passcode's are the home screen app's, over an app whose read shows nothing of them, and none
   * has an id: their words, as a read of that app has them. An app's name on its card is no such word.
   */
  async systemWords() {
    const t = await this.systemTree();
    return t ? staticTexts(t) : [];
  }

  /**
   * The home screen app's read, with what it shows over the app, whichever app is in front: one call, which leaves the
   * runner's target as it was, so no call between nor a cancel leaves the runner reading the home screen app for the app.
   */
  async systemTree(): Promise<Tree | undefined> {
    if (this.targetApp === HOME_SCREEN_APP) return undefined;
    const t = (await this.call('tree.get', { pkg: HOME_SCREEN_APP }, TIMEOUTS.read)).result;
    // a runner built before it took a pkg read the app in front: one that old is replaced where it is met (`olderRunner`)
    if (t.windows[0]?.pkg !== HOME_SCREEN_APP)
      throw new DeviceError(
        'INTERNAL',
        `the runner read ${t.windows[0]?.pkg ?? 'no app'} where the home screen app was asked for`,
      );
    return t;
  }

  /** Spotlight after its keys, once it is in front or the wait for it is over. */
  protected async spotlightFront() {
    await this.untilFront(SPOTLIGHT_APP);
  }

  /**
   * A view opened here, and the app it went over: home closes the view, and that app is read again. With no app named the
   * view is still known for one, where Notification Center has the lock screen's date.
   */
  protected underView: { app: string | undefined } | undefined;

  /**
   * The screen as it stands now, which a touch's place is in: a device turned since the hello has it wide. One lying
   * flat reads as upright, as the runner says it; an iPhone with nothing installed says no turn, and has it as it was.
   */
  protected async touchScreen() {
    const rotation = await this.call('orientation.get', {}, TIMEOUTS.read).then(
      (r) => r.result.rotation,
      (e: unknown) => {
        if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return undefined;
        throw e;
      },
    );
    const { w, h } = ownScreen(must(this.helloInfo, 'the hello'), this.appRead);
    const across = rotation === undefined ? w > h : rotation % 2 === 1;
    return across === w > h ? { w, h } : { w: h, h: w };
  }

  /** A drag that belongs to the system: the app under it is told nothing. */
  protected abstract drag(way: SystemSwipe): Promise<void>;

  /** A code entry's hidden field never reports the focus, so its keys wait this out each time. */
  override typeText(text: string, opts: Parameters<RpcDevice['typeText']>[1] = {}) {
    return super.typeText(text, { focusTimeoutMs: KEYS_AFTER_MS, ...opts });
  }

  /** The platform's accessibility audit of the app in front (the runner's `audit`), UNSUPPORTED where it cannot run. */
  async audit(opts: { types?: AuditType[]; maxIssues?: number } = {}): Promise<AuditResult> {
    return auditWithContrast(
      {
        tree: () => this.tree(),
        screenshot: () => this.screenshot({ format: 'png' }),
        screen: (read) => ownScreen(must(this.helloInfo, 'the hello'), read),
        setting: (name) => this.settings.get(name),
        virtual: this.virtual,
        platform: async () => (await this.call('audit', opts, TIMEOUTS.audit)).result,
      },
      opts,
    );
  }

  /** The app the runner reads and acts on while it is in front. */
  async target(bundle: string) {
    this.targetApp = assertBundle(bundle);
    await this.call('app.target', { pkg: bundle }, TIMEOUTS.action);
  }

  /**
   * Opens a link; `pkg` names the app that should handle it (it becomes the target). A link to an app
   * first asks "Open in …?": with the app named, the prompt's Open button is tapped, and the link returns once the
   * app's screen moved (`untilTaken`), or after its look.
   */
  async openUrl(url: string, pkg?: string) {
    if (pkg) await this.target(pkg);
    const before = pkg && this.ops.linkPrompt ? await this.tree() : undefined;
    await this.queue.run(() => this.ops.openUrl(url, pkg));
    if (!pkg || !before) return;
    const name = await this.appName(pkg).catch(() => pkg);
    // shortcut: a link that changes nothing on the app's screen costs the whole look, until the app can say it took one
    const looks = { read: () => this.tree(), tap: (at: Point) => this.tap(at, { settle: {} }) };
    return (await untilTaken(pkg, name, before, looks, LINK_LOOK_MS))
      ? { answered: name }
      : undefined;
  }

  /** What every kind of iOS device has; a subclass adds what it knows of itself. */
  hardware(): Promise<DeviceHardware> {
    return Promise.resolve({ platform: 'ios', controls: APPLE_CONTROLS, systemApps: true });
  }

  async launch(pkg: string) {
    if (!(await this.launchedAlongside(pkg)))
      await this.queue.run(() => this.ops.launch(assertBundle(pkg)));
    await this.target(pkg);
    // a process just started loads its accessibility before the runner can read it, 15 s to over 30 s on a GitHub runner:
    // the launch's wait, by its time (Android's `am start -W`), and not the first read's 15 s, which ran out there
    if ((await this.untilFront(pkg)) && this.waits) await this.call('tree.get', {}, TIMEOUTS.app);
  }

  /** One read: the app's window shows content. */
  async appShown(bundle: string) {
    // nothing may have named this app yet; a warm-up launch comes first, so this is not timed
    if (this.targetApp !== bundle) await this.target(bundle).catch(() => undefined);
    const t = await this.tree().catch(() => undefined);
    return !!t && t.windows[0]?.pkg === bundle && t.nodes.filter((n) => n.w === 0).length > 3;
  }

  /** A read during a launch would get the home screen, slowly. Whether the app came to the front in time. */
  protected async untilFront(pkg: string, withinMs = 10_000) {
    const end = Date.now() + withinMs;
    for (;;) {
      if ((await this.foreground()) === pkg) return true;
      if (Date.now() >= end) return false;
      await sleep(20);
    }
  }

  /** The app in front, if it can be told without starting anything. */
  protected async frontNow(): Promise<string | undefined> {
    return this.rpc && !this.rpc.closed ? this.foreground() : undefined;
  }

  async terminate(pkg: string) {
    await this.queue.run(() => this.ops.terminate(assertBundle(pkg)));
    // returns once the app has left the front (the runner may see it there for a moment); a look the runner does not
    // answer, as one just come up on a loaded Mac did not within 15 s, holds up nothing: the app was stopped
    const end = Date.now() + 3_000;
    const front = () => this.frontNow().catch(() => undefined);
    while ((await front()) === pkg && Date.now() < end) await sleep(100);
  }

  async setLocation(lat: number, lon: number) {
    assertLatLon(lat, lon);
    await this.queue.run(() => this.ops.setLocation(lat, lon));
  }

  clearLocation() {
    return this.queue.run(() => this.ops.clearLocation());
  }

  /** Stops the runner (its xcodebuild ends). */
  async stopAgent() {
    const rpc = this.rpc;
    this.rpc = undefined;
    await this.launcher.stop(rpc);
    rpc?.close();
  }

  /** XCTest's `measure()` in a test of its own, in the runner's place on the device: the next command starts that again. */
  xctMetrics(bundle: string, test: 'launch' | 'hitches') {
    return this.queue.run(async () => {
      await this.stopAgent();
      return this.launcher.xctMetrics(bundle, test);
    });
  }
}
