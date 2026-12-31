import type { Tree } from '@appdyno/protocol';
import { pause, throwIfCancelled } from '../call.js';
import type { Settling } from './port.js';
import { selectIn, selectOn, type Selectable, type Selector } from './select.js';
import { oneOf, type Touchable } from './touch.js';

/** Reads apart while a screen settles after a launch or a link: a simulator's helper reads in 15-30 ms. */
const SETTLE_POLL_MS = 40;

/**
 * Reads until the screen's layout has held for `quietMs`, at most `maxMs` (after a launch or a link), by an action's
 * settle's rule: a read of another layout starts the window again, other words in the same layout do not, and a read
 * proves the layout still up to when it began. Reads come SETTLE_POLL_MS apart, so a read's own time counts towards
 * the window. Not by the device's `wait`: on a simulator that is the runner's, far slower than its helper's reads.
 * `not`: a layout that is no rest however long it holds, as the screen a launch began on. `settling`: the platform's
 * word on a read: a spinner on it holds the window as a change does, and a part that moves by itself, where the layout
 * digest keeps it, is let go of once the platform knows it, the rest held to the read before it moved; `moving` names
 * that part, and `turning` the spinner that held the window to `maxMs`. `ms`: from the call to the read it answers with.
 */
export async function settleBy<S extends { hash: string; tree?: Tree }>(
  read: () => Promise<S>,
  quietMs: number,
  maxMs: number,
  not?: string,
  settling?: Settling,
): Promise<{ screen: S; settled: boolean; ms: number; moving?: string; turning?: string }> {
  const began = Date.now();
  const end = began + maxMs;
  let screen: S | undefined;
  // the read at the last change: a part that moves by itself is told apart from it, so the rest holds to one read
  let anchor: S | undefined;
  let changedAt = 0;
  let moving: string | undefined;
  for (;;) {
    throwIfCancelled('settle');
    if (screen) await pause(Math.min(SETTLE_POLL_MS, Math.max(0, end - Date.now())));
    const readAt = Date.now();
    const next = await read();
    const turning = next.tree ? settling?.turning(next.tree) : undefined;
    if (turning !== undefined || next.hash !== anchor?.hash) {
      moving =
        turning === undefined && anchor?.tree && next.tree
          ? settling?.moving(anchor.tree, next.tree, readAt, Date.now())
          : undefined;
      if (moving === undefined) {
        changedAt = readAt;
        anchor = next;
      }
    }
    screen = next;
    const ms = Date.now() - began;
    if (next.hash !== not && readAt - changedAt >= quietMs)
      return { screen, settled: true, ms, ...(moving && { moving }) };
    if (Date.now() >= end)
      return { screen, settled: false, ms, ...(turning !== undefined && { turning }) };
  }
}

/** The longest and the shortest a wait's reads stand apart, where the device cannot wait for a change itself. */
const WAIT_GAP_MS = 300;
const WAIT_GAP_LEAST_MS = 60;

/**
 * How long a wait stands still after a read of `readMs`, `waited` ms in: a tenth of what was waited, so what comes soon
 * is answered soon and a long wait costs the device no more than one read each WAIT_GAP_MS; and five times the read, so
 * a slow reader keeps its pace.
 */
const waitGap = (readMs: number, waited: number) =>
  Math.min(WAIT_GAP_MS, Math.max(WAIT_GAP_LEAST_MS, 5 * readMs, waited / 10));

/**
 * Where a wait's screens come from. `read`: a new read, none where it failed, which is no answer. `changed`: the
 * device's own wait until the screen differs from `since`, with the screen it then shows, or `unchanged` when the time
 * ran out first; undefined where the device cannot wait itself, and the rest of the wait is reads.
 */
export type WaitSource<S> = {
  read(): Promise<S | undefined>;
  changed?(
    since: string | undefined,
    timeoutMs: number,
  ): Promise<{ sig: string; screen?: S | undefined; unchanged?: boolean } | undefined>;
};

/**
 * Screens until `met` holds or the time is up, the last one with it. On the device where it can wait, so a tree
 * crosses only when the screen changed; else by reads, `waitGap` apart.
 */
export async function waitUntil<S>(
  from: WaitSource<S>,
  met: (s: S) => boolean,
  timeoutMs: number,
): Promise<{ screen?: S; met: boolean }> {
  const began = Date.now();
  const end = began + timeoutMs;
  let last: S | undefined;
  let sig: string | undefined;
  let onDevice = true;
  for (;;) {
    throwIfCancelled('wait');
    let now: S | undefined;
    if (onDevice) {
      const left = Math.max(0, end - Date.now());
      // a failed or absent wait: poll for the rest of this call
      const r = await from.changed?.(sig, sig === undefined ? 0 : left);
      if (r === undefined) onDevice = false;
      else {
        sig = r.sig;
        if (!r.unchanged) now = r.screen;
        else if (last) return { screen: last, met: false };
      }
    }
    const readAt = Date.now();
    if (!onDevice) now = await from.read();
    if (now) {
      last = now;
      if (met(now)) return { screen: now, met: true };
    }
    const at = Date.now();
    if (at >= end) return { ...(last && { screen: last }), met: false };
    if (!onDevice) await pause(Math.min(waitGap(at - readAt, at - began), end - at));
  }
}

/** What a touch names its element by. */
export type Target = { ref: string } | Selector;

/** The screen just now, and a wait on it: what a session or a device gives an aim. */
export type Reader<S> = {
  now(): Promise<S>;
  until(met: (s: S) => boolean, timeoutMs: number): Promise<{ screen?: S; met: boolean }>;
};

/**
 * How a read gives its elements: the list a selector names one of, the element of a ref, and what the list leaves out
 * as under a panel drawn over it, each with the panel.
 */
export type Reads<S, E> = {
  list(screen: S): E[];
  /** What the list leaves out that has an id and no words, which a selector may name by it. */
  byId?(screen: S): E[];
  byRef(screen: S, ref: string): E | undefined;
  covered?(screen: S): (E & { by: E })[];
};

/**
 * The one element a target names on a read, with the list it is one of, or why none: `ref`, the ref is not there;
 * `none`, nothing matches the selector; `index`, its index is past the last of `hits`; `several`, `hits` stand apart
 * and no index picks one; `unread`, no read came back; `covered`, the ref or the selector names `under`, which a panel
 * drawn over it hides.
 */
export type Sought<S, E> =
  | { element: E; list: E[]; screen: S }
  | {
      miss: 'ref' | 'none' | 'index' | 'several' | 'unread' | 'covered';
      hits: E[];
      screen?: S;
      under?: E & { by: E };
    };

type Aimable = Touchable & Selectable & { ref: string };

/** The one of a selector's matches it names, or why none. */
export function chosen<E extends Aimable>(
  hits: E[],
  index?: number,
): { element: E } | { miss: 'none' | 'index' | 'several' } {
  if (hits.length === 0) return { miss: 'none' };
  if (index !== undefined && index >= hits.length) return { miss: 'index' };
  const element = oneOf(hits, index);
  return element ? { element } : { miss: 'several' };
}

const named = <S, E extends Aimable>(screen: S, target: Selector, reads: Reads<S, E>) =>
  selectOn({ list: reads.list(screen), byId: () => reads.byId?.(screen) ?? [] }, target);

/**
 * A target on one read, as it stands. `only`: the kind an action is for; of several matches with no index, the one of
 * that kind alone is meant, as the field among a label and the field named by it.
 */
export function seekOn<S, E extends Aimable>(
  screen: S,
  target: Target,
  reads: Reads<S, E>,
  only?: (e: E) => boolean,
): Sought<S, E> {
  const list = reads.list(screen);
  const covered = () => reads.covered?.(screen) ?? [];
  const under = (u: (E & { by: E }) | undefined) =>
    u && { miss: 'covered' as const, hits: [], screen, under: u };
  if ('ref' in target) {
    const element = reads.byRef(screen, target.ref);
    if (element) return { element, list, screen };
    return under(covered().find((c) => c.ref === target.ref)) ?? { miss: 'ref', hits: [], screen };
  }
  const all = named(screen, target, reads);
  const kind = only && target.index === undefined && all.length > 1 ? all.filter(only) : [];
  const hits = kind.length === 1 ? kind : all;
  const one = chosen(hits, target.index);
  if ('element' in one) return { ...one, list, screen };
  return (one.miss === 'none' && under(selectIn(covered(), target)[0])) || { ...one, hits, screen };
}

/**
 * A target on the screen just now, and where it is not there, on the screens of the next `waitMs`: a read on a loaded
 * device, or of an app not answering, can come back short of what the last one listed, and a screen may still be
 * coming. A selector is found on a new read; a ref on the one just taken, where it is there.
 */
export async function seek<S, E extends Aimable>(
  reader: Reader<S>,
  target: Target,
  reads: Reads<S, E>,
  waitMs: number,
  only?: (e: E) => boolean,
): Promise<Sought<S, E>> {
  const there = (x: S) => 'element' in seekOn(x, target, reads);
  if ('ref' in target) {
    const first = await reader.now();
    if (there(first)) return seekOn(first, target, reads);
    return seekOn((await reader.until(there, waitMs)).screen ?? first, target, reads);
  }
  const matches = (x: S) => named(x, target, reads).length > 0;
  const { screen } = await reader.until(matches, waitMs);
  return screen ? seekOn(screen, target, reads, only) : { miss: 'unread', hits: [] };
}
