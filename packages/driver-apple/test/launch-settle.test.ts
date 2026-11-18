import { describe, expect, it } from 'vitest';
import { settleBy } from '@appdyno/core';
import type { Tree } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { launchSettling } from '../src/simsettle.js';
import type { RawAx } from '../src/simtree.js';
import { app, cell, tree } from './sim-trees.js';

/** The screen as the helper reads it, with what it holds. */
const read = (...k: RawAx[]) => tree(app(...k)).tree;

const spinner: RawAx = { a: 36, v: '1', f: [190, 300, 20, 20] };

/** A launch's or a link's settle on the screens `at` gives from its start, as `launch_app` waits. */
const settleOn = (at: (ms: number) => Tree, maxMs = 3_000) => {
  const start = Date.now();
  return settleBy(
    () => {
      const tree = at(Date.now() - start);
      return Promise.resolve({ hash: tree.hash, tree });
    },
    200,
    maxMs,
    undefined,
    launchSettling(),
  );
};

describe('a launch onto a screen that is not yet still', () => {
  it(
    'waits for a spinner to give way to the content',
    fakeTimed(async () => {
      const r = await settleOn((ms) =>
        read(cell('A', 100), ...(ms < 1_500 ? [spinner] : [cell('Loaded', 300)])),
      );
      expect(r.settled).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(1_700);
      expect(r.screen.tree.nodes.some((n) => n.d === 'Loaded')).toBe(true);
    }),
  );
});
