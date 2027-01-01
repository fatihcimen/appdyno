import { sleep as wait, WEB_PAGE_MS, type ActOptions, type Settling } from '@appdyno/core';
import { Settle, type ActParams, type Tree } from '@appdyno/protocol';
import { Cycling, regionBetween } from './simcycling.js';
import { pageToCome } from './simpage.js';
import {
  actionable,
  hasAlert,
  leftBehind,
  popoverClosing,
  sameContent,
  sameWords,
  stickingOut,
  surrounded,
} from './simtree.js';

type Node = Tree['nodes'][number];

/** One read: `askRunner`, what only the runner can tell of it is yet to be asked. */
export type Capture = { tree: Tree; busy: boolean; byRunner?: boolean; askRunner?: boolean };

/** The spinner that turns on the screen, by its id or its label, never its value; '' with neither. */
export const spinnerOf = (t: Tree) => {
  const n = t.nodes.find((x) => x.c === 'ActivityIndicator' && (x.f & 1) !== 0);
  return n && (n.id ?? n.d ?? '');
};

export const nodesBusy = (t: Tree) => spinnerOf(t) !== undefined;

/**
 * A launch's or a link's settle on iOS: a spinner holds it, and a part of the new screen that moves under itself alone,
 * as a carousel does, holds it no longer once its reads have seen it do so for CYCLE_MS. What it learns goes with it,
 * well within the 5 s a launch may teach for: a splash teaches no tap, whose settle learns by the rule for actions.
 * The band the part lies in is what a link's answer compares the screens beside.
 */
export function launchSettling(): Settling {
  const cycling = new Cycling();
  return {
    turning: spinnerOf,
    moving: (prev, next, readAt, now) => {
      const region = regionBetween(prev.nodes, next.nodes);
      // a change of the whole screen is shown too: it ends what was moving
      return region && cycling.same(region, true, readAt, now) ? region.said : undefined;
    },
    band: () => cycling.band(Date.now()),
  };
}

/** Reads cost about 30 ms here: the settle can look far more often than the runner's 80 ms. */
const POLL_MS = 20;

export const INERT_QUIET_MS = 80;

const FIRST_REACTION_MS = 500;

/**
 * Once something has reacted, stillness for this long ends the wait. A sliding page holds the settle by
 * itself (`stickingOut`), so the window only has to outlast the gaps within a reaction: 120 ms answered with
 * the search bar a push leaves for a moment, 150 and 200 ms did not (0 of 16 answers each).
 */
const REACTED_QUIET_MS = 150;

const ALERT_REACTION_MS = 1_000;

/** A carousel on the new screen sticks out for good: a push's old page is gone well before this. */
const SLIDE_CAP_MS = 1_200;

export const ALERT_WATCH_MS = 800;

export const ALERT_APPEAR_MS = 450;

const ALERT_GONE_MS = 600;

/** What a page that came is settled within, at least, though the action's own time is over. */
const PAGE_SETTLE_MS = 1_000;

/** Settling on the host: the runner's `Settler`, over reads that cost little. */
export async function settle<S>(o: {
  actionAt: number;
  quietMs: number;
  /** How long stillness must last while nothing has reacted yet. */
  firstMs: number;
  /** And once something has: the reaction has begun, only its end is awaited. */
  reactedMs: number;
  maxMs: number;
  pollMs: number;
  before: S | undefined;
  read: () => Promise<S>;
  same: (a: S, b: S) => boolean;
  busy: (s: S) => boolean;
  clock?: () => number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{ settled: boolean; reads: number; last: S; elapsedMs: number }> {
  const clock = o.clock ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadline = o.actionAt + o.maxMs;
  let reads = 0;
  // the layout at the last change, not the last read: a motion slower than the tolerance per read adds up to a move
  let anchor = o.before;
  let changedAt = o.actionAt;
  let reacted = false;
  for (;;) {
    const readStart = clock();
    const next = await o.read();
    reads++;
    const now = clock();
    const busy = o.busy(next);
    const held = anchor !== undefined;
    // a read shows the layout as it was when it began: stillness is proven up to its start only
    if (anchor === undefined || !o.same(next, anchor) || busy) {
      changedAt = readStart;
      reacted ||= held;
      anchor = next;
    }
    const window = reacted ? Math.min(o.quietMs, o.reactedMs) : Math.max(o.quietMs, o.firstMs);
    const settled = held && !busy && readStart - changedAt >= window;
    if (settled || now >= deadline)
      return { settled, reads, last: next, elapsedMs: now - o.actionAt };
    await sleep(Math.max(1, Math.min(o.pollMs, deadline - now)));
  }
}

/** What the settle after an action reads and keeps, of the simulator it runs on. */
export type SettleOn = {
  read: (final: boolean) => Promise<Capture>;
  remember: (t: Tree) => void;
  /** Layouts recently answered, by hash, the last the newest: what an action's `before` names. */
  recent: Map<string, Node[]>;
  width: number;
  /** Time as a settle counts it. */
  clock: () => number;
  /** Until the app has handled the touch just sent. */
  handled: () => Promise<void>;
  /** What is known of this simulator's screen to keep moving by itself. */
  cycling: Cycling;
  /** No action went out in the OWN_MS before this one. */
  rested: boolean;
};

/**
 * The settle and the read an action asked for. `untouched`: nothing moved after an actionable tap; `moved`: the
 * screen is another than before the action.
 */
export async function settleAfter(on: SettleOn, action: ActParams, opts: ActOptions) {
  const want = opts.read ?? 'none';
  const answer = (c: Capture | undefined) => {
    if (c) on.remember(c.tree);
    return {
      ...(want !== 'none' && c && { hash: c.tree.hash }),
      ...(want === 'tree' && c && { tree: c.tree }),
    };
  };
  if (opts.settle === false) {
    if (want === 'none') return { untouched: false, result: answer(undefined) };
    await on.handled();
    return { untouched: false, moved: false, result: answer(await on.read(true)) };
  }
  const { quietMs: asked, maxMs } = Settle.parse(opts.settle ?? {});
  const actionAt = on.clock();
  const before = opts.before ? on.recent.get(opts.before) : undefined;
  const seen = before ?? [...on.recent.values()].pop() ?? [];
  const tap = action.kind === 'tap' ? action : undefined;
  const inert = !!tap && !!before && !actionable(before, tap.x, tap.y);
  const quietMs = inert ? Math.min(asked, INERT_QUIET_MS) : asked;
  // an alert or sheet that came up during the settle is still animating in: a tap on it then is lost;
  // one going away is animating out, and the app's reaction to its button comes after that
  const hadAlert = hasAlert(seen);
  let alertSince: number | undefined = hadAlert ? 0 : undefined;
  let alertGoneAt: number | undefined;
  const stuckBefore = stickingOut(seen, on.width);
  let slideSince: number | undefined;
  // the last read that showed a popover's surround, the one before the tap or one of this settle's, as a read of the
  // runner's may come after the tap's own and still show it
  let surroundedOn = seen;
  // a row our own swipe threw runs as long as a banner does: only what no action of ours set moving is learnt of
  const byItself = on.rested && action.kind !== 'swipe' && action.kind !== 'gesture';
  // what a part known to cycle holds says nothing of the tap: over slides that never stop the alert is watched for
  // as on a still screen. Nor does what has no name, as a list's bar, which the system moves as the list comes up
  const held = (now: Node[], same: (a: Node[], b: Node[]) => boolean) =>
    !!before && same(on.cycling.rest(before, on.clock()), on.cycling.rest(now, on.clock()));
  const unmoved = (now: Node[]) => held(now, sameContent);
  // when a read first had another word on the screen the tap was on, moved nowhere: the app has answered the tap
  let saidAt: number | undefined;
  let readAt = actionAt;
  const read = async (): Promise<Capture> => {
    readAt = on.clock();
    const c = await on.read(false);
    const now = on.clock();
    if (tap && unmoved(c.tree.nodes) && !held(c.tree.nodes, sameWords)) saidAt ??= readAt;
    if (hasAlert(c.tree.nodes)) {
      alertSince ??= now;
      alertGoneAt = undefined;
      if (now - alertSince < ALERT_APPEAR_MS) return { ...c, busy: true };
    } else {
      if (alertSince !== undefined) alertGoneAt = now;
      alertSince = undefined;
      if (alertGoneAt !== undefined && now - alertGoneAt < ALERT_GONE_MS)
        return { ...c, busy: true };
    }
    // a popover's item is answered once the popover has gone, and it is drawn on a while after its surround went
    if (popoverClosing(surroundedOn, c.tree.nodes)) return { ...c, busy: true };
    if (surrounded(c.tree.nodes)) surroundedOn = c.tree.nodes;
    // a push leaves the old page aside, inside the screen, until it ends: only a tap pushes
    // not what is known to cycle: a carousel's slides go over the side at every read
    const rest = on.cycling.rest(c.tree.nodes, now);
    const sliding =
      [...stickingOut(rest, on.width)].some((k) => !stuckBefore.has(k)) ||
      (!!tap && leftBehind(seen, rest, on.width));
    if (sliding) {
      slideSince ??= now;
      if (now - slideSince < SLIDE_CAP_MS) return { ...c, busy: true };
    } else slideSince = undefined;
    return c;
  };
  const rules = {
    clock: on.clock,
    quietMs,
    reactedMs: REACTED_QUIET_MS,
    pollMs: POLL_MS,
    read,
    same: (a: { tree: { nodes: Node[] } }, b: { tree: { nodes: Node[] } }) =>
      on.cycling.same(regionBetween(b.tree.nodes, a.tree.nodes), byItself, readAt, on.clock()),
    busy: (c: { busy: boolean }) => c.busy,
  };
  const r = await settle<Capture | { tree: { nodes: Node[] }; busy: false }>({
    ...rules,
    actionAt,
    // XCTest's tap took 300-600 ms, in which the app reacted before the window began; a direct touch is
    // over in 50 ms, and an alert's button shows its effect only after about 300 ms
    firstMs: inert ? 0 : hadAlert ? ALERT_REACTION_MS : FIRST_REACTION_MS,
    maxMs,
    before: before && { tree: { nodes: before }, busy: false },
  });
  let last = r.last as Capture;
  let { settled, reads } = r;
  let ms = r.elapsedMs;
  const unchanged = unmoved(last.tree.nodes) && !hasAlert(last.tree.nodes);
  // a reaction that began after the settle is at its first frame: it is settled in turn from there, within `budget`
  const settleAgain = async (budget: number) => {
    const again = await settle({
      ...rules,
      actionAt: on.clock(),
      firstMs: REACTED_QUIET_MS,
      maxMs: budget,
      before: last,
    });
    last = again.last;
    settled = again.settled;
    reads += again.reads;
    ms += again.elapsedMs;
  };
  // an actionable tap that moved nothing in the app may have asked the system for something: its
  // alert comes a moment later, while the app is idle. It is asked for as the app handles the tap, so that where a word
  // told when that was, the watch runs from there, over the settle's own wait
  if (tap && !inert && unchanged) {
    const idleAt = Date.now();
    const watched = saidAt === undefined ? 0 : on.clock() - saidAt;
    for (;;) {
      const left = ALERT_WATCH_MS - watched - (Date.now() - idleAt);
      if (left <= 0) break;
      await wait(Math.min(100, left));
      last = await read();
      if (last.byRunner || !unmoved(last.tree.nodes)) break;
    }
    ms += Date.now() - idleAt;
    // a reaction that began after the settle, an alert or the app's own, within what is left of the action's time
    if (!unmoved(last.tree.nodes)) await settleAgain(actionAt + maxMs - on.clock());
  }
  // a web view the tap brought up shows next to nothing until its page comes: watched for it, until WEB_PAGE_MS from the
  // tap (RunnerCore's `SettleTimes.webPageMs`), and settled again from it
  if (tap && !inert && pageToCome(seen, last.tree.nodes)) {
    const at = Date.now();
    while (on.clock() - actionAt < WEB_PAGE_MS && pageToCome(seen, last.tree.nodes)) {
      await wait(100);
      last = await read();
    }
    ms += Date.now() - at;
    if (!pageToCome(seen, last.tree.nodes))
      await settleAgain(Math.max(actionAt + maxMs - on.clock(), PAGE_SETTLE_MS));
  }
  const untouched = unchanged && unmoved(last.tree.nodes);
  // the last look may have left to the runner what only it can tell
  if (want !== 'none' && last.askRunner) last = await on.read(true);
  return {
    untouched,
    // a part that cycles moved by itself: no transition of the touch's
    moved: !sameContent(
      on.cycling.rest(seen, on.clock()),
      on.cycling.rest(last.tree.nodes, on.clock()),
    ),
    result: {
      settle: { settled, ms, reads, quietMs },
      ...answer(last),
    },
  };
}
