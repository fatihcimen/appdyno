import {
  DeviceActions,
  assertLatLon,
  DeviceQueue,
  failedAfterSending,
  imageSize,
  must,
  pause,
  type ActOptions,
  type CloudWork,
  type Device,
  type PlatformScreen,
} from '@appdyno/core';
import {
  DeviceError,
  type ActParams,
  type ActResult,
  type Hello,
  type Platform,
  type TextResult,
  type Tree,
} from '@appdyno/protocol';
import { CloudApps, type AppIdOf } from './apps.js';
import { actionsOf } from './gestures.js';
import type { CloudHttp } from './http.js';
import { androidKey, iosKey } from './keys.js';
import {
  cloudEvents,
  cloudMeasures,
  cloudMirror,
  cloudRecorder,
  cloudSettings,
  FILMED,
  lacks,
} from './lacks.js';
import { at, textAt, type Wanted } from './service.js';
import { CloudSession, type Running } from './session.js';
import { untilStill } from './settle.js';
import { fitted } from './smaller.js';
import { androidTree, type ListedWindow } from './source-android.js';
import { iosTree } from './source-ios.js';

/** An element's reference in an answer: https://www.w3.org/TR/webdriver2/#elements */
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
/** How long a tapped field is given to take the focus. */
const FOCUS_MS = 5_000;
const HELLO_MS = 10_000;
/** The words a reason keeps on a service's page: BrowserStack cuts a longer one. */
const REASON_MAX = 250;

/** A phone at a service, driven by Appium's own server there over W3C WebDriver: nothing of this tool is put on it. */
export class CloudDevice extends DeviceActions implements Device {
  readonly serial: string;
  readonly platform: Platform;
  readonly virtual = false;
  readonly leaves = true;
  readonly settingsPages = [];
  readonly settings = cloudSettings({
    get: () => this.ask(async () => String(await this.session.send('GET', 'orientation'))),
    set: (orientation) => this.turn(orientation),
  });
  readonly events = cloudEvents;
  readonly recorder = cloudRecorder;
  readonly mirror = cloudMirror;
  readonly measure = cloudMeasures;
  readonly apps: CloudApps;
  readonly cloud: CloudWork;
  lastStartWasCold = false;
  private readonly session: CloudSession;
  private readonly queue = new DeviceQueue();
  private helloInfo: Hello;
  /** The session its size and settings were read and set for. */
  private met: Running | undefined;
  /** `mobile: listWindows` is newer than some Appium a service gives: asked no more once refused. */
  private listsWindows = true;

  constructor(
    wanted: Wanted,
    http: CloudHttp,
    readonly platformScreen: PlatformScreen,
    idOf: AppIdOf,
    idleMs?: number,
  ) {
    super();
    const { id, platform, model, version } = wanted;
    this.serial = id;
    this.platform = platform;
    this.helloInfo = {
      agentVersion: 'Appium',
      protocol: { major: 2 },
      platform,
      osVersion: version,
      model,
      screen: { w: 0, h: 0, density: 1, rotation: 0 },
    };
    this.session = new CloudSession(http, wanted, idleMs);
    this.apps = new CloudApps(http, this.session, platform, idOf);
    const { session } = this;
    this.cloud = {
      idleMinutes: this.session.idleMinutes,
      service: http.service.name,
      get session() {
        return session.last;
      },
      verdict: (passed, reason) => this.verdict(http, passed, reason),
    };
  }

  get hello() {
    return this.helloInfo;
  }
  get agentUp() {
    return this.session.running !== undefined;
  }

  /** Costs nothing: what its name says of it, and its own words once a session runs. */
  async open(): Promise<Hello> {
    if (this.session.running) await this.queue.run(() => this.meet());
    return this.helloInfo;
  }

  /** The first command of a session reads the screen's size and readies the reads; the later ones find it done. */
  private async meet() {
    const { running } = this.session;
    if (!running || this.met === running) return;
    await this.session
      .send('POST', 'appium/settings', { settings: SETTINGS[this.platform] }, HELLO_MS)
      .catch(orGone);
    const [screen, scale] = await Promise.all([this.screenOf(), this.scale()]);
    this.helloInfo = { ...this.helloInfo, screen: { ...screen, density: scale } };
    this.met = running;
  }

  private async scale() {
    const [script, read] = this.ios
      ? (['mobile: deviceScreenInfo', (a: unknown) => at(a, 'scale')] as const)
      : (['mobile: deviceInfo', (a: unknown) => Number(at(a, 'displayDensity')) / 160] as const);
    const scale = await this.session.execute(script).then(read, orGone);
    return typeof scale === 'number' && scale > 0 ? scale : 1;
  }

  private async screenOf() {
    const [rect, orientation] = await Promise.all([
      this.session.send('GET', 'window/rect'),
      this.session.send('GET', 'orientation'),
    ]);
    const [w, h] = [Number(at(rect, 'width')), Number(at(rect, 'height'))];
    return { w, h, rotation: orientation === 'LANDSCAPE' ? 1 : 0 };
  }

  /** A command in its turn, on a session whose screen is known. */
  private ask<T>(fn: () => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      await this.meet();
      return fn();
    });
  }

  screenNow() {
    if (!this.session.running) return Promise.resolve(undefined);
    return this.ask(async () => ({
      ...(await this.screenOf()),
      density: this.helloInfo.screen.density,
    }));
  }

  tree(): Promise<Tree> {
    return this.ask(() => this.read());
  }

  private async read(): Promise<Tree> {
    const began = Date.now();
    if (this.ios) {
      const xml = String(await this.session.send('GET', 'source'));
      const front = xml.includes('bundleId="') ? undefined : await this.apps.front().catch(orGone);
      return iosTree(xml, front, Date.now() - began);
    }
    const [xml, windows] = await Promise.all([this.session.send('GET', 'source'), this.windows()]);
    return androidTree(String(xml), windows, Date.now() - began);
  }

  private async windows(): Promise<ListedWindow[]> {
    if (!this.listsWindows) return [];
    const listed = await this.session
      .execute('mobile: listWindows', { skipScreenshots: true })
      .catch((e: unknown) => {
        this.listsWindows = false;
        orGone(e);
      });
    return Array.isArray(listed) ? (listed as ListedWindow[]) : [];
  }

  act(action: ActParams, opts: ActOptions = {}): Promise<ActResult> {
    return this.ask(async () => {
      const began = Date.now();
      await (action.kind === 'key' ? this.press(action) : this.touch(action)).catch(
        failedAfterSending,
      );
      return this.after(opts, began);
    });
  }

  private async touch(action: Exclude<ActParams, { kind: 'key' }>) {
    await this.session.send('POST', 'actions', actionsOf(action));
  }

  private async press({ key, modifiers }: Extract<ActParams, { kind: 'key' }>) {
    if (!this.ios) {
      await this.session.execute('mobile: pressKey', androidKey(key, modifiers));
      return;
    }
    const press = iosKey(key, modifiers);
    if (press.button) await this.session.execute('mobile: pressButton', { name: press.button });
    else await this.write(await this.focused(0), must(press.text, 'what the key types'));
  }

  /** What an action's caller asked to be told of the screen after it. */
  private async after(opts: ActOptions, began: number): Promise<ActResult> {
    const wants = opts.read ?? 'none';
    if (opts.settle === false && wants === 'none') return {};
    const { tree, settle } =
      opts.settle === false
        ? { tree: await this.read(), settle: undefined }
        : await untilStill(() => this.read(), opts.before, opts.settle);
    return {
      ...(settle && { settle: { ...settle, ms: Date.now() - began } }),
      hash: tree.hash,
      ...(wants === 'tree' && { tree }),
    };
  }

  /** The element with the keyboard's focus, waited for as long as a tap takes to give it. */
  private async focused(waitMs = FOCUS_MS): Promise<string> {
    const until = Date.now() + waitMs;
    for (;;) {
      const found = await this.session.send('GET', 'element/active').catch((e: unknown) => {
        if (e instanceof DeviceError && e.code === 'NOT_FOUND') return undefined;
        throw e;
      });
      const id = textAt(found, ELEMENT);
      if (id) return id;
      if (Date.now() >= until)
        throw new DeviceError('NO_FOCUS', 'no field has the focus', 'tap the field, then type');
      await pause(300);
    }
  }

  private async write(element: string, text: string) {
    await this.session.send('POST', `element/${element}/value`, { text });
  }

  async typeText(text: string, opts: Parameters<Device['typeText']>[1] = {}): Promise<TextResult> {
    await opts.ready;
    return this.ask(async () => {
      const began = Date.now();
      if (opts.at) await this.touch({ kind: 'tap', ...opts.at }).catch(failedAfterSending);
      const field = await this.focused();
      const focusMs = Date.now() - began;
      const before = opts.replace || opts.secret ? '' : await this.textOf(field);
      await this.fill(field, text, opts.replace ?? false).catch(failedAfterSending);
      const landed = opts.secret ? undefined : await this.textOf(field).catch(orGone);
      const verified = landed === undefined ? undefined : holds(landed, before ?? '', text);
      const submitted = opts.submit ? verified !== false : undefined;
      if (submitted) await this.enter(field);
      return {
        ...(await this.after(opts, began)),
        mode: opts.replace && !this.ios ? 'setText' : 'keys',
        focusMs,
        ...(verified !== undefined && { verified }),
        ...(submitted !== undefined && { submitted }),
        ...(verified === false && { landed }),
      };
    });
  }

  private async fill(field: string, text: string, replace: boolean) {
    // `mobile: replaceElementValue` would be one request less, but a script's argument is masked in no log of a service
    if (replace) await this.session.send('POST', `element/${field}/clear`, {});
    if (text) await this.write(field, text);
  }

  private async enter(field: string) {
    if (this.ios) await this.write(field, '\n');
    else await this.session.execute('mobile: pressKey', androidKey('enter'));
  }

  private async textOf(field: string) {
    const said = await this.session.send(
      'GET',
      `element/${field}/${this.ios ? 'attribute/value' : 'text'}`,
    );
    return typeof said === 'string' ? said : undefined;
  }

  /** In the size asked for, as PNG whatever format was asked for: Appium sends no other. */
  screenshot({ maxPx }: { maxPx?: number | undefined } = {}) {
    return this.ask(async () => {
      const whole = Buffer.from(String(await this.session.send('GET', 'screenshot')), 'base64');
      const data = fitted(whole, maxPx);
      const size = imageSize(data);
      if (!size) throw new DeviceError('INTERNAL', 'the screenshot came without its image');
      return { meta: { ...size, format: 'png' as const, bytes: data.length }, data };
    });
  }

  foreground() {
    if (!this.session.running) return Promise.resolve(undefined);
    return this.ask(() => this.apps.front());
  }

  async dismissKeyboard() {
    await this.ask(() => this.session.execute('mobile: hideKeyboard').catch(orGone));
  }

  /** The device waits for nothing itself: the caller reads again. */
  waitChange() {
    return Promise.resolve(undefined);
  }

  hardware() {
    const { platform, model } = this.helloInfo;
    return Promise.resolve({ platform, controls: [], model, name: model });
  }

  async setClipboard(text: string) {
    const content = Buffer.from(text).toString('base64');
    await this.ask(() => this.session.execute('mobile: setClipboard', { content }));
  }
  async getClipboard() {
    const held = await this.ask(() => this.session.execute('mobile: getClipboard'));
    return typeof held === 'string' ? Buffer.from(held, 'base64').toString() : undefined;
  }

  async setOrientation(rotation: 0 | 1 | 2 | 3) {
    if (rotation > 1)
      throw lacks('the screen turns only to portrait and landscape_left there', 'ask for either');
    await this.turn(rotation === 1 ? 'LANDSCAPE' : 'PORTRAIT');
  }
  private async turn(orientation: string) {
    await this.ask(() => this.session.send('POST', 'orientation', { orientation }));
  }

  async openUrl(url: string, app?: string) {
    const named = app && (this.ios ? { bundleId: app } : { package: app });
    await this.ask(() => this.session.execute('mobile: deepLink', { url, ...named }));
  }

  async launch(app: string) {
    await this.ask(() => this.apps.launch(app));
  }
  launchAlongside() {
    // a session is not begun for a launch: `launch` does it once one runs
  }
  async terminate(app: string) {
    await this.ask(() => this.apps.terminate(app));
  }
  async appRunning(app: string) {
    return this.ask(() => this.apps.isRunning(app));
  }

  async setLocation(latitude: number, longitude: number) {
    assertLatLon(latitude, longitude);
    const script = this.ios ? 'mobile: setSimulatedLocation' : 'mobile: setGeolocation';
    await this.ask(() => this.session.execute(script, { latitude, longitude }));
  }
  /** With no session there is no place to take back: the next one begins on a clean device. */
  async clearLocation() {
    if (!this.session.running) return;
    const script = this.ios ? 'mobile: resetSimulatedLocation' : 'mobile: resetGeolocation';
    await this.ask(() => this.session.execute(script));
  }

  async wallClock() {
    const said = Date.parse(
      String(await this.ask(() => this.session.execute('mobile: getDeviceTime'))),
    );
    if (Number.isNaN(said)) throw new DeviceError('INTERNAL', 'the device did not say its time');
    return said;
  }

  openView(): Promise<never> {
    return Promise.reject(lacks("the system's own views are not opened there"));
  }
  openSettings(): Promise<never> {
    return Promise.reject(lacks('Settings is not opened at a page there'));
  }
  audit(): Promise<never> {
    return Promise.reject(lacks("the platform's own accessibility audit is not run there"));
  }
  logs(): Promise<never> {
    return Promise.reject(lacks("the app's log is not read there", this.kept('the log')));
  }
  crashes(): Promise<never> {
    return Promise.reject(lacks('crash reports are not read there', this.kept('the log')));
  }
  private kept(what: string) {
    const page = this.session.last?.page;
    return page ? `the session's page has ${what}: ${page}` : FILMED;
  }

  /** By the session itself, while it runs: one the service ended keeps the end it had. */
  private async verdict(http: CloudHttp, passed: boolean, reason: string) {
    if (!this.session.running) return;
    const said = http.hide(reason).slice(0, REASON_MAX);
    await this.session.execute(http.service.verdict(passed, said));
  }

  /** The device given back, so that nothing is billed from here on: refused where the service did not say so. */
  async leave() {
    const left = await this.session.end('was ended as its work was over');
    if (left) throw new DeviceError('TIMEOUT', left);
    return undefined;
  }
  async stopAgent() {
    await this.leave();
  }
  close() {
    void this.leave().catch(() => undefined);
  }

  private get ios() {
    return this.platform === 'ios';
  }
}

/** Reads that take in a keyboard and a system alert, and wait little for an app that never rests. */
/** What lies deeper than `snapshotMaxDepth` is left out with no word of it: at 70 and 50, unless asked for more. */
const SETTINGS: Record<Platform, Record<string, unknown>> = {
  // https://github.com/appium/appium-uiautomator2-driver/tree/master/docs/reference (settings)
  android: { enableMultiWindows: true, waitForIdleTimeout: 500, snapshotMaxDepth: 128 },
  // https://appium.github.io/appium-xcuitest-driver/latest/reference/settings/
  ios: {
    respectSystemAlerts: true,
    waitForIdleTimeout: 1,
    // the most that XCTest gives
    snapshotMaxDepth: 62,
    // each costs a question an element, and a long screen seconds
    pageSourceExcludedAttributes: 'visible,accessible',
  },
};

/** What was typed is there: the whole text where nothing stood before, else after what did. */
const holds = (landed: string, before: string, text: string) =>
  landed === text || landed === before + text;

/** What may be missing at a service goes without; a session that is over does not. */
function orGone(e: unknown): undefined {
  if (e instanceof DeviceError && ['DEVICE_GONE', 'CANCELLED', 'OFFLINE'].includes(e.code)) throw e;
  return undefined;
}
