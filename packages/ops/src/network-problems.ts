import type { NetworkEntry } from '@appdyno/core';
import { endpointKey } from './network-list.js';

/** The most requests an answer's data holds: the latest. */
export const MAX_LISTED = 200;

/** A request that went wrong as a person's list marks it: it failed on its way or the server refused it, and no rule made it. */
export const wentWrong = (e: NetworkEntry) => !e.how && (!!e.error || (e.status ?? 0) >= 400);

/**
 * What a person's window is told of the whole capture beside the latest it lists: how many requests ended, how many
 * went wrong, each host's of both, each endpoint's with how long its calls took on average and at most, and the latest
 * that went wrong, for its list of them. `named` is the GraphQL operation a request is known to ask for.
 */
export function windowCounts(
  ended: NetworkEntry[],
  named: (e: NetworkEntry) => string | undefined = () => undefined,
) {
  const hosts: Record<string, [number, number]> = {};
  const all = new Map<string, { n: number; wrong: number; ms: number[] }>();
  for (const e of ended) {
    const key = endpointKey(e, named(e));
    if (!key) continue;
    const wrong = wentWrong(e) ? 1 : 0;
    const host = key.slice(key.indexOf(' ') + 1, key.indexOf('/'));
    const h = (hosts[host] ??= [0, 0]);
    h[0]++;
    h[1] += wrong;
    const one = all.get(key) ?? { n: 0, wrong: 0, ms: [] };
    all.set(key, one);
    one.n++;
    one.wrong += wrong;
    if (e.ms !== undefined) one.ms.push(e.ms);
  }
  const endpoints: Record<string, [number, number, number, number]> = {};
  for (const [key, { n, wrong, ms }] of all) {
    const mean = ms.reduce((a, b) => a + b, 0) / (ms.length || 1);
    endpoints[key] = [n, wrong, Math.round(mean), ms.reduce((a, b) => Math.max(a, b), 0)];
  }
  const wrong = ended.filter(wentWrong);
  return {
    counts: { total: ended.length, failed: wrong.length, hosts, endpoints },
    failing: wrong.slice(-MAX_LISTED),
  };
}
