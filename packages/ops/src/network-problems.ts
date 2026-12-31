import type { NetworkEntry } from '@appdyno/core';
import { graphqlParts } from './network-graphql.js';
import { endpointKey } from './network-list.js';

/** The most requests an answer's data holds: the latest. */
export const MAX_LISTED = 200;

/** What a rule or the throttle ended by itself: how one of these ended says nothing of its server. */
const ENDED_HERE: ReadonlySet<string | undefined> = new Set([
  'mocked',
  'failed',
  'unmatched',
  'lost',
]);

/**
 * A problem, as a person's list paints one: it failed on its way, the server refused it, or its GraphQL answer holds
 * `errors`; and what it ended with is no rule's, no person's and no throttle's doing. One a rule only delayed, changed
 * or held, or that was sent elsewhere or again, is judged by what its server answered. The window's rows have the
 * same rule, in `MVNetworkProblem`.
 */
export const wentWrong = (e: NetworkEntry, errors = false) =>
  !e.made && !ENDED_HERE.has(e.how) && (!!e.error || (e.status ?? 0) >= 400 || errors);

/**
 * What a person's window is told of the whole capture beside the latest it lists: how many requests ended, how many
 * went wrong, each host's of both, each endpoint's with how long its calls took on average and at most, and the latest
 * that went wrong, for its list of them. `said` is what is known of a GraphQL one: its operation, and whether its
 * answer holds errors; those that went wrong by that alone are counted apart as well.
 */
export function windowCounts(
  ended: NetworkEntry[],
  said: (e: NetworkEntry) => ReturnType<typeof graphqlParts> = () => graphqlParts(undefined),
) {
  const hosts: Record<string, [number, number]> = {};
  const all = new Map<string, { n: number; wrong: number; ms: number[] }>();
  const failing: NetworkEntry[] = [];
  let graphql = 0;
  for (const e of ended) {
    const { operation, errors } = said(e);
    const wrong = wentWrong(e, errors) ? 1 : 0;
    if (wrong) failing.push(e);
    if (wrong && !wentWrong(e)) graphql++;
    const key = endpointKey(e, operation);
    if (!key) continue;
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
  return {
    counts: { total: ended.length, failed: failing.length, graphql, hosts, endpoints },
    failing: failing.slice(-MAX_LISTED),
  };
}
