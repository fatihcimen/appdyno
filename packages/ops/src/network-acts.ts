import type { NetworkEntry } from '@appdyno/core';
import { activitySince, type ActivityLine } from './activity.js';
import { startOf, theApps, timersOf } from './network-ties.js';
import { MOVES_THE_APP } from './tool-kinds.js';

/** Something done on a device while its requests are captured: when it began, and how long its call took. */
export type Act = { at: number; ms: number };

/** What a request came after: an act, and how long after it began; or the app's own timer, by its beat. */
export type After<A extends Act> = { act: A; ms: number } | { everyMs: number };

/** A request later than this after an act was over is told as none's: by then an app asks on its own. */
const STILL_ITS_MS = 10_000;

/**
 * What each request came after, by its id: the newest act begun before it, as time alone ties the two, and nothing where
 * none was near. One the app asks on a timer is the timer's, whatever act it fell behind.
 */
export function cameAfter<A extends Act>(entries: readonly NetworkEntry[], acts: readonly A[]) {
  const own = entries.filter(theApps);
  const inTime = acts.toSorted((a, b) => a.at - b.at);
  const after = new Map<number, After<A>>();
  for (const e of own) {
    const began = startOf(e);
    const act = inTime.findLast((a) => a.at <= began);
    if (act && began <= act.at + act.ms + STILL_ITS_MS)
      after.set(e.id, { act, ms: began - act.at });
  }
  const timers = timersOf(
    own,
    inTime.map((a) => a.at),
  );
  for (const { ids, everyMs } of timers) for (const id of ids) after.set(id, { everyMs });
  return after;
}

/** Whether a call is one after which an app may ask its server for something: it was done, and not a look alone. */
export const moved = (line: ActivityLine) => line.ok && MOVES_THE_APP.has(line.tool);

/** What a request of a capture came after, as a line of it read whole; none where nothing was done shortly before. */
export function afterLine(serial: string, since: number, entries: NetworkEntry[], id: number) {
  const came = cameAfter(entries, activitySince(serial, since).filter(moved)).get(id);
  if (!came) return [];
  if ('everyMs' in came)
    return [`the app asks for it on a timer, about every ${came.everyMs / 1000} s`];
  return [`${came.ms} ms after ${came.act.done ?? came.act.tool}, by time alone`];
}
