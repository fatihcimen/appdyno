import { keyOfUsage } from '@appdyno/protocol';
import type {
  DeviceState,
  InputEvent,
  Mirror,
  MirrorCheck,
  MirrorClock,
  MirrorSource,
  ViewerLink,
  ViewerMessage,
  ViewerOrder,
} from '@appdyno/core';

/** A clock run by hand. */
export class FakeClock implements MirrorClock {
  private t = 1_000_000;
  private timers: { at: number; then: () => void }[] = [];

  now = () => this.t;

  after = (ms: number, then: () => void) => {
    const timer = { at: this.t + ms, then };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((x) => x !== timer);
    };
  };

  /** Moves on, running what comes due and what it set off. */
  async advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      await flush();
      const next = this.timers
        .filter((x) => x.at <= end)
        .sort((a, b) => a.at - b.at)
        .shift();
      if (!next) break;
      this.timers = this.timers.filter((x) => x !== next);
      this.t = next.at;
      next.then();
    }
    this.t = end;
    await flush();
  }
}

export const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((r) => setImmediate(r));
};

/** A viewer that says what it is told to say, and keeps what it was sent. */
export class FakeViewer implements ViewerLink {
  sent: ViewerOrder[] = [];
  private listeners: ((m: ViewerMessage) => void)[] = [];
  private exits: ((tail: string) => void)[] = [];
  killed = false;

  send(message: ViewerOrder) {
    this.sent.push(message);
  }

  onMessage(l: (m: ViewerMessage) => void) {
    this.listeners.push(l);
  }

  onExit(l: (tail: string) => void) {
    this.exits.push(l);
  }

  kill() {
    this.killed = true;
  }

  say(op: ViewerMessage['op'], rest: Record<string, unknown> = {}) {
    for (const l of this.listeners) l({ op, ...rest } as ViewerMessage);
  }

  die(tail = '') {
    for (const l of this.exits) l(tail);
  }

  /** What it was sent with this op. */
  of(op: string) {
    return this.sent.filter((m) => m.op === op);
  }
}

/** A device's end, whose answers a test sets. */
export class FakeMirror implements Mirror {
  checkAnswer: MirrorCheck = { ok: true, routes: ['test'] };
  checks = 0;
  opens = 0;
  closes = 0;
  keyframes = 0;
  wakes = 0;
  lit: boolean[] = [];
  openFails: Error | undefined;
  inputs: InputEvent[] = [];
  inputWait: Promise<void> | undefined;
  push: ((s: DeviceState) => void) | undefined;
  holdsThrough: DeviceState | undefined;
  noFirstFrame: Mirror['noFirstFrame'];
  source: MirrorSource = { kind: 'pixels', file: '/x', w: 1, h: 1 };
  tell: ((m: ViewerOrder) => void) | undefined;
  keyOf = keyOfUsage;

  check() {
    this.checks++;
    return Promise.resolve(this.checkAnswer);
  }

  open(_o: unknown, _s: AbortSignal, tell: (m: ViewerOrder) => void): Promise<MirrorSource> {
    this.opens++;
    this.tell = tell;
    if (this.openFails) return Promise.reject(this.openFails);
    return Promise.resolve(this.source);
  }

  keyframe() {
    this.keyframes++;
    return Promise.resolve();
  }

  wake() {
    this.wakes++;
    return Promise.resolve();
  }

  keepLit(on: boolean) {
    this.lit.push(on);
  }

  async input(e: InputEvent) {
    this.inputs.push(e);
    await this.inputWait;
  }

  close() {
    this.closes++;
    return Promise.resolve();
  }

  watch(onChange: (s: DeviceState) => void) {
    this.push = onChange;
    return () => {
      this.push = undefined;
    };
  }
}
