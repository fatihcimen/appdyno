import { describe, expect, it } from 'vitest';
import { settleBy } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { launchSettling } from '../src/simsettle.js';
import type { RawAx } from '../src/simtree.js';
import { app, cell, tree } from './sim-trees.js';

/** The screen as the helper reads it, with what it holds. */
const read = (...k: RawAx[]) => tree(app(...k)).tree;

/** Three slides 200 apart, 7 points on at every 100 ms from `at` 0, the first of them over the side. */
const slides = (at: number, y = 100): RawAx[] =>
  [0, 1, 2].map((i) => ({
    a: 9,
    l: 'Kampanya',
    i: 'slide',
    f: [i * 200 - 190 + ((Math.floor(at / 100) * 7) % 200), y, 180, 40],
  }));
const spinner: RawAx = { a: 36, v: '1', f: [190, 300, 20, 20] };
const logo = (at: number): RawAx => ({
  a: 43,
  i: 'logo',
  f: [150 - at / 20, 400, 100 + at / 10, 60],
});

/** A launch's or a link's settle on the screens `at` gives from its start, as `launch_app` waits. */
const settleOn = (at: (ms: number) => Tree, maxMs = 3_000, settling = launchSettling()) => {
  const start = Date.now();
  return settleBy(
    () => {
      const tree = at(Date.now() - start);
      return Promise.resolve({ hash: tree.hash, tree });
    },
    200,
    maxMs,
    undefined,
    settling,
  );
};

describe('a launch onto a screen that keeps moving', () => {
  it(
    'settles once slides have run longer than a transition, under 1.5 s, and names them',
    fakeTimed(async () => {
      const r = await settleOn((ms) => read(...slides(ms), cell('A', 300)));
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(1_000);
      expect(r.ms).toBeLessThan(1_500);
      expect(r.moving).toBe('slide at y 100-140');
      // the screen it answers with is the newest read, the slides where they are now
      expect(r.screen.tree.nodes.filter((n) => n.id === 'slide')).toHaveLength(3);
    }),
  );

  it(
    'gives the band of the screen the slides lie in, and none where nothing moved by itself',
    fakeTimed(async () => {
      const settling = launchSettling();
      const r = await settleOn((ms) => read(...slides(ms), cell('A', 300)), 3_000, settling);
      expect(r.moving).toBe('slide at y 100-140');
      expect(settling.band?.()).toEqual([100, 140]);
      const still = launchSettling();
      await settleOn(() => read(cell('A', 300)), 3_000, still);
      expect(still.band?.()).toBeUndefined();
    }),
  );

  it(
    'waits for a row that comes beside the slides once they are known',
    fakeTimed(async () => {
      const r = await settleOn((ms) =>
        read(...slides(ms), cell('A', 300), ...(ms >= 1_150 ? [cell('B', 360)] : [])),
      );
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(1_350);
      expect(r.screen.tree.nodes.some((n) => n.d === 'B')).toBe(true);
    }),
  );

  it(
    'rests on the screen a splash gives way to, and learns nothing of the splash',
    fakeTimed(async () => {
      const r = await settleOn((ms) =>
        ms < 600 ? read(logo(ms)) : read(cell('A', 300), cell('B', 360)),
      );
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(800);
      expect(r.moving).toBeUndefined();
      expect(r.screen.tree.nodes.some((n) => n.d === 'B')).toBe(true);
    }),
  );

  it(
    'settles on a part that stops within a second as on a still screen',
    fakeTimed(async () => {
      const r = await settleOn((ms) => read(...slides(Math.min(ms, 700)), cell('A', 300)));
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(900);
      expect(r.moving).toBeUndefined();
    }),
  );

  it(
    'never learns two parts that move, nor one over half the screen',
    fakeTimed(async () => {
      const two = await settleOn((ms) => read(...slides(ms), cell('A', 300), ...slides(ms, 700)));
      expect(two).toMatchObject({ settled: false });
      // a loading skeleton: blocks down most of the screen, each a little aside at every read
      const blocks = (ms: number): RawAx[] =>
        [0, 1, 2, 3, 4, 5, 6, 7].map((j) => ({
          a: 1,
          i: 'block',
          f: [16 + ((Math.floor(ms / 100) * 5) % 40), 100 + j * 80, 300, 60],
        }));
      const large = await settleOn((ms) => read(cell('A', 20), ...blocks(ms)));
      expect(large).toMatchObject({ settled: false });
    }),
  );

  it(
    'waits for a spinner to give way to the content',
    fakeTimed(async () => {
      const r = await settleOn((ms) =>
        read(cell('A', 100), ...(ms < 1_500 ? [spinner] : [cell('Loaded', 300)])),
      );
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(1_700);
      expect(r.screen.tree.nodes.some((n) => n.d === 'Loaded')).toBe(true);
      expect(r.turning).toBeUndefined();
    }),
  );

  it(
    'names a spinner that never stops by its id, else by nothing: its value is no name',
    fakeTimed(async () => {
      const named = await settleOn(() =>
        read(cell('A', 100), { ...spinner, i: 'activity_indicator' }),
      );
      expect(named).toMatchObject({ settled: false, turning: 'activity_indicator' });
      const nameless = await settleOn(() => read(cell('A', 100), spinner));
      expect(nameless).toMatchObject({ settled: false, turning: '' });
    }),
  );
});
