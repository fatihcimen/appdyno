import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { GRAPHQL_NAME, jsonOf } from '@appdyno/flows';

const named = (v: unknown) => (typeof v === 'string' && GRAPHQL_NAME.test(v) ? v : undefined);

/** The GraphQL operation a request's JSON body names, as a client sends one by POST; none where it names none. */
export function bodyOperation(body: string | undefined) {
  // most bodies are no GraphQL, and are not read as JSON to learn it
  if (!body?.includes('"operationName"')) return undefined;
  const json = jsonOf(body)?.value;
  return json !== null && typeof json === 'object' && !Array.isArray(json)
    ? named((json as Record<string, unknown>).operationName)
    : undefined;
}

/** The operation a request's query names, as a persisted query sent by GET does. */
export function queryOperation(url: string | undefined) {
  if (!url?.includes('operationName=')) return undefined;
  try {
    return named(new URL(url).searchParams.get('operationName'));
  } catch {
    return undefined;
  }
}

/** The requests read for their operation in one answer: the latest, and the rest at the reads after it. */
const MAX_READ = 100;

/** The operation each request of a device's capture was found to name, or none, kept until another capture begins. */
const known = new Map<string, { since: number; names: Map<number, string | undefined> }>();

const placeOf = (e: NetworkEntry) => (e.url ?? '').replace(/[?#].*$/, '');

/**
 * The GraphQL operation each request names, for a list that folds by it: from its query, which costs nothing, and from
 * its body where the capture keeps bodies. A body is read from the capture, so only a POST that the list would fold
 * with another at its address, or whose path says graphql, is read, each once, however often the list is asked for.
 */
export async function operations(
  serial: string,
  capture: { since: number; bodies?: boolean | undefined } | undefined,
  entries: NetworkEntry[],
  detail: ((id: number) => Promise<NetworkDetail | undefined>) & {
    many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
  },
): Promise<(e: NetworkEntry) => string | undefined> {
  const byQuery = (e: NetworkEntry) => queryOperation(e.url);
  if (!capture?.bodies) return byQuery;
  const was = known.get(serial);
  const names = was?.since === capture.since ? was.names : new Map<number, string | undefined>();
  known.set(serial, { since: capture.since, names });
  const posts = entries.filter(
    (e) => e.method === 'POST' && e.url && e.id !== undefined && !e.inFlight && !e.error,
  );
  const places = new Map<string, number>();
  for (const e of posts) places.set(placeOf(e), (places.get(placeOf(e)) ?? 0) + 1);
  const unread = posts
    .filter((e) => (places.get(placeOf(e)) ?? 0) > 1 || /graphql/i.test(placeOf(e)))
    .flatMap((e) => (e.id === undefined || names.has(e.id) ? [] : [e.id]))
    .slice(-MAX_READ);
  const got = unread.length > 0 ? await detail.many?.(unread) : undefined;
  // one after another: a capture's folder reads its log for each
  for (const id of unread)
    names.set(id, bodyOperation((got ? got.get(id) : await detail(id))?.requestBody));
  return (e) => byQuery(e) ?? (e.id === undefined ? undefined : names.get(e.id));
}
