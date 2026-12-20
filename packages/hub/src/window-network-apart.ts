import type { NetworkEntry } from '@appdyno/core';
import { GRAPHQL_ERRORS, heardOperations } from '@appdyno/ops';

/** What a row of the list says of its request beside its path, for a person to know it without opening it. */
export type Apart = {
  /** The values of its query that others of its method and path do not share, as `market=34`. */
  apart?: string;
  /** The GraphQL operation it names; and that its answer holds errors, which its status does not say. */
  operation?: string;
  graphqlErrors?: true;
};

/** A value past this is an id or a cursor, which tells a person nothing at a glance, and a row says two at most. */
const MAX_VALUE = 20;
const MAX_PAIRS = 2;

/** Where a request went without its query, with its method, and its query's values by their names. */
function placeOf(e: NetworkEntry) {
  if (!e.url) return undefined;
  try {
    const u = new URL(e.url);
    return { key: `${e.method ?? 'GET'} ${u.origin}${u.pathname}`, query: u.searchParams };
  } catch {
    return undefined;
  }
}

/** A request's operation and its answer's errors, from what the op's list says of both in one text. */
function graphqlOf(said: string | undefined): Apart {
  if (!said) return {};
  const errors = said.endsWith(GRAPHQL_ERRORS);
  const operation = errors ? said.slice(0, -GRAPHQL_ERRORS.length).replace(/, $/, '') : said;
  return { ...(operation && { operation }), ...(errors && { graphqlErrors: true }) };
}

/**
 * The requests of a list, cleaned, each with what tells it from others at its method and path, `named` what the op's
 * list says of a GraphQL one. A hidden value is never said, nor the rest of a query, which the card has whole.
 */
export function toldApart<E extends NetworkEntry>(
  entries: E[],
  named: (e: E) => string | undefined = () => undefined,
): (E & Apart)[] {
  const places = entries.map(placeOf);
  const groups = new Map<string, URLSearchParams[]>();
  for (const p of places) if (p) groups.set(p.key, [...(groups.get(p.key) ?? []), p.query]);
  const differing = new Map<string, string[]>();
  for (const [key, queries] of groups) {
    if (queries.length < 2) continue;
    const names = [...new Set(queries.flatMap((q) => [...q.keys()]))];
    differing.set(
      key,
      names.filter((name) => new Set(queries.map((q) => q.get(name))).size > 1),
    );
  }
  return entries.map((e, i) => {
    const p = places[i];
    const pairs = ((p && differing.get(p.key)) ?? []).flatMap((name) => {
      const value = p?.query.get(name);
      return value && value.length <= MAX_VALUE && !value.includes('•') ? [`${name}=${value}`] : [];
    });
    const apart = pairs.slice(0, MAX_PAIRS).join(' ');
    return { ...e, ...(apart && { apart }), ...graphqlOf(named(e)) };
  });
}

/**
 * The requests of a capture's list, and those a search found past it, with what tells each apart among them all; what
 * the reads of the capture heard its GraphQL ones name, with nothing read for it here.
 */
export function capturedApart(
  serial: string,
  capture: { since: number } | undefined,
  list: { entries: unknown[] },
  past: { found?: unknown[] } = {},
) {
  const found = past.found ?? [];
  const all = toldApart(
    [...list.entries, ...found] as NetworkEntry[],
    capture && heardOperations(serial, capture.since),
  );
  return {
    entries: all.slice(0, list.entries.length),
    ...(past.found && { found: all.slice(list.entries.length) }),
  };
}
