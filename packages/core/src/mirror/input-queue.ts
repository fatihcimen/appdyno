import type { InputEvent } from './port.js';
import type { MirrorSessionOptions } from './session-options.js';
import { realClock, type MirrorClock } from './state.js';
import type { ViewerSaid } from './viewer-wire.js';

/** A device that falls behind this much gets the newest of a drag, and all else that was given. */
const MAX_QUEUED = 64;
/** The longest of a person's pauses a device that fell behind is given again: a longer one is where it catches up. */
const PAUSE_KEPT_MS = 1_000;

const isMove = (e: InputEvent | undefined) => e?.kind === 'touch' && e.p === 1;

/** A key's way down the Mac gave again, as it does some 30 times a second while the key is held. */
const isRepeat = (e: InputEvent, before: InputEvent | undefined) =>
  e.kind === 'key' &&
  e.state === 1 &&
  before?.kind === 'key' &&
  before.state === 1 &&
  before.page === e.page &&
  before.usage === e.usage;

/** An input, and when the person gave it. */
type Given = { e: InputEvent; at: number };

/** A person's input as the viewer says it. */
export function inputOf(m: ViewerSaid<'touch' | 'key' | 'text' | 'button'>): InputEvent {
  switch (m.op) {
    case 'touch':
      return {
        kind: 'touch',
        p: m.p,
        x: m.x,
        y: m.y,
        ...(m.x2 !== undefined && { x2: m.x2, y2: m.y2 }),
        ...(m.wheel === true && { wheel: true }),
      };
    case 'key':
      return { kind: 'key', page: m.page, usage: m.usage, state: m.state };
    case 'text':
      return { kind: 'text', s: m.s };
    case 'button':
      return { kind: 'button', name: m.name };
  }
}

/**
 * Input to a device, one at a time and in order. Moves are all that may be lost, and a held key's repeats where too much
 * waits: the newest move replaces one still waiting, so that a slow device follows the finger and never replays its path.
 */
export class InputQueue {
  private readonly queue: Given[] = [];
  private running = false;
  dropped = 0;
  failed = 0;

  constructor(
    private readonly send: (e: InputEvent) => Promise<void>,
    private readonly clock: MirrorClock = realClock,
  ) {}

  /**
   * A person's input, dropped unless the stream is live: what a pair of windows sends on itself, or a press of what is
   * more than one key, is theirs, and the rest is the device's.
   */
  fromPerson(
    e: InputEvent,
    live: boolean,
    o: Pick<MirrorSessionOptions, 'noInput' | 'takeInput' | 'press' | 'onInput'>,
  ) {
    if (o.noInput || !live) {
      this.dropped++;
      return;
    }
    if (!o.takeInput?.(e) && (e.kind !== 'button' || !o.press?.(e.name))) this.add(e);
    o.onInput?.(e);
  }

  add(e: InputEvent) {
    const given = { e, at: this.clock.now() };
    if (isMove(e) && isMove(this.queue[this.queue.length - 1]?.e)) {
      this.queue[this.queue.length - 1] = given;
      this.dropped++;
    } else {
      // with neither to leave out it grows past its length: a finger's or a key's way up that went missing would leave it
      // down on the device, and a person gives no more of them than they have hands for
      const spare =
        this.queue.length >= MAX_QUEUED
          ? this.queue.findIndex((g, i) => isMove(g.e) || isRepeat(g.e, this.queue[i - 1]?.e))
          : -1;
      if (spare >= 0) {
        this.queue.splice(spare, 1);
        this.dropped++;
      }
      this.queue.push(given);
    }
    if (!this.running) void this.pump();
  }

  /**
   * What waited goes no sooner after the one before it than the person gave it, a pause up to `PAUSE_KEPT_MS`: a
   * simulator held while its keyboard was given a language took the keys typed meanwhile and the click after them at
   * once, and iOS put the click first, so that keys it had not typed yet went into the field clicked.
   */
  private async pump() {
    this.running = true;
    let last: { at: number; sent: number } | undefined;
    for (let g = this.queue.shift(); g; g = this.queue.shift()) {
      if (last && !isMove(g.e)) {
        const wait = Math.min(g.at - last.at, PAUSE_KEPT_MS) - (this.clock.now() - last.sent);
        if (wait > 0) await new Promise<void>((r) => this.clock.after(wait, r));
      }
      last = { at: g.at, sent: this.clock.now() };
      try {
        await this.send(g.e);
      } catch {
        this.failed++;
      }
    }
    this.running = false;
  }
}
