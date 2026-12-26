import { randomInt } from 'node:crypto';
import type { NetworkThrottle } from '@appdyno/core';

export const DOWN = 0;
export const UP = 1;

/**
 * The slow network a throttle makes, as the probe makes it: requests at once share one link each way, a wait before
 * each, and a part of them lost. Times are `Date.now()`'s.
 */
export class Link {
  private readonly free = [0, 0];

  /** When `bytes` more have passed the link of `rate` bytes a second that way; now where it has no limit. */
  passed(way: typeof DOWN | typeof UP, rate: number, bytes: number) {
    const now = Date.now();
    if (rate <= 0 || bytes <= 0) return now;
    this.free[way] = Math.max(now, this.free[way] ?? 0) + (bytes / rate) * 1000;
    return this.free[way];
  }

  /** How long a request waits before it goes: the throttle's wait, and its body's time up the link. */
  waitMs(t: NetworkThrottle | undefined, upBytes: number) {
    if (!t) return 0;
    const [min, max] = t.delayMs;
    return randomInt(min, Math.max(min, max) + 1) + this.passed(UP, t.up, upBytes) - Date.now();
  }

  /** Whether the throttle loses this one. */
  static lost(t: NetworkThrottle | undefined) {
    return !!t && t.loss > 0 && randomInt(10_000) < t.loss * 100;
  }
}
