import type { NetworkEntry } from '@appdyno/core';
import { heardOperations, queryOperation } from './network-graphql.js';
import { timersIn } from './network-timer.js';

/**
 * When a request began, on its capture's clock: a row that ended has the time it ended and how long it took, and one
 * in flight the time it began, as the probe, appdyno's proxy, a Flutter app's Dart VM and an iPhone's trace write them.
 */
export const startOf = (e: NetworkEntry) => Date.parse(e.at ?? '') - (e.inFlight ? 0 : (e.ms ?? 0));

/** A request as a report names it beside the action that began it: its address with no query, and how it ended. */
export type Named = {
  id: number;
  method: string;
  place: string;
  status?: number;
  failed?: true;
  inFlight?: true;
};

/** Something done on a device while its requests are captured: when it began, and how long its call took. */
export type Act = { at: number; ms: number };

/** A request later than this after an action was over is told as none's: by then an app asks on its own. */
const STILL_ITS_MS = 10_000;

/** The newest of `acts`, the oldest first, that a request begun at `began` came after, in its time: by time alone. */
export function actBefore<A extends Act>(acts: readonly A[], began: number) {
  const act = acts.findLast((a) => a.at <= began);
  return act && began <= act.at + act.ms + STILL_ITS_MS ? act : undefined;
}

/** One action under a capture, by its time on this Mac, and the requests it began, the first `MAX_NAMED`. */
export type Tie = Act & { since: number; requests: Named[] };

/**
 * What came at regular intervals under a capture, by no action: of where, and by which GraphQL operation where one is
 * known, how far apart, when first and last, and by which ids.
 */
export type Timed = {
  since: number;
  method: string;
  place: string;
  operation?: string;
  everyMs: number;
  first: number;
  last: number;
  ids: number[];
};

/** The actions a device keeps the requests of, the newest; and what each keeps of them by name. */
const MAX_TIES = 1_000;
const MAX_NAMED = 200;

/** Each device's actions, the oldest first, of every capture this process saw on it. */
const ties = new Map<string, Tie[]>();
/** The capture whose requests are being tied, by when it began, and its requests tied so far, by id. */
const tying = new Map<string, { since: number; tied: Map<number, Named> }>();

/** What comes at regular intervals, by device, of every capture this process saw on it. */
const timed = new Map<string, Timed[]>();

type Numbered = NetworkEntry & { id: number };

/** A request of the app's: none this Mac sent again, nor a tunnel of HTTPS passed unread, which is a connection. */
export const theApps = (e: NetworkEntry): e is Numbered =>
  e.id !== undefined && e.how !== 'resent' && e.method !== 'CONNECT';

/** A request's host and path, with no query: what is no URL is cut at its query. */
export function addressOf(url = '') {
  try {
    const u = new URL(url);
    return { host: u.host, path: u.pathname };
  } catch {
    return { host: '', path: url.split(/[?#]/)[0] ?? '' };
  }
}

/** Where a request went, as a line names it: its host and path. */
export const placeOf = (url?: string) => {
  const { host, path } = addressOf(url);
  return `${host}${path}`;
};

const named = (e: Numbered): Named => ({
  id: e.id,
  method: e.method ?? 'GET',
  place: placeOf(e.url),
  ...(e.status ? { status: e.status } : {}),
  ...(e.error && { failed: true }),
  ...(e.inFlight && { inFlight: true }),
});

/** The GraphQL operation a request is known to name. */
export type Operation = (e: NetworkEntry) => string | undefined;

/**
 * What comes at regular intervals among an app's requests, each address by its method and the operation it names: four
 * operations sent to one address, a few seconds apart, are no one request that repeats. `began`: when each action began.
 */
export const timersOf = (
  entries: Numbered[],
  began: number[],
  operation: Operation = (e) => queryOperation(e.url),
) =>
  timersIn(
    entries
      .map((e) => ({
        id: e.id,
        key: [e.method ?? 'GET', placeOf(e.url), operation(e) ?? ''].join(' '),
        at: startOf(e),
        ms: e.ms ?? 0,
        ok: !e.error && (e.status ?? 0) < 400,
      }))
      .filter((a) => !Number.isNaN(a.at)),
    began,
  );

/** The requests among `entries` at regular intervals, kept as the capture's: a few are seen to be so only in time. */
function onTimer(serial: string, since: number, entries: Numbered[], mine: Tie[]) {
  const timers = timersOf(
    entries,
    mine.map((t) => t.at),
    heardOperations(serial, since),
  ).map(({ key, ...timer }) => {
    const [method = '', place = '', operation] = key.split(' ');
    return { since, method, place, ...(operation && { operation }), ...timer };
  });
  timed.set(serial, [...(timed.get(serial) ?? []).filter((t) => t.since !== since), ...timers]);
  return new Set(timers.flatMap((t) => t.ids));
}

/**
 * Ties each of the app's requests no action holds yet to the action of the capture it came after (`actBefore`), and
 * names again the ones tied, as one in flight before has ended since: each request is one action's, the first that took
 * it, and one begun before the capture's first action, or long after any, is none's. One that comes at regular
 * intervals is no action's, and is let go of where it was tied before that was seen. What it tied, by the action.
 */
function tieUp(list: Tie[], serial: string, since: number, entries: NetworkEntry[]) {
  let now = tying.get(serial);
  if (now?.since !== since) tying.set(serial, (now = { since, tied: new Map() }));
  const mine = list.filter((t) => t.since === since);
  const taken = new Map<Tie, Numbered[]>();
  const own = entries.filter(theApps);
  const beats = onTimer(serial, since, own, mine);
  for (const e of own) {
    const was = now.tied.get(e.id);
    if (beats.has(e.id)) {
      if (was) for (const t of mine) t.requests = t.requests.filter((r) => r !== was);
      now.tied.delete(e.id);
      continue;
    }
    if (was) {
      Object.assign(was, { status: undefined, failed: undefined, inFlight: undefined }, named(e));
      continue;
    }
    const by = actBefore(mine, startOf(e));
    if (!by) continue;
    const name = named(e);
    now.tied.set(e.id, name);
    if (by.requests.length < MAX_NAMED) by.requests.push(name);
    const its = taken.get(by);
    if (its) its.push(e);
    else taken.set(by, [e]);
  }
  return taken;
}

/**
 * An action was done under the capture that began at `since`: with `entries`, the capture as read once it was, the
 * requests it began, each the first time a read lists it. A capture read only at its stop, as an iPhone's
 * trace, gives none here, and its requests are tied by `tieByTime`.
 */
export function actionBegan(
  serial: string,
  since: number,
  { at, ms }: Act,
  entries: NetworkEntry[] = [],
) {
  const list = ties.get(serial) ?? [];
  const tie: Tie = { since, at, ms, requests: [] };
  list.push(tie);
  ties.set(serial, list.slice(-MAX_TIES));
  return tieUp(list, serial, since, entries).get(tie) ?? [];
}

/**
 * The capture read whole, at its stop or a timeline's end: each request no action holds yet is tied by when it began,
 * as an iPhone's trace is read only then, and those tied are named anew.
 */
export function tieByTime(serial: string, since: number, entries: NetworkEntry[]) {
  tieUp(ties.get(serial) ?? [], serial, since, entries);
}

/**
 * The step an action began under: the last whose call began at or before it and had not ended, as the next call may
 * begin in the very millisecond the one before it ended. -1 for none.
 */
export const stepOfAction = (steps: readonly { began?: number; at: number }[], began: number) =>
  steps.findLastIndex((s) => s.began !== undefined && s.began <= began && began <= s.at);

/** What came at regular intervals under each capture this process saw on the device. */
export const timedOf = (serial: string): readonly Timed[] => timed.get(serial) ?? [];

/** A beat as it is said: whole seconds, but for a short one. */
export const everyOf = (ms: number) =>
  `every ${ms < 3_000 ? ms / 1_000 : Math.round(ms / 1_000)} s`;

/** Every action this process kept on the device, the oldest first, with the requests each began. */
export const tiesOf = (serial: string): readonly Tie[] => ties.get(serial) ?? [];
