import type { NetworkEntry } from '@appdyno/core';
import { ONE } from './network-body.js';

/** A picture by its path: what an app loads most of, and reads least of when it looks for a fault. */
const IMAGE = /\.(png|jpe?g|gif|webp|heic|heif|avif|svg|ico|bmp)$/i;
/** Failed requests each have a line, to here: past it they are counted. */
const MAX_FAILED = 20;

/** Where a request went: its host, and its path with the names of its query and none of their values. */
export function placeOf(url: string) {
  try {
    const u = new URL(url);
    const names = [...new Set(u.searchParams.keys())];
    return {
      host: u.host,
      path: `${u.pathname}${names.length > 0 ? `?${names.join('&')}` : ''}`,
      image: IMAGE.test(u.pathname),
    };
  } catch {
    return { host: '', path: url, image: false };
  }
}

/** A path with each part that names one thing written `{id}`, so that every order is one endpoint and not one an order. */
export const pathPattern = (path: string) =>
  path
    .split('/')
    .map((p) => (ONE.test(p) ? '{id}' : p))
    .join('/');

/**
 * The endpoint a person's window groups requests by, `GET api.test/orders/{id}`, with a GraphQL one's operation after a
 * dot. Its query is no part of it: the same call asks for another page.
 */
export function endpointKey(e: NetworkEntry, operation?: string) {
  if (!e.url || !URL.canParse(e.url)) return undefined;
  const { host, pathname } = new URL(e.url);
  if (!host) return undefined;
  return `${e.method ?? 'GET'} ${host}${pathPattern(pathname)}${operation ? ` · ${operation}` : ''}`;
}

const failed = (e: NetworkEntry) => !!e.error || (e.status ?? 0) >= 400;
/** The middle of some times, and of an even number of them the middle of its two, as a whole number. */
function median(xs: number[]) {
  const sorted = xs.toSorted((a, b) => a - b);
  const at = sorted.length / 2;
  return Math.round(((sorted[Math.ceil(at) - 1] ?? 0) + (sorted[Math.floor(at)] ?? 0)) / 2);
}
/** Adds one to those of its key. */
function addTo<K, V>(groups: Map<K, V[]>, key: K, one: V) {
  const group = groups.get(key);
  if (group) group.push(one);
  else groups.set(key, [one]);
}
const distinct = <T>(xs: T[]) => [...new Set(xs)];

/** A line of the list, and how many requests it stands for: a host's heading stands for none. */
export type ListLine = { text: string; requests: number };

/**
 * The requests of a capture as few lines as tell them apart, for a reader who pays for each: those that failed or
 * were refused first, each whole, as they are what a list is read for, and one that failed again the same way, as each
 * attempt of a refused connection, folded with how many, and one reason at several places once, with the places; each
 * socket and stream whole; then each host
 * once, with under it each method and path once, a query by its names, and the ones asked several times folded into
 * one line with how many, their statuses and their median time; pictures last, counted. `whole` writes a request's
 * own line, and `mark` what a rule did to it. `named` is the GraphQL operation a request asks for: each operation at
 * one address has its own line, as `POST /graphql · GetCart ×3`, where they would fold into one that tells nothing.
 */
export function compactList(
  entries: NetworkEntry[],
  whole: (e: NetworkEntry) => string,
  mark: (e: NetworkEntry) => string = () => '',
  named: (e: NetworkEntry) => string | undefined = () => undefined,
): ListLine[] {
  const bad = entries.filter(failed);
  // a socket or a stream is one connection whose messages are what is read of it
  const open = entries.filter((e) => !failed(e) && e.kind);
  const good = entries.filter((e) => !failed(e) && !e.kind);
  const images = good.filter((e) => placeOf(e.url ?? '').image);
  const hosts = new Map<string, Map<string, NetworkEntry[]>>();
  for (const e of good) {
    const { host, path, image } = placeOf(e.url ?? '');
    if (image) continue;
    const paths = hosts.get(host) ?? new Map<string, NetworkEntry[]>();
    hosts.set(host, paths);
    const op = named(e);
    const key = `${e.method ?? 'GET'} ${path}${op ? ` · ${op}` : ''}`;
    addTo(paths, key, e);
  }
  const how = (group: NetworkEntry[]) => {
    const all = distinct(group.map(mark));
    return all.length === 1 ? (all[0] ?? '') : '';
  };
  const idsOf = (group: NetworkEntry[]) => {
    let [first, last] = [Infinity, -Infinity];
    for (const { id } of group) {
      if (id === undefined) continue;
      first = Math.min(first, id);
      last = Math.max(last, id);
    }
    return first <= last ? ` (ids ${first} to ${last})` : '';
  };
  // the same failure again, whatever its time: one line, by the last of them; and one reason at several places, as a
  // refused connection to each host of an app that takes no certificate, is said once, with the places
  const again = new Map<string, NetworkEntry[]>();
  for (const e of bad.slice(-MAX_FAILED)) {
    const key = [e.method, e.error ? '' : (e.url ?? e.host), e.status, e.error, mark(e)].join('\n');
    addTo(again, key, e);
  }
  const failure = (group: NetworkEntry[]): ListLine => {
    const e = group.at(-1);
    if (group.length === 1 || !e) return { text: `! ${e ? whole(e) : ''}`, requests: 1 };
    const places = distinct(group.map((g) => g.url ?? g.host ?? ''));
    const times = group.length > places.length ? ` ×${group.length}` : '';
    return {
      text: `! ${e.method ?? 'GET'} ${places.join(', ')}${e.status ? ` ${e.status}` : ''}${times}${e.error ? ` failed: ${e.error}` : ''}${how(group)}${idsOf(group)}`,
      requests: group.length,
    };
  };
  const one = (key: string, group: NetworkEntry[]): ListLine => {
    const [e] = group;
    if (group.length === 1 && e)
      return {
        text: `  ${e.id === undefined ? '' : `${e.id} `}${key}${e.status ? ` ${e.status}` : ''}${e.ms !== undefined ? ` ${e.ms} ms` : ''}${e.bytes !== undefined ? ` ${e.bytes} B` : ''}${how(group)}`,
        requests: 1,
      };
    const statuses = distinct(group.flatMap((g) => (g.status ? [g.status] : []))).join('/');
    return {
      text: `  ${key} ×${group.length}${statuses ? ` ${statuses}` : ''} median ${median(group.map((g) => g.ms ?? 0))} ms${idsOf(group)}${how(group)}`,
      requests: group.length,
    };
  };
  return [
    ...(bad.length > MAX_FAILED
      ? [
          {
            text: `! ${bad.length - MAX_FAILED} more before these: status problem, failed, 4xx or 5xx lists them`,
            requests: bad.length - MAX_FAILED,
          },
        ]
      : []),
    ...[...again.values()].map(failure),
    ...open.map((e) => ({ text: whole(e), requests: 1 })),
    ...[...hosts].flatMap(([host, paths]) => [
      { text: `${host}:`, requests: 0 },
      ...[...paths].map(([key, group]) => one(key, group)),
    ]),
    ...(images.length > 0
      ? [
          {
            text: `images: ${images.length} from ${distinct(images.map((e) => placeOf(e.url ?? '').host)).join(', ')}`,
            requests: images.length,
          },
        ]
      : []),
  ];
}
