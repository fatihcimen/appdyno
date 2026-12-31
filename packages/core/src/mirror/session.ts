import { MirrorRecording } from './recording.js';
import { MirrorRetries, NO_FIRST_FRAME_MS, WAITING_POLL_MS } from './retries.js';
import { InputQueue } from './input-queue.js';
import { NEEDS, NeedError, type Need } from './need.js';
import type { DeviceState, InputEvent } from './port.js';
import type { MirrorSessionOptions } from './session-options.js';
import {
  realClock,
  type MirrorClock,
  type MirrorState,
  type MirrorStats,
  type MirrorStatus,
} from './state.js';
import type { ViewerOrder, ViewerSaid } from './viewer-wire.js';
import { attachOrder, statusOrder } from './viewer-orders.js';
import { ViewerRequests } from './viewer-requests.js';
import { handleViewerMessage, type ViewerHandlers } from './viewer-handlers.js';
import { quit, ViewerSlot } from './viewer-slot.js';
import { MirrorSight } from './sight.js';

/**
 * One device's mirror: its states, retries, stats and input, written once. What a kind of device does is
 * behind `Mirror`, and what a window does is behind the viewer's messages.
 */
export class MirrorSession {
  private readonly clock: MirrorClock;
  private current: MirrorState = { state: 'connecting' };
  private since: number;
  /** Stands for what is being connected: a later one makes what an earlier one awaits worthless. */
  private run = 0;
  /** Counts the opens asked of the device: the last of them is the one whose stream it holds. */
  private opens = 0;
  private cancelTimer: (() => void) | undefined;
  private abort = new AbortController();
  private readonly retries = new MirrorRetries();
  private zoom: number | undefined;
  private stats: MirrorStats | undefined;
  private picture: { w: number; h: number; codec: string } | undefined;
  private touchedAt: number | undefined;
  private note: string | undefined;
  private readonly input: InputQueue;
  private unwatch: (() => void) | undefined;
  private held = false;
  private readonly sight: MirrorSight;
  private focused = false;
  /** A movie of the stream's own frames, where its source has them. */
  readonly recording = new MirrorRecording(() => this.window.link);
  private closedByPerson = false;
  private encoded = false;
  private refusedNeed: Need | undefined;
  /** Why the stream is ended by choice, and not by a fault: while any is, nothing connects. */
  private readonly holds = new Set<'asleep' | 'measuring' | 'left'>();
  private readonly requests = new ViewerRequests(
    () => this.window.link,
    () => this.o.mirror.sendsWhenStill === true,
  );
  private readonly window: ViewerSlot = new ViewerSlot(
    () => this.o.viewer(),
    (m) => handleViewerMessage(m, this.handlers),
    (tail) => void this.onViewerExit(tail),
    [this.requests, this.recording],
  );
  private finish!: (s: MirrorStatus) => void;
  /** Resolved when the session has stopped, with why. */
  readonly stopped = new Promise<MirrorStatus>((r) => (this.finish = r));

  constructor(private readonly o: MirrorSessionOptions) {
    this.clock = o.clock ?? realClock;
    this.since = this.clock.now();
    this.sight = new MirrorSight(o.mirror, () => this.wakeIfDark());
    this.input = new InputQueue((e) => o.mirror.input(e), this.clock);
  }

  get status(): MirrorStatus {
    return {
      ...this.current,
      since: this.since,
      ...(this.picture && { picture: this.picture }),
      ...(this.stats && { stats: this.stats }),
      ...(this.note && { note: this.note }),
      ...(this.touchedAt && { touchedAt: this.touchedAt }),
      inputDropped: this.input.dropped,
      inputFailed: this.input.failed,
    };
  }

  private set(next: MirrorState) {
    this.held = false;
    this.current = next;
    this.since = this.clock.now();
    this.tellViewerState();
    this.o.onChange?.(this.status);
  }

  private tellViewerState() {
    this.window.send(statusOrder(this.current, this.picture !== undefined));
  }

  async start() {
    this.unwatch = this.o.mirror.watch((s) => this.onDevice(s));
    // beside its window, which says meanwhile that it connects: a phone's screen takes up to 2 s to light
    const awake = this.o.mirror.wake?.().catch(() => undefined);
    if (await this.openViewer()) this.tellViewerState();
    await awake;
    if (this.current.state !== 'stopped') void this.connect();
  }

  /** Ends it all: the viewer, then the stream, as a phone's goodbye takes seconds and no window waits on it. Safe twice. */
  async stop(why: string, need?: Need) {
    if (this.current.state === 'stopped') return;
    this.letGo();
    this.abort.abort();
    this.unwatch?.();
    const v = this.window.take();
    this.set({ state: 'stopped', why, ...(need && { need }) });
    quit(v, this.clock);
    await this.o.mirror.close().catch(() => undefined);
    this.finish(this.status);
  }

  /** A stop of the session's own, said in its window; one a person or the room asked for (`stop`) says nothing. */
  private async giveUp(why: string, need?: Need) {
    if (this.current.state === 'stopped') return;
    this.window.tellStopped({ state: 'stopped', why, ...(need && { need }) });
    await this.stop(why, need);
  }

  raise() {
    this.window.send({ op: 'raise' });
  }

  /** Whether a window shows it: a device kept ready out of sight is asked only for its stream, one at rest for nothing. */
  shown(on: boolean) {
    void this.sight.shown(on).then((still) => still && this.resume('left'));
  }

  /** Left for long: its stream ends, and the session stays with all that runs beside it, until it is shown again. */
  async rest() {
    if (this.current.state === 'stopped') return;
    if (!this.holds.has('measuring')) this.set({ state: 'paused', left: true });
    await this.hold('left');
  }

  /** A word for the window itself: the mark of an agent, a banner, a line of activity. */
  tell(message: ViewerOrder) {
    this.window.send(message);
  }

  /** Its frames are the stream's own, so a movie needs no second encoder. */
  get streamsItsOwn() {
    return this.encoded;
  }

  /** A person asked for a new stream: on a dark screen, what they want is the screen back. */
  askAgain() {
    if (!this.wakeIfDark() && this.current.state !== 'stopped' && !this.holds.size)
      this.renew('a person asked');
  }

  /** A measure from the window has the device to itself until `resume`: resolved once the stream is closed. */
  async pause() {
    if (this.current.state === 'stopped') return;
    this.set({ state: 'paused' });
    await this.hold('measuring');
  }

  /** The stream again, once the measure ended or failed, or the Mac woke: asked for once nothing holds it. */
  resume(why: 'asleep' | 'measuring' | 'left' = 'measuring') {
    if (this.holds.delete(why) && !this.holds.size) void this.connect();
  }

  private async hold(why: 'asleep' | 'measuring' | 'left') {
    if (this.holds.size) return void this.holds.add(why);
    this.holds.add(why);
    this.letGo();
    await this.endStream();
  }

  /** The stream ends on both sides: the window lets go of its source, and the device of its encoder. */
  private endStream() {
    this.window.send({ op: 'detach' });
    return this.o.mirror.close().catch(() => undefined);
  }

  private wakeIfDark() {
    const dark = this.current.state === 'waiting' && this.current.need === 'asleep';
    if (dark) void this.o.mirror.wake?.().catch(() => undefined);
    return dark;
  }

  watch(ms: number, strip: boolean) {
    return this.requests.watch(ms, strip);
  }

  mark() {
    return this.requests.mark();
  }

  /** The same way a person's touch goes. */
  send(e: InputEvent) {
    this.input.add(e);
  }

  /** A click posted to the window itself, by its own event queue: what a mouse does, for an acceptance run. */
  poke(x: number, y: number) {
    this.window.send({ op: 'poke', x, y });
  }

  private async openViewer() {
    try {
      return await this.window.open();
    } catch (e) {
      await this.giveUp((e as Error).message, e instanceof NeedError ? e.need : undefined);
    }
  }

  /** What is under way, connecting or waiting, comes to nothing. */
  private letGo() {
    this.run++;
    this.cancelTimer?.();
  }

  private schedule(ms: number, then: () => void) {
    this.cancelTimer?.();
    this.cancelTimer = this.clock.after(ms, then);
  }

  private async connect() {
    // a window that came back while the stream is held says so, and waits
    if (this.holds.size || this.current.state === 'stopped') {
      this.tellViewerState();
      return;
    }
    const run = ++this.run;
    const stale = () => run !== this.run;
    this.cancelTimer?.();
    if (this.current.state !== 'reconnecting') this.set({ state: 'connecting' });
    let check;
    try {
      check = await this.o.mirror.check(this.o.options);
    } catch (e) {
      if (!stale()) this.onCheckFailed(e);
      return;
    }
    if (stale()) return;
    if (!check.ok) {
      this.waitFor(check.need);
      return;
    }
    this.abort = new AbortController();
    const opened = ++this.opens;
    try {
      const source = await this.o.mirror.open(this.o.options, this.abort.signal, (m) =>
        this.window.send(m),
      );
      if (stale()) {
        // what it opened is no one's: closed, unless a later open has the device's end by now, which a stop leaves none to
        if (opened === this.opens || this.status.state === 'stopped')
          await this.o.mirror.close().catch(() => undefined);
        return;
      }
      this.note = source.note;
      this.encoded = source.encoded === true;
      this.window.send(attachOrder(this.o, source, check.routes, !this.focused, this.zoom));
      if (this.note) this.window.send({ op: 'note', text: this.note });
      this.focused = true;
      this.armFirstFrame(run);
    } catch (e) {
      if (!stale()) this.onCheckFailed(e);
    }
  }

  /** A device's refusal: what a person can clear is waited out, what none can stops it, the rest is tried again. */
  private onCheckFailed(e: unknown) {
    const why = (e as Error).message;
    if (e instanceof NeedError) this.waitFor(e.need);
    else if ((e as { fatal?: boolean }).fatal) void this.giveUp(why);
    else this.reconnect(why);
  }

  private armFirstFrame(run: number) {
    const noFirst = this.o.mirror.noFirstFrame;
    this.schedule(noFirst?.ms ?? NO_FIRST_FRAME_MS, () => {
      if (run !== this.run) return;
      // still attached: a picture that comes after all makes it live
      if (noFirst) this.set({ state: 'waiting', need: noFirst.need });
      else this.renew('no picture came');
    });
  }

  /** Stops and asks again with `check` each second, until it says the way is clear. */
  private waitFor(need: Need) {
    this.letGo();
    if (this.current.state !== 'waiting' || this.current.need !== need)
      this.set({ state: 'waiting', need });
    const run = this.run;
    this.schedule(WAITING_POLL_MS, () => {
      void this.o.mirror.check(this.o.options).then(
        (c) => {
          if (run !== this.run) return;
          if (c.ok) void this.connect();
          else this.waitFor(c.need);
        },
        (e: unknown) => {
          if (run !== this.run) return;
          if ((e as { fatal?: boolean }).fatal) void this.giveUp((e as Error).message);
          else this.waitFor(need);
        },
      );
    });
  }

  private reconnect(why: string, need?: Need) {
    if (this.current.state === 'stopped') return;
    this.run++;
    const next = this.retries.next(why);
    if ('gaveUp' in next) {
      void this.giveUp(next.gaveUp, need);
      return;
    }
    this.set({ state: 'reconnecting', attempt: this.retries.attempt });
    this.schedule(next.waitMs, () => void this.connect());
  }

  /** The stream is ended on both sides, and a new one is asked for. */
  private renew(why: string, need?: Need) {
    void this.endStream().then(() => this.reconnect(why, need));
  }

  private readonly handlers: ViewerHandlers = {
    first: (m) => this.onFirst(m),
    stats: (stats, decoded) => {
      // a viewer's -1 is no reading, and goes no further than here
      this.stats = Object.fromEntries(Object.entries(stats).filter(([, v]) => v !== -1));
      if (decoded > 0) this.retries.decoded();
      this.o.onChange?.(this.status);
    },
    lost: (why, fatal) => this.onLost(why, fatal),
    needKey: (consecutive) => this.onNeedKey(consecutive),
    recorded: (m) => this.recording.onMessage(m),
    input: (e) => this.onInput(e),
    zoom: (scale) => (this.zoom = scale),
    control: (m) => {
      if (m.op === 'sight') this.sight.seen(m.on);
      this.o.onWindow?.(m);
    },
    done: (id, allow, cannot) => this.o.onDone?.(id, allow, cannot),
    marked: (ms) => this.requests.marked(ms),
    watched: (m) => this.requests.watched(m),
    closed: () => (this.closedByPerson = true),
    refused: (need) => (this.refusedNeed = need),
    sleep: () => void this.hold('asleep'),
    wake: () => this.resume('asleep'),
  };

  private onFirst({ w, h, codec }: ViewerSaid<'first'>) {
    this.picture = { w, h, codec };
    this.cancelTimer?.();
    this.retries.attempt = 0;
    if (this.current.state !== 'live') this.set({ state: 'live' });
    else this.o.onChange?.(this.status);
  }

  private onInput(e: InputEvent) {
    this.touchedAt = this.clock.now();
    // a click on a dark window, or a button of its bar pressed, is a person who wants the screen back
    if (e.kind === 'touch' || e.kind === 'button') this.wakeIfDark();
    this.input.fromPerson(e, this.current.state === 'live', this.o);
  }

  private onLost(why: string, fatal: boolean) {
    if (this.current.state === 'stopped' || this.holds.size) return;
    this.letGo();
    // said at once: what comes next may be an agent's whole start
    if (!fatal) this.set({ state: 'reconnecting', attempt: this.retries.attempt + 1 });
    void this.o.mirror
      .close()
      .catch(() => undefined)
      .then(() => {
        if (fatal) void this.giveUp(why);
        else if (this.current.state !== 'stopped') this.afterLoss(why);
      });
  }

  /** Lost, and the device may say why: gone, off, asleep. */
  private afterLoss(why: string) {
    const run = ++this.run;
    void this.o.mirror.check(this.o.options).then(
      (c) => {
        if (run !== this.run) return;
        if (c.ok) this.reconnect(why);
        else this.waitFor(c.need);
      },
      (e: unknown) => {
        if (run === this.run) this.onCheckFailed(e);
      },
    );
  }

  private onNeedKey(consecutive: number) {
    void this.o.mirror.keyframe().catch(() => undefined);
    const next = this.retries.decoderFailed(consecutive);
    if (next === 'renew') this.renew('the decoder failed');
    else if (next) void this.giveUp(next.gaveUp);
  }

  private async onViewerExit(tail: string) {
    this.window.take()?.kill();
    if (this.current.state === 'stopped') return;
    const end = this.retries.ended(this.closedByPerson, this.refusedNeed, this.clock.now(), tail);
    if (end) {
      await this.stop(end.why, end.need);
      return;
    }
    // its connection ended with it, so the far end is made ready again
    this.letGo();
    await this.o.mirror.close().catch(() => undefined);
    if (await this.openViewer()) void this.connect();
  }

  private onDevice(s: DeviceState) {
    const state = this.current.state;
    if (state === 'stopped' || this.holds.size) return;
    if (s === 'reopen') {
      this.letGo();
      void this.endStream().then(() => this.connect());
      return;
    }
    if (s === this.o.mirror.holdsThrough) {
      if (state === 'live') this.set({ state: 'waiting', need: s as Need });
      this.held = state === 'live' || this.held;
      return;
    }
    if (s === 'ok') {
      if (this.held) this.set({ state: 'live' });
      else if (state === 'waiting') void this.connect();
      return;
    }
    if (state === 'waiting' && this.current.need === s) return;
    if (s === 'asleep') this.sight.wentDark();
    // a picture that stops with no reason is no person's to wait for: said, tried again slower each time, not for ever
    if (s === 'picture-stopped') {
      this.window.send({ op: 'note', text: `${NEEDS[s].title}. ${NEEDS[s].fix}` });
      this.renew(`${NEEDS[s].title}. ${NEEDS[s].fix}`, s);
      return;
    }
    void this.endStream();
    this.waitFor(s);
  }
}
