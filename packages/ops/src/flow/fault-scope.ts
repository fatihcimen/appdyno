import type { NetworkEntry } from '@appdyno/core';
import { placeOf } from '../network-list.js';
import { startOf } from '../network-ties.js';
import { endpointOf } from './test-shapes.js';

/** The most endpoints a line names: a page of pictures is no plan to read. */
const NAMED = 6;

/** Some endpoints as a line names them. */
export const named = (keys: readonly string[]) =>
  [...keys.slice(0, NAMED), ...(keys.length > NAMED ? [`${keys.length - NAMED} more`] : [])].join(
    ', ',
  );

/** Why a request is none a sweep takes: its answer is not the server's own, or it has none to change. */
const whyLeft = (e: NetworkEntry) =>
  placeOf(e.url ?? '').image
    ? 'a picture'
    : e.kind || !/^https?:/i.test(e.url ?? '')
      ? 'a stream or a socket'
      : e.how !== undefined && e.how !== 'delayed'
        ? 'a rule answered it'
        : e.inFlight
          ? 'still open'
          : e.error
            ? 'failed in the clean go'
            : 'no status read';

/**
 * What a file called and a sweep takes none of, by why, in the order first called: a person who reads that the sweep
 * broke nothing must see what it never tried. `taken`: the endpoints it could take, within its budget or past it.
 */
export function leftOut(entries: readonly NetworkEntry[], taken: ReadonlySet<string>) {
  const by = new Map<string, Set<string>>();
  for (const e of entries.toSorted((a, b) => startOf(a) - startOf(b))) {
    if (!e.url) continue;
    const key = endpointOf(e);
    if (taken.has(key)) continue;
    const why = whyLeft(e);
    by.set(why, (by.get(why) ?? new Set()).add(key));
  }
  return [...by].map(([why, keys]) => `${why}: ${named([...keys])}`);
}
