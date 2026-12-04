import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '@appdyno/core';
import { settledScreens } from '../src/screen-settled.js';

describe('the screens a pane reads again by itself', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A follower's screen by its hash, and the reads it asked for, each read begun as a pane begins it. */
  const following = (movingMs?: number) => {
    let screen = 'home';
    const reads: string[] = [];
    const screens = settledScreens(
      () => ({ hash: screen }) as Screen,
      () => {
        reads.push(screen);
        screens.reading();
      },
      () => false,
      movingMs,
    );
    screens.on(true);
    screens.reading();
    return { reads, show: (s: string) => (screen = s), screens };
  };

  it('reads a screen that changed once it stands still, not while it moves into place', async () => {
    const { reads, show, screens } = following(5_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reads).toEqual([]);
    // a push that animates for a second and a half, then stands
    for (let i = 0; i < 5; i++) {
      show(`sliding ${String(i)}`);
      await vi.advanceTimersByTimeAsync(300);
    }
    show('settings');
    await vi.advanceTimersByTimeAsync(1_500);
    expect(reads).toEqual(['settings']);
    screens.on(false);
  });

  it('reads a screen that never stands still every while, as a clock, where the pane asks it', async () => {
    const { reads, show, screens } = following(5_000);
    // a ticker: the screen differs at each look, for twenty seconds
    for (let i = 0; i < 66; i++) {
      show(`tick ${String(i)}`);
      await vi.advanceTimersByTimeAsync(300);
    }
    // it waited 5 s for it to stand, then read, and again each 5 s; before, a person saw the first read only
    expect(reads.length).toBeGreaterThanOrEqual(3);
    expect(reads.length).toBeLessThanOrEqual(4);
    screens.on(false);
    // a pane that reads only what stands, as Data, reads no screen of a ticker
    const still = following();
    for (let i = 0; i < 66; i++) {
      still.show(`tick ${String(i)}`);
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(still.reads).toEqual([]);
    still.screens.on(false);
  });
});
