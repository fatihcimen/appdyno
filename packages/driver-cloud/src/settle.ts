import { pause } from '@appdyno/core';
import {
  NODE_FLAGS,
  Settle,
  type SettleInput,
  type SettleResult,
  type Tree,
} from '@appdyno/protocol';

/** Nothing moved yet: how long a screen is given to begin to. */
const REACTION_MS = 500;
/** Between two reads, beside the time each takes on its way: a read from here to a data centre and back is slow itself. */
const PAUSE_MS = 100;

/** A spinner that turns on the screen: what it waits for is still to come. */
const waits = (t: Tree) =>
  t.nodes.some((n) => n.c === 'ActivityIndicator' && (n.f & NODE_FLAGS.visible) !== 0);

/**
 * Reads the screen until its layout stood still for the quiet window, or the time given is over. `before`: the layout's
 * hash as it was at the action, where the caller knows it, so that a screen that has not begun to change is told from one
 * that has finished.
 */
export async function untilStill(
  read: () => Promise<Tree>,
  before: string | undefined,
  asked: SettleInput | undefined,
): Promise<{ tree: Tree; settle: SettleResult }> {
  const { quietMs, maxMs } = Settle.parse(asked ?? {});
  const began = Date.now();
  let reads = 0;
  let still: { hash: string; since: number } | undefined;
  for (;;) {
    const asOf = Date.now();
    const tree = await read();
    reads++;
    // a read is of the screen as it was once asked for, so stillness counts from there and to there
    if (still?.hash !== tree.hash || waits(tree)) still = { hash: tree.hash, since: asOf };
    const need = tree.hash === before ? Math.max(quietMs, REACTION_MS) : quietMs;
    const from = tree.hash === before ? Math.min(began, still.since) : still.since;
    const settled = reads > 1 && !waits(tree) && asOf - from >= need;
    const ms = Date.now() - began;
    if (settled || ms >= maxMs) return { tree, settle: { settled, ms, reads, quietMs: need } };
    await pause(Math.min(PAUSE_MS, maxMs - ms));
  }
}
