import { must, sleep, type ActOptions, type CrownWord, type DeviceHardware } from '@appdyno/core';
import { DeviceError, type ActParams, type Modifier, type Tree } from '@appdyno/protocol';
import type { RunnerTurn } from './device-ops.js';
import { DirectSim } from './simdirect.js';
import type { HelperProcess } from './simhelper.js';
import { IosSimulatorDevice } from './simulator.js';
import { Simctl } from './simctl.js';
import type { Capture } from './simsettle.js';
import { crownRequest } from './simtouch.js';
import { type RawAx, toTree } from './simtree.js';
import { typeOnWatch } from './watch-keys.js';

/** What draws over a watch's app: the system's alert, and its keyboard; each read as an element of that kind. */
const CAROUSEL = 'com.apple.Carousel';
const KEYBOARD_APP = 'com.apple.QuickboardViewService';
const OVER: Record<string, number> = { [CAROUSEL]: 7, [KEYBOARD_APP]: 19 };
/** How long a read waits for something on the screen: a transition showed nothing for half a second. */
const SHOWN_MS = 3_000;

/** What a window offers on a watch: its crown, pressed and turned. */
const WATCH_CONTROLS = ['crown', 'crownUp', 'crownDown'];

const refused = (what: string, hint?: string) => new DeviceError('UNSUPPORTED', what, hint);

const noRunner = () =>
  refused(
    'a watch simulator has no runner, and this needs one',
    "a watch is read, touched, typed on and pictured by the simulator's helpers, and its crown pressed and turned",
  );

/** A watch's text field reads as no type at all, with the text entry's trait. */
const TEXT_ENTRY = 1n << 18n;
const TEXT_FIELD = 49;
const fieldsByTrait = (raw: RawAx): RawAx => ({
  ...raw,
  ...(raw.a === 0 && BigInt(raw.t ?? '0') & TEXT_ENTRY && { a: TEXT_FIELD }),
  ...(raw.k && { k: raw.k.map(fieldsByTrait) }),
});

/**
 * An element walked by its own accessibility, which gives no automation type (`readOver`), typed by its traits: a button,
 * a keyboard's key, a text; the root by what it is. An alert's button holds its label again, with the button's traits:
 * that copy is left out.
 */
const BY_TRAITS: [bigint, number][] = [
  [TEXT_ENTRY, TEXT_FIELD],
  [1n, 9],
  [1n << 5n, 20],
  [1n << 6n, 48],
];
const typed = (raw: RawAx, root?: number): RawAx => ({
  ...raw,
  a: root ?? BY_TRAITS.find(([t]) => BigInt(raw.t ?? '0') & t)?.[1] ?? 0,
  ...(raw.k && { k: raw.k.filter((k) => !k.l || k.l !== raw.l).map((k) => typed(k)) }),
});

/** The tree of a walk of what `bundle` draws over the app, its root as what that is: an alert, a keyboard. */
export function overTree(raw: RawAx, bundle: string, screen: { w: number; h: number }, ms = 0) {
  const r = toTree(typed(raw, OVER[bundle]), bundle, screen, ms);
  return 'tree' in r ? r.tree : undefined;
}

/**
 * What another process draws, as a window over the app's own, whose read it hides: the app stays the one in front
 * (`overApp`), as under an iPhone's system alert.
 */
export const overTheApp = (over: Tree, app: string | undefined): Tree => {
  const window = must(over.windows[0], 'a window');
  return app && window.pkg !== app
    ? {
        ...over,
        windows: [
          { ...window, pkg: app, active: false, focused: false },
          { ...window, layer: 1 },
        ],
        nodes: over.nodes.map((n) => ({ ...n, w: 1 })),
      }
    : over;
};

/** A watch's own helpers: what another process draws over the app, and the crown. */
class WatchDirect extends DirectSim {
  protected override own(raw: RawAx) {
    return fieldsByTrait(raw);
  }

  /**
   * Its touches are not watched for a report: one the app did not report would go to a runner, which a watch has none of.
   * The touch went, and the read after says what it did.
   */
  override arm() {
    return Promise.resolve(false);
  }

  /**
   * What another process draws over the app at the point: the system's alert, or the keyboard. Undefined where nothing is
   * over it, as Carousel in front with no alert is the watch's own list of apps.
   */
  async over(at: { x: number; y: number }, screen: { w: number; h: number }) {
    const ax = await this.helperAx();
    const a = await ax.call({ op: 'over', ...at }, 10_000);
    if (!a.ok || typeof a.bundle !== 'string' || !(a.bundle in OVER)) return undefined;
    if (a.bundle === CAROUSEL && !(await this.alertUp(ax))) return undefined;
    const tree = overTree(a.tree as RawAx, a.bundle, screen, a.ms);
    return tree && { bundle: a.bundle, tree };
  }

  /** Whether Carousel shows the system's alert: its own read has the alert's window, by its class. */
  private async alertUp(ax: HelperProcess) {
    const a = await ax.call({ op: 'read', bundle: CAROUSEL }, 10_000);
    return a.ok && JSON.stringify(a.tree).includes('"WNUIAlertManagerWindow"');
  }

  async crown(word: CrownWord) {
    const hid = await this.inputHelper();
    if (!hid) throw refused(`the watch's input helper is off: ${this.status().input}`);
    const a = await hid.call(must(crownRequest(word), 'a crown word'), 10_000);
    if (!a.ok)
      throw refused(`the crown did not turn: ${a.error ?? a.refused ?? 'no reason given'}`);
  }
}

/**
 * An Apple Watch simulator, driven by the simulator's helpers alone: XCTest's runner is not built for watchOS here. What a
 * watch has no meaning for is refused by name: a link, a turn, a web view, a probe, a view tree, keys beside home.
 */
export class WatchSimulatorDevice extends IosSimulatorDevice {
  private readonly watch: WatchDirect;

  constructor(serial: string, simctl = new Simctl()) {
    const direct = new WatchDirect(serial);
    super(serial, simctl, direct, { behind: false, watch: true });
    this.watch = direct;
  }

  protected override startAgent(): never {
    throw noRunner();
  }

  /** No runner comes: a control found twice is answered as the helper finds it, as while a runner starts elsewhere. */
  protected override get agentStarting() {
    return true;
  }

  protected override actByRunner(action: ActParams): never {
    throw refused(
      `the watch's input helper did not send this ${action.kind} (${this.direct.status().input}), and a watch has no runner to send it by`,
    );
  }

  /** Refused before the screen is read: a helper is waited for up to 30 s, and what is under it is the runner's alone. */
  override audit(): Promise<never> {
    return Promise.reject(noRunner());
  }

  /** A watch's screen does not turn: refused before any runner is asked to write a turn down. */
  protected override runnerTurn(): RunnerTurn {
    const no = () => Promise.reject(refused("a watch's screen does not turn"));
    return { start: no, now: () => Promise.resolve(undefined), set: no };
  }

  override setOrientation(): Promise<void> {
    return Promise.reject(refused("a watch's screen does not turn"));
  }

  /**
   * What the helper cannot read in the app is another process over it: its alert, or the keyboard. As the keyboard went
   * away, nothing was at the screen's centre for about half a second: a read waits that out.
   */
  protected override async readNow(final = true): Promise<Capture> {
    const end = Date.now() + SHOWN_MS;
    for (;;) {
      const own = await this.reads.read(final);
      if (own) return own;
      const over = await this.overNow();
      if (over) return { tree: overTheApp(over.tree, this.targetApp), busy: false };
      // nothing over the app, which is not in front: what is, as it is
      const front = await this.direct.front();
      const r = front && (await this.direct.read(front));
      if (r && 'tree' in r) return { tree: r.tree, busy: r.busy };
      if (Date.now() >= end)
        throw refused(`the watch showed nothing its read helper could read for ${SHOWN_MS} ms`);
      await sleep(100);
    }
  }

  private async overNow() {
    const { w, h } = must(this.hello, 'the hello').screen;
    return this.watch.over({ x: Math.round(w / 2), y: Math.round(h / 2) }, { w, h });
  }

  async crown(word: CrownWord) {
    await this.queue.run(() => this.watch.crown(word));
  }

  /** Home is the crown's press; a keyboard's keys do not reach a watch's text input, and its other buttons are none of these. */
  override async key(key: string, opts?: ActOptions, modifiers?: Modifier[]) {
    if (key !== 'home')
      throw refused(
        `a watch simulator has no ${key} key`,
        "its keys are home, the crown's press, and the crown's turns; text is typed on the watch's own keyboard",
      );
    return super.key(key, opts, modifiers);
  }

  override typeText(text: string, opts: Parameters<IosSimulatorDevice['typeText']>[1] = {}) {
    return this.queue.run(() =>
      typeOnWatch(text, opts, {
        read: async () => (await this.readNow()).tree,
        keyboard: async () => {
          const over = await this.overNow();
          return over?.bundle === KEYBOARD_APP ? over.tree : undefined;
        },
        tap: async (p) => {
          if (!(await this.direct.send({ kind: 'tap', ...p })))
            this.actByRunner({ kind: 'tap', ...p });
        },
      }),
    );
  }

  override openUrl(): Promise<never> {
    return Promise.reject(refused('a watch simulator takes no link: launch the app instead'));
  }

  override openView(): Promise<never> {
    return Promise.reject(refused('a watch simulator opens none of these views'));
  }

  override views(): Promise<never> {
    return Promise.reject(refused("a watch's views are not read: the view probe is built for iOS"));
  }

  /** By the simulator's own picture: a watch has no runner to take one. */
  override screenshot(opts: Parameters<IosSimulatorDevice['screenshot']>[0] = {}) {
    return this.mirror.screenshot(opts.format ?? 'jpeg', opts.maxPx);
  }

  override async hardware(): Promise<DeviceHardware> {
    return { ...(await super.hardware()), controls: WATCH_CONTROLS };
  }

  override systemTree(): Promise<Tree | undefined> {
    return Promise.resolve(undefined);
  }
}
