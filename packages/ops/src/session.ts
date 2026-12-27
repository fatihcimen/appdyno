import { AsyncLocalStorage } from 'node:async_hooks';
import {
  DeviceQueue,
  must,
  opStartedAt,
  pause,
  settleBy,
  pictureReader,
  SLIDE_DROPS_TOUCH,
  TRANSITION_MS,
  waitUntil,
  withPictureText,
  type Device,
  type Owner,
  type PictureWords,
  type Screen,
  type ScreenElement,
} from '@appdyno/core';
import { DeviceError, type Tree } from '@appdyno/protocol';
import { appInFront } from './apps-guard.js';
import { lookedUnder, screenFor } from './covered-look.js';
import { unlocked } from './past-lock.js';
import { whileItRuns, type May } from './debug/still.js';
import { InputsSent } from './inputs-sent.js';
import { guardInputs, type InputGuard } from './power.js';
import { shownSize, type Size } from './shown-size.js';
import type { RunningFlight } from './timeline/flight.js';
import type { RunningTimeline } from './timeline/run.js';

/** A phone locks itself about a minute after the last touch: an older read says nothing of the screen a touch will reach. */
const LOOK_MS = 20_000;

/** A read this recent is what the device shows: a client that reads and at once acts pays for one read. */
const FRESH_MS = 150;

/** How long a tree with no words is given before its picture is read for them: a sheet coming in has them by then. */
const WORDS_COME_MS = 400;

/** A read, as of this session's actions (`at`) and of the inputs other sessions had sent its device (`others`). */
type Latest = { screen: Screen; at: number; taken: number; others: number };

/**
 * One device the server drives and what its agent was shown: the screen the diffs are against, the
 * newest read (refs resolve on it while no action came after it) and a count of actions.
 */
/** How many refs' words a session keeps, the newest. */
const REF_WORDS = 2_000;

export class Session {
  /**
   * Reads until `met` holds or the time is up, the last read with it. On the device where the agent has
   * `wait`, so the tree crosses only when the screen changed; else a read every WAIT_GAP_MS.
   */
  until(
    met: (s: Screen) => boolean,
    timeoutMs: number,
  ): Promise<{ screen?: Screen; met: boolean }> {
    return waitUntil(
      {
        // a failed read is no answer: never "gone"
        read: () => this.read().catch(() => undefined),
        changed: async (since, ms) => {
          // what changes on a picture changes nothing a device could wait on
          if (this.wordless) return undefined;
          const r = await this.device.waitChange(since, ms).catch(() => undefined);
          if (!r?.tree) return r && { sig: r.sig, unchanged: true };
          const now = await this.waited(r.tree);
          if (now) this.signed.set(now, r.sig);
          return { sig: r.sig, screen: now };
        },
      },
      met,
      timeoutMs,
    );
  }

  /** What the device's wait said of the screens it gave: a wait from one crosses no tree while it stays. */
  private readonly signed = new WeakMap<Screen, string>();

  /** A tree a wait gave, as a screen; with no app window a dark screen, which only the device's own read wakes. */
  private async waited(tree: Tree) {
    const now = tree.windows.some((w) => w.type === 1)
      ? await this.seen(tree)
      : await this.read().catch(() => undefined);
    if (now) this.remember(now);
    return now;
  }

  /**
   * The screen `ms` after `first`, by the device's own wait where it gave `first`: one that stayed is `first`, and no
   * tree crosses for it. Else a read; undefined where that failed.
   */
  async after(first: Screen, ms: number): Promise<Screen | undefined> {
    const sig = this.signed.get(first);
    const r = sig && (await this.device.waitChange(sig, ms).catch(() => undefined));
    if (r) return r.tree ? this.waited(r.tree) : first;
    await pause(ms);
    return this.read().catch(() => undefined);
  }

  /**
   * What the last settle named beside its screen, as `settleBy` does: what kept moving by itself, and the band of the
   * screen it lies in; or the spinner that kept turning.
   */
  lastSettle: {
    moving?: string | undefined;
    band?: readonly [number, number] | undefined;
    turning?: string | undefined;
  } = {};

  /** This session's reads until the layout has held for `quietMs`, at most `maxMs`, by the platform's word: see `settleBy`. */
  async settle(quietMs: number, maxMs: number) {
    const settling = this.device.platformScreen.settling?.();
    const r = await settleBy(() => this.read(), quietMs, maxMs, undefined, settling);
    this.lastSettle = {
      moving: r.moving,
      band: r.moving === undefined ? undefined : settling?.band?.(),
      turning: r.turning,
    };
    return r;
  }

  // what the agent was shown, and what records: written only by what knows it
  private recording: RunningTimeline | undefined;
  private flying: RunningFlight | undefined;
  private told: ScreenElement[] | undefined;
  private picture: { at: number; data: Buffer } | undefined;
  private actedAt: number | undefined;

  /** What is recording for a timeline: its sources run in this process, and end with it. */
  get timeline() {
    return this.recording;
  }

  /** The timeline now recording, or none once it ended. */
  keepTimeline(t?: RunningTimeline) {
    this.recording = t;
  }

  /** The flight recorder of this device, for as long as a person keeps it on. */
  get flight() {
    return this.flying;
  }

  /** The flight recorder now on, or none once it is off. */
  keepFlight(f?: RunningFlight) {
    this.flying = f;
  }

  /** The screen the agent was shown last: diffs are against it. */
  get shown() {
    return this.told;
  }

  /** The agent was shown this screen: the next diff is against it. */
  show(list: ScreenElement[]) {
    this.told = list;
    for (const e of list) {
      this.refWords.delete(e.ref);
      this.refWords.set(e.ref, e.label);
    }
    // the newest kept: a ref is used on a screen or two after it was shown
    for (const ref of this.refWords.keys()) {
      if (this.refWords.size <= REF_WORDS) break;
      this.refWords.delete(ref);
    }
  }

  /** The words of the refs the agent was shown, for a refusal of one no longer there. */
  readonly refWords = new Map<string, string>();

  /** The version and picture of the last screenshot sent. */
  get shot() {
    return this.picture;
  }

  /** This screenshot was sent now, or with none, the next one is sent whatever it shows. */
  pictured(data?: Buffer) {
    this.picture = data && { at: this.version, data };
  }

  /** What a command line's last session was shown and when it acted, carried into this one. */
  carryOver(saved: { shown?: ScreenElement[] | undefined; lastActionAt?: number | undefined }) {
    this.told = saved.shown;
    this.actedAt = saved.lastActionAt;
  }

  /** Device actions so far. */
  version = 0;
  /** The newest read, whether an action came after it or not: `fresh` is the one that still holds. */
  latest: Latest | undefined;
  /** The newest read of the call it runs in, which a read of another call beside it leaves as it was. */
  private readonly own = new AsyncLocalStorage<{ latest: Latest | undefined }>();

  /** The newest read, for every call and for the one that made it. */
  private keep(latest: Latest | undefined) {
    this.latest = latest;
    const mine = this.own.getStore();
    if (mine) mine.latest = latest;
  }

  /**
   * `action`, and the newest read it made, else the one before it: the screen it aimed at, whatever a read beside it saw
   * meanwhile, as a read made after the touch already has the screen the touch opened.
   */
  async aiming<T>(action: () => Promise<T>): Promise<{ result: T; aimedAt: Screen | undefined }> {
    const mine = { latest: this.latest };
    const result = await this.own.run(mine, action);
    return { result, aimedAt: mine.latest?.at === this.version ? mine.latest.screen : undefined };
  }

  /** Changes to the device's conditions, one at a time: each reads, asks the device, then writes. */
  readonly conditions = new DeviceQueue();

  constructor(
    readonly device: Device,
    appId: string | undefined,
    /** Who answers for what this session leaves on the device; a command line's stays until asked. */
    readonly owner?: Owner,
    /** What every input passes on its way to the device, whichever tool, step or replay sent it. */
    guard?: InputGuard,
    /** The device waits for a person, for this (Face ID, a passcode): they are told, unasked. */
    readonly personNeeded?: (what: string) => void,
    /** Opens a lock behind a saved passcode for the call that met it: whether the read is worth another try. */
    readonly unlock?: () => Promise<boolean>,
    readonly mayTouch: May = () => true,
  ) {
    this.app = appId;
    this.inputs = new InputsSent(device.serial);
    // what its launches hold from now is this session's to let go, as a condition it set is
    if (device.holds) device.holds.owner = owner;
    if (device.addedMedia) device.addedMedia.owner = owner;
    if (guard)
      this.device = guardInputs(
        whileItRuns(device, mayTouch),
        (input) => guard(this, input).then(() => this.inputs.sending()),
        () => this.acted(),
        () => this.inputs.sending(),
      );
  }

  private readonly inputs: InputsSent;

  screenOf(tree: Tree): Screen {
    return screenFor(this, tree);
  }

  /** The last read had no word in its tree: a game, a canvas, anything drawn. */
  wordless = false;
  /** Why such a screen's picture gave no words, if it failed. */
  pictureFailed: string | undefined;
  /** The level that read such a screen's picture. */
  pictureLevel: PictureWords['level'] | undefined;
  /** Reads a picture's words: a test has its own. */
  readWords = pictureReader();

  /** A tree as a screen, with the words of its picture where it has none of its own. */
  async seen(tree: Tree, again = () => this.device.tree()): Promise<Screen> {
    const worded = (x: Screen) => x.list.some((e) => e.label);
    let screen = await lookedUnder(this, this.screenOf(tree));
    // a device that reads its screen by the picture alone has read it already
    if (tree.picture) {
      this.wordless = true;
      this.pictureFailed = undefined;
      this.pictureLevel = tree.picture;
      return screen;
    }
    // a screen on its way in, as a sheet or a page that loads, has no words for a moment where the last had: its
    // picture would be read in the middle of the move, and give words with no control to touch
    if (!worded(screen) && !this.wordless) {
      await pause(WORDS_COME_MS);
      // by the read the tree came from: a look at a dark screen wakes nothing
      const next = await again().catch(() => undefined);
      if (next) screen = this.screenOf((tree = next));
    }
    this.wordless = !worded(screen);
    this.pictureFailed = undefined;
    if (!this.wordless) return screen;
    try {
      const shot =
        (await this.device.mirror.screenshot?.('png')) ??
        (await this.device.screenshot({ format: 'png' }));
      const size = screen.window ?? must(this.device.hello, "the agent's hello").screen;
      const { words, level } = await this.readWords(shot.data);
      this.pictureLevel = level;
      return this.screenOf(withPictureText(tree, words, size));
    } catch (e) {
      this.pictureFailed = (e as Error).message;
      return screen;
    }
  }

  /** A fresh read of the device, remembered as the newest. */
  async read(): Promise<Screen> {
    // another session's input that went while this one read may not be in it
    const others = this.inputs.others();
    // a read that fails has seen nothing: what was read before it says nothing of a screen that now refuses
    const tree = await this.device.tree().catch(async (e: unknown) => {
      this.keep(undefined);
      if (!(e instanceof DeviceError && e.code === 'DEVICE_LOCKED')) throw e;
      if (await unlocked(this)) return this.device.tree();
      throw e;
    });
    const screen = await this.seen(tree);
    this.remember(screen, others);
    return screen;
  }

  /** A read for what watches: a dark or locked screen stays as it is. */
  async look(): Promise<Screen> {
    const asItIs = () => this.device.tree({ asItIs: true });
    const screen = await this.seen(await asItIs(), asItIs);
    this.remember(screen);
    return screen;
  }

  /** The app last seen in front on a read, a prompt over it aside: what a prompt that stands alone in front is over. */
  shownApp: string | undefined;

  remember(screen: Screen, others = this.inputs.others()) {
    this.keep({ screen, at: this.version, taken: Date.now(), others });
    this.shownApp = appInFront(screen.tree, this.device.platformScreen) ?? this.shownApp;
  }

  /** The newest read when no action came after it, else a fresh one. */
  async current(): Promise<Screen> {
    return this.fresh ?? this.read();
  }

  /**
   * The screen in tap units as it stands now, where a turn since the hello, the host's or the app's own, changed it: as
   * the device says, else the hello's turned to the shape a read shows, with no turns, which nothing then read.
   */
  async standing(): Promise<Size & { density: number; rotation?: number }> {
    const now = await this.device.screenNow?.().catch(() => undefined);
    if (now) return now;
    const own = must(this.device.hello, "the agent's hello").screen;
    const window = (await this.current().catch(() => undefined))?.window;
    return { ...must(shownSize(own, window), 'a size'), density: own.density };
  }

  /**
   * What a touch aims by: the screen just now. An app may move things with no action of ours (a row it adds
   * seconds after its launch), and an element is touched where it is, not where an older answer had it.
   */
  async justNow(): Promise<Screen> {
    const l = this.latest;
    return this.fresh && l && Date.now() - l.taken < FRESH_MS ? l.screen : this.read();
  }

  /**
   * A look at the screen before a touch, unless one was just taken: what a device refuses, it refuses here (a locked
   * phone, no window), and nothing reaches a screen nobody has seen.
   */
  async beforeTouch() {
    if (!this.fresh || Date.now() - must(this.latest, 'the last read').taken > LOOK_MS)
      await this.read();
    const slid = this.unsettled;
    this.unsettled = undefined;
    // UIKit drops a touch during a slide, which no read nor the app's idle reports show: its remainder is the only sign
    if (SLIDE_DROPS_TOUCH[this.device.platform] && slid && slid.hash !== this.fresh?.hash)
      await pause(Math.max(0, slid.at + TRANSITION_MS - Date.now()));
  }

  /** The last touch skipped its settle: when it ended, and the screen it was aimed at. */
  private unsettled: { at: number; hash: string | undefined } | undefined;

  /** The touch just made skipped its settle, aimed at the screen `hash`: the next touch waits out a slide. */
  skippedSettle(hash: string | undefined) {
    this.unsettled = { at: Date.now(), hash };
  }

  /** The newest read when it is still the device's screen (no action since, of this session or another), else undefined. */
  get fresh(): Screen | undefined {
    const l = this.latest;
    return l?.at === this.version && l.others === this.inputs.others() ? l.screen : undefined;
  }

  // what tells a death from a leave: written only by what knows which it was
  private app: string | undefined;
  private started: string | undefined;
  private left = false;
  private pid: string | undefined;

  /** The app this session drives, if one is selected. */
  get appId() {
    return this.app;
  }

  /** Selects the app this session drives, or none. */
  select(app: string | undefined) {
    // one a launch started over it is in front on purpose
    if (this.started && this.started !== app) this.left = true;
    this.watch(app);
  }

  /** The app whose end is looked for: the one a launch started last, until it is left on purpose, else the selected. */
  get watchedApp() {
    return this.started ?? this.app;
  }

  private watch(app: string | undefined, started?: string) {
    const was = this.watchedApp;
    this.app = app;
    this.started = started;
    if (this.watchedApp !== was) this.pid = undefined;
  }

  /** The app was left on purpose (a key, Settings, another app, a stop): out of the front, it did not crash. */
  get leftApp() {
    return this.left;
  }

  /** The app was left on purpose, or, with `false`, is in front again; `started`: the app a launch starts. */
  leftTheApp(left = true, started?: string) {
    this.left = left;
    this.watch(this.app, started);
  }

  /** The watched app's process when last looked: another one means it went down and came back. */
  get appPid() {
    return this.pid;
  }

  /** The process `app` was found with, kept where it is the one watched. */
  sawProcess(app: string, pid: string | undefined) {
    if (app === this.watchedApp) this.pid = pid;
  }

  /** The next action asks for the app's process again: it may start anew. `ended`: the app an action of ours ended. */
  forgetProcess(ended?: string) {
    if (ended !== undefined && ended === this.watchedApp) this.leftTheApp();
    this.pid = undefined;
  }

  /** When the op of the last device action began (epoch ms): `read_logs` starts there, with what it set off. */
  get lastActionAt() {
    return this.actedAt;
  }

  /** What the action under way keeps where its app's death cuts it off before it answers: a recording's step. */
  cutOff: (() => void) | undefined;

  /** A device action happened: refs read before it are resolved on a new read. */
  acted() {
    this.version++;
    this.actedAt = opStartedAt() ?? Date.now();
  }
}
