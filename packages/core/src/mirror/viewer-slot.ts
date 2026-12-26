import type { MirrorClock, MirrorState } from './state.js';
import type { ViewerLink, ViewerStart } from './viewer.js';
import type { ViewerMessage, ViewerOrder } from './viewer-wire.js';
import { statusOrder } from './viewer-orders.js';

const QUIT_MS = 5_000;

/**
 * A session's window: the one it talks to, and the one a stop of the session's own was said in, whose Try Again still
 * reaches the session that stopped.
 */
export class ViewerSlot {
  link: ViewerLink | undefined;
  private toldStopped: ViewerLink | undefined;

  constructor(
    private readonly start: ViewerStart,
    private readonly onMessage: (m: ViewerMessage) => void,
    /** The window went by itself, with what it last said. */
    private readonly onExit: (tail: string) => void,
    /** What waits on the window's answers, and hears when it goes. */
    private readonly waiting: { gone(): void }[],
  ) {}

  async open() {
    const v = await this.start();
    this.link = v;
    v.onMessage((m) => {
      if (v === this.link || (v === this.toldStopped && m.op === 'control')) this.onMessage(m);
    });
    v.onExit((tail) => {
      if (v === this.link) this.onExit(tail);
    });
    return v;
  }

  send(m: ViewerOrder) {
    this.link?.send(m);
  }

  /**
   * A stop no wait clears, come to by the session itself: its window hears why, and what would help, before its
   * goodbye. A hub's room says so where the device stood, with a Try Again that opens it anew.
   */
  tellStopped(s: MirrorState) {
    this.send(statusOrder(s));
    this.toldStopped = this.link;
  }

  /** The window is the session's no more: handed back to be let go, once what waits on it has heard. */
  take() {
    const v = this.link;
    this.link = undefined;
    for (const w of this.waiting) w.gone();
    return v;
  }
}

/** A window's goodbye: one wedged in a framework hears no quit, and one that heard it holds nothing up. */
export function quit(v: ViewerLink | undefined, clock: MirrorClock) {
  if (!v) return;
  v.send({ op: 'quit' });
  v.onExit(clock.after(QUIT_MS, () => v.kill()));
}
