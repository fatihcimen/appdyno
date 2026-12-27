import type { NetworkEntry } from '@appdyno/core';
import { activitySince, type ActivityLine } from './activity.js';
import { actBefore, startOf, theApps, timersOf, type Act, type Operation } from './network-ties.js';
import { MOVES_THE_APP } from './tool-kinds.js';

/** What a request came after: an act, and how long after it began; or none, as it comes at regular intervals. */
export type After<A extends Act> = { act: A; ms: number } | { everyMs: number };

/**
 * What each request came after, by its id: the newest act begun before it, as time alone ties the two, and nothing where
 * none was near, as a report ties them. One that comes at regular intervals is told by those, whatever act it fell
 * behind. `operation`: the GraphQL one a request is known to name.
 */
export function cameAfter<A extends Act>(
  entries: readonly NetworkEntry[],
  acts: readonly A[],
  operation?: Operation,
) {
  const own = entries.filter(theApps);
  const inTime = acts.toSorted((a, b) => a.at - b.at);
  const after = new Map<number, After<A>>();
  for (const e of own) {
    const began = startOf(e);
    const act = actBefore(inTime, began);
    if (act) after.set(e.id, { act, ms: began - act.at });
  }
  const timers = timersOf(
    own,
    inTime.map((a) => a.at),
    operation,
  );
  for (const { ids, everyMs } of timers) for (const id of ids) after.set(id, { everyMs });
  return after;
}

/** Whether a call is one after which an app may ask its server for something: it was done, and not a look alone. */
export const moved = (line: ActivityLine) => line.ok && MOVES_THE_APP.has(line.tool);

/** What a request of a capture came after, as a line of it read whole; none where nothing was done shortly before. */
export function afterLine(
  { serial, since }: { serial: string; since: number },
  entries: NetworkEntry[],
  id: number,
  operation?: Operation,
) {
  const acts = activitySince(serial, since).filter(moved);
  const came = cameAfter(entries, acts, operation).get(id);
  if (!came) return [];
  if ('everyMs' in came)
    return [`comes at regular intervals, about every ${came.everyMs / 1000} s`];
  return [`${came.ms} ms after ${came.act.done ?? came.act.tool}, by time alone`];
}
