import { androidScreen } from '@appdyno/driver-android';
import type { Device } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { Session } from '../src/session.js';

/** One screen of the app: `layout` is its digest, `words` its text, which the digest leaves out. */
const tree = (layout: string, words = 'Hello'): Tree => ({
  windows: [
    { type: 1, pkg: 'dev.app', layer: 1, b: [0, 0, 1080, 2400], active: true, focused: true },
  ],
  nodes: [
    { p: -1, w: 0, c: 'android.widget.FrameLayout', b: [0, 0, 1080, 2400], f: 17 },
    { p: 0, w: 0, c: 'android.widget.TextView', t: words, b: [0, 100, 1080, 200], f: 17 },
  ],
  truncated: false,
  elapsedMs: 1,
  hash: layout,
});

/** A device whose screen at each moment since it was made is `at(ms)`, each read taking `readMs`. */
function device(at: (ms: number) => Tree, readMs = 10) {
  const start = Date.now();
  const calls = { reads: 0, waits: 0 };
  const d = {
    platform: 'android',
    platformScreen: androidScreen,
    tree: async () => {
      calls.reads++;
      const t = at(Date.now() - start);
      await new Promise((r) => setTimeout(r, readMs));
      return t;
    },
    // the agent's wait, which the settle does not use: a simulator's is the runner's, slower than its reads
    waitChange: () => {
      calls.waits++;
      return Promise.resolve(undefined);
    },
  };
  return { session: new Session(d as unknown as Device, 'dev.app'), calls };
}

// the settle's own gaps and a read's time are counted, not timed: the clock is faked, so a loaded runner is no slower
describe('a screen settling after a launch or a link', () => {
  it(
    'is settled once its layout held for the window, by reads with no fixed wait between two',
    fakeTimed(async () => {
      const { session, calls } = device(() => tree('A'));
      const start = Date.now();
      const r = await session.settle(200, 3_000);
      expect([r.settled, r.screen.hash]).toEqual([true, 'A']);
      // reads of 10 ms each, 40 ms apart, at 0, 50, 100, 150 and 200: the last proves the 200 ms
      expect([calls.reads, Date.now() - start]).toEqual([5, 210]);
      expect(calls).toMatchObject({ waits: 0 });
    }),
  );

  it(
    "counts a slow read's own time towards the window, which it proves up to where it began",
    fakeTimed(async () => {
      // a phone's runner: 250 ms a read, so two reads prove the window where a read, 200 ms and a read did
      const { session, calls } = device(() => tree('A'), 250);
      const start = Date.now();
      const r = await session.settle(200, 3_000);
      expect(r.settled).toBe(true);
      // a read, the settle's 40 ms gap and a read; a fixed 200 ms between the two came to 700, and a third read to 830
      expect([calls.reads, Date.now() - start]).toEqual([2, 250 + 40 + 250]);
    }),
  );

  it(
    'counts the window from the last change of layout',
    fakeTimed(async () => {
      const { session } = device((ms) => tree(ms < 400 ? `moving ${Math.floor(ms / 50)}` : 'B'));
      const start = Date.now();
      const r = await session.settle(200, 3_000);
      expect([r.settled, r.screen.hash]).toEqual([true, 'B']);
      // B first read at 400, and held to the read at 600
      expect(Date.now() - start).toBe(610);
    }),
  );

  it(
    "is settled while only its words change, as an action's settle is",
    fakeTimed(async () => {
      const { session } = device((ms) => tree('A', `tick ${Math.floor(ms / 30)}`));
      expect((await session.settle(200, 3_000)).settled).toBe(true);
    }),
  );

  it(
    'is not settled while its layout keeps moving, and says so at the cap',
    fakeTimed(async () => {
      const { session } = device((ms) => tree(`moving ${Math.floor(ms / 50)}`));
      const start = Date.now();
      const r = await session.settle(200, 800);
      expect(r.settled).toBe(false);
      // the read that began at the cap ends it
      expect(Date.now() - start).toBe(810);
    }),
  );
});
