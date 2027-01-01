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

/** Whether a GraphQL answer holds errors: it may come with a 200, and is no failure of HTTP. */
function holdsErrors(body: string | undefined) {
  if (!body?.includes('"errors"')) return false;
  const json = jsonOf(body)?.value;
  // operations sent together are answered in one list
  return (Array.isArray(json) ? (json as unknown[]) : [json]).some((one) => {
    const errors =
      one !== null && typeof one === 'object' ? (one as Record<string, unknown>).errors : undefined;
    return Array.isArray(errors) && errors.length > 0;
  });
}

/** What a list says of a GraphQL answer that holds errors. */
const GRAPHQL_ERRORS = 'GraphQL errors';

/**
 * What a list says of a GraphQL request beside its address: the operation it names, and that its answer holds errors,
 * which its status does not say. None of a request that names no operation and whose path does not say graphql; `got`
 * is asked for of one that is.
 */
export function graphqlSaid(
  url: string | undefined,
  sent: string | undefined,
  got: () => string | undefined,
) {
  const op = bodyOperation(sent) ?? queryOperation(url);
  if (op === undefined && !/graphql/i.test(pathOf(url))) return undefined;
  const said = [op, holdsErrors(got()) ? GRAPHQL_ERRORS : undefined];
  return said.filter((w) => w !== undefined).join(', ') || undefined;
}

/** What a list says of a GraphQL request, in its parts: the operation it names, and whether its answer held errors. */
export function graphqlParts(said: string | undefined) {
  const errors = said?.endsWith(GRAPHQL_ERRORS) === true;
  const operation = errors ? said.slice(0, -GRAPHQL_ERRORS.length).replace(/, $/, '') : said;
  return { operation: operation || undefined, errors };
}

/** The requests read for their operation in one answer: the latest, and the rest at the reads after it. */
const MAX_READ = 100;

/** The operation each request of a device's capture was found to name, or none, kept until another capture begins. */
const known = new Map<string, { since: number; names: Map<number, string | undefined> }>();

/** What a capture's reads found its requests to name, with nothing read for it: a list told again costs no body. */
export function heardOperations(serial: string, since: number) {
  const was = known.get(serial);
  return (e: NetworkEntry) =>
    (was?.since === since && e.id !== undefined ? was.names.get(e.id) : undefined) ??
    queryOperation(e.url);
}

const pathOf = (url = '') => url.replace(/[?#].*$/, '');
const placeOf = (e: NetworkEntry) => pathOf(e.url);
/** One of GraphQL by its address alone: its path says so, or its query names an operation. */
const toGraphql = (e: NetworkEntry) =>
  /graphql/i.test(placeOf(e)) || queryOperation(e.url) !== undefined;
/**
 * A request whose bodies may name an operation or hold its errors: a POST, and a query sent by GET, as one a CDN is to
 * keep. A socket's messages are no answer.
 */
const answered = (e: NetworkEntry): e is NetworkEntry & { id: number } =>
  (e.method === 'POST' || (e.method === 'GET' && !e.kind && toGraphql(e))) &&
  !!e.url &&
  e.id !== undefined &&
  !e.inFlight &&
  !e.error;

/** The answers to a GraphQL address no read of the capture looked in: each may hold errors that its status does not say. */
export function unheardAnswers(serial: string, since: number, entries: NetworkEntry[]) {
  const was = known.get(serial);
  const names = was?.since === since ? was.names : undefined;
  return entries.filter((e) => answered(e) && toGraphql(e) && names?.has(e.id) !== true);
}

/**
 * The GraphQL operation each request names, and whether its answer held errors, for a list that folds by it: from its
 * query, which costs nothing, and from its bodies where the capture keeps them. A body is read from the capture, so
 * only a POST that the list would fold with another at its address, and one that is GraphQL by its address, is read,
 * each once, however often the list is asked for, and the latest `most` of them in one call.
 */
export async function operations(
  serial: string,
  capture: { since: number; bodies?: boolean | undefined } | undefined,
  entries: NetworkEntry[],
  detail: ((id: number) => Promise<NetworkDetail | undefined>) & {
    many?: (ids: number[]) => Promise<Map<number, NetworkDetail>> | undefined;
  },
  most = MAX_READ,
): Promise<(e: NetworkEntry) => string | undefined> {
  const byQuery = (e: NetworkEntry) => queryOperation(e.url);
  if (!capture?.bodies) return byQuery;
  const was = known.get(serial);
  const names = was?.since === capture.since ? was.names : new Map<number, string | undefined>();
  known.set(serial, { since: capture.since, names });
  const may = entries.filter(answered);
  const places = new Map<string, number>();
  for (const e of may) places.set(placeOf(e), (places.get(placeOf(e)) ?? 0) + 1);
  const unread = may
    .filter((e) => (places.get(placeOf(e)) ?? 0) > 1 || toGraphql(e))
    .flatMap((e) => (names.has(e.id) ? [] : [e.id]))
    .slice(-most);
  const urls = new Map(may.map((e) => [e.id, e.url]));
  try {
    const got = unread.length > 0 ? await detail.many?.(unread) : undefined;
    // one after another, where the way reads each by itself
    for (const id of unread) {
      const d = got ? got.get(id) : await detail(id);
      names.set(
        id,
        graphqlSaid(urls.get(id), d?.requestBody, () => d?.responseBody),
      );
    }
  } catch {
    // a name is a label: bodies that cannot be read, as a stop takes them, leave it to the query, and are read again
    // at the next list
  }
  return (e) => (e.id === undefined ? undefined : names.get(e.id)) ?? byQuery(e);
}
