import { bodyHolds, bodyMatch, exactJsonOf, jsonOf } from '@appdyno/flows';
import { bodyOperation } from './network-graphql.js';
import type { HarEntry } from './network-har.js';
import { givenIn } from './network-har-given.js';
import { restOf, sentIn } from './network-har-sent.js';
import { HIDDEN, onceOnly, queryKeys } from './network-har-tells.js';
import { turnsOf, type Turn } from './network-har-turns.js';

/** An answer as it was given: what a rule that gives it again is made of. */
export type Answered = {
  method: string;
  url: string;
  status: number;
  type?: string | undefined;
  body?: string | undefined;
  /** Its headers a rule gives beside its type (`headersGiven`), as `header=` takes each. */
  header?: string[] | undefined;
  /** The GraphQL operation its request named in its body: what tells it from another at the same address. */
  op?: string | undefined;
  /** The pairs of its query that tell it from another request to its address, as `query=` takes them. */
  query?: string | undefined;
  /** What its body held that tells it from another request to its address with its query, as `has=` takes each. */
  has?: string[] | undefined;
  /** Its place among the answers one request got in turn, and how often it is given before the next. */
  turn?: number | undefined;
  times?: number | undefined;
  /**
   * With a turn: the address it is of, which order there it is held to, its place in it, and the place in the file of
   * the first request it answered.
   */
  tried?: { address: number; order: number; place: number; at: number } | undefined;
};

/** The most `has=` a rule is told apart by: the first values that differ, in the body's order. */
const MAX_HAS = 3;

/**
 * The request a rule takes, `host/path`, a part of the path that was hidden (`•••`) as `*`: the live request carries
 * the real one.
 */
export function requestOf(u: URL) {
  const path = u.pathname
    .split('/')
    .map((part) => (wasHidden(part) ? '*' : part))
    .join('/');
  return `${u.host}${path}`;
}

/**
 * The words of a rule that name that request: `requestOf`'s, or its host and a pattern of its path where that holds a
 * `*` of its own, which a rule's first word would take for any run.
 */
export function wordsOf(u: URL): { request: string; regex?: string } {
  if (!u.pathname.includes('*')) return { request: requestOf(u) };
  const parts = u.pathname
    .split('/')
    .map((part) => (wasHidden(part) ? '.*' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  return { request: u.host, regex: parts.join('/') };
}

/** Whether a part of a path was hidden where the file was saved, as the address has it, percent-encoded. */
const wasHidden = (part: string) => {
  try {
    return decodeURIComponent(part).includes(HIDDEN);
  } catch {
    return part.includes(HIDDEN);
  }
};

export type Seen = Answered & {
  keys: string[];
  at: number;
  /** When it was sent and when its answer had come, in ms, where the file says. */
  began: number | undefined;
  ended: number | undefined;
  sent: string | undefined;
  request: HarEntry['request'];
  /** Where it leads, of a redirect, but for what is new in each. */
  to: string | undefined;
  /** The answers that gave way to this one, as one rule gives one. */
  gone: Seen[];
  /** What its own body held, where the rule of its last answer asks for less, so that no other body takes its turn. */
  own?: string[] | undefined;
  /** It goes after the others of its address: `rest`, told from them by what it lacks; `lent`, given to any other body. */
  after?: 'rest' | 'lent';
};

/** An answer's body without what is new in each, as `onceOnly` knows it: two alike but for a time are one answer. */
const steady = (body: string | undefined) => {
  const json = exactJsonOf(body);
  return json
    ? JSON.stringify(json.value, (name, v: unknown) =>
        name !== '' && (typeof v === 'string' || typeof v === 'number') && onceOnly(name, `${v}`)
          ? null
          : v,
      )
    : (body ?? '');
};
const alike = (a: Seen, b: Seen) =>
  a.status === b.status && a.to === b.to && steady(a.body) === steady(b.body);

/** The pairs of a query in one order, as a request that has them in another is the same one. */
const inOneOrder = (query: string | undefined) => query?.split('&').sort().join('&');

/** A request that was answered in more than one way, which nothing in it tells apart: each answer, in their order. */
export type InTurn = { request: string; answers: { at: number; status: number }[] };

/** The requests whose answers gave way to another than theirs, and what they were answered in turn. */
const inTurnOf = (all: Seen[], clean: (text: string) => string): InTurn[] =>
  all.flatMap((s) => {
    const others = s.gone.filter((g) => !alike(g, s));
    if (others.length === 0) return [];
    const { method, query, op, url } = s;
    const at = clean(`${requestOf(new URL(url))}${query ? `?${query}` : ''}`);
    return [
      {
        request: [method, at, op].filter(Boolean).join(' '),
        answers: [...others, s]
          .sort((a, b) => a.at - b.at)
          .map(({ at: place, status }) => ({ at: place, status })),
      },
    ];
  });

/** The most requests answered in turn a message names. */
const MAX_NAMED = 5;

/** Requests answered in turn as a message names them, each answer by its place in the file, as `read` `har` has it. */
export function inTurnSaid(requests: InTurn[]) {
  return firstOf(
    requests.map(({ request, answers }) => {
      const each = answers.map(({ at, status }) => `request ${at}: ${status}`);
      return `${request} (${[...each.slice(0, -1), `last, ${each.at(-1) ?? ''}`].join('; ')})`;
    }),
  );
}

/** The first `MAX_NAMED` of some requests, and how many more there are. */
export function firstOf(said: string[]) {
  const more = said.length - MAX_NAMED;
  return [...said.slice(0, MAX_NAMED), ...(more > 0 ? [`${more} more`] : [])].join('; ');
}

/** What a body no value of its own tells apart is asked by: what it does hold, where it holds what may be asked. */
const ownOf = ({ keys }: Seen) => (keys.length > 0 ? keys.slice(0, MAX_HAS) : undefined);

/**
 * Bodies that nothing tells from the others, all answered alike, each asked by what it holds. One that holds all that
 * another is asked by is that one's too, as its rule takes both: how often either was asked is then not held to.
 */
function eachByItsOwn(untold: Seen[], holds: (s: Seen, key: string) => boolean) {
  const each: Seen[] = [];
  for (const s of untold.toSorted((a, b) => a.keys.length - b.keys.length)) {
    const own = ownOf(s);
    const by = each.find((o) => (o.own ?? []).every((key) => holds(s, key)));
    if (by) by.gone.push(...s.gone, s);
    else each.push({ ...s, has: own, own, after: 'rest', gone: [...s.gone] });
  }
  return each;
}

/**
 * Within the answers to one request, its address, query and operation alike, what tells each from the others: values
 * of its own body, as `has=` reads a body, each the one that the most of the others still alike do not hold, the
 * body's order first among equals, until none is alike; at most `MAX_HAS`. One goes without, and takes what the others
 * do not: the one that nothing tells apart, so that a body none was recorded with is given no answer another body
 * got; the last of several such, which the others of them give way to; or, where each is told apart, the one answered
 * last, as a request for a new id is answered as that address last was.
 *
 * With `exact`, where a request no rule takes fails, a body that was never recorded is such a request: each is asked by
 * what tells it, and the one that nothing tells apart by what it does hold, after the others, as is each of several
 * such that were answered alike. Bodies that made no difference to the answer are asked by none, as one alone at its
 * address is.
 */
function toldApart(same: Seen[], exact: boolean): Seen[] {
  if (same.length === 1) return same;
  const latest = (some: Seen[]) => some.reduce((a, b) => (b.at > a.at ? b : a));
  const goneTo = (one: Seen, others: Seen[]) => [
    ...one.gone,
    ...others.filter((s) => s !== one).flatMap((s) => [...s.gone, s]),
  ];
  const newest = latest(same);
  const alwaysAs = (one: Seen) => (s: Seen) => [...s.gone, s].every((a) => alike(a, one));
  if (exact && same.every(alwaysAs(newest))) return [{ ...newest, gone: goneTo(newest, same) }];
  // each body is read once, and each key made a match once, however many of the others it is held to
  const read = new Map(same.map((o) => [o.sent, jsonOf(o.sent)]));
  const told = same.map((s) => {
    const asked = s.keys.map(bodyMatch);
    let alike = same.filter((o) => o !== s);
    const has: string[] = [];
    while (alike.length > 0 && has.length < MAX_HAS) {
      const left = asked.map((m) => alike.filter((o) => bodyHolds(o.sent, read.get(o.sent), m)));
      const best = left.reduce((b, rest, i) => (rest.length < (left[b]?.length ?? 0) ? i : b), 0);
      const key = s.keys[best];
      if (key === undefined || left[best]?.length === alike.length) break;
      has.push(key);
      alike = left[best] ?? [];
    }
    return { ...s, has: alike.length === 0 ? has : undefined };
  });
  const untold = told.filter((s) => s.has === undefined);
  if (exact && untold.length === 0) return told;
  const rest = latest(untold.length > 0 ? untold : told);
  if (exact && untold.every(alwaysAs(rest))) {
    const holds = (s: Seen, key: string) => bodyHolds(s.sent, read.get(s.sent), bodyMatch(key));
    return [...told.filter((s) => s.has !== undefined), ...eachByItsOwn(untold, holds)];
  }
  const own = rest.has ?? ownOf(rest);
  return [
    ...told.filter((s) => s !== rest && s.has !== undefined),
    {
      ...rest,
      has: exact ? own : undefined,
      own,
      after: untold.length > 0 ? 'rest' : 'lent',
      gone: goneTo(rest, untold),
    },
  ];
}

/** Whether a request answered in turn was more than one, which differ in nothing a rule may ask (`restOf`). */
const differs = ({ gone, request }: Seen, clean: (text: string) => string) => {
  const rest = restOf(request, clean);
  return gone.some((g) => restOf(g.request, clean) !== rest);
};

/** The requests whose last answer any other body at their address is given, as a message names them. */
const lentOf = (all: Seen[], clean: (text: string) => string) =>
  all
    .filter((s) => s.after === 'lent')
    .map((s) => `${s.method} ${clean(requestOf(new URL(s.url)))} (${s.status})`);

/**
 * The answers of a HAR's requests a replay gives, in the order their rules go: one for each request it tells apart, by
 * its method, its address, the pairs of its query `queryKeys` keeps where several answers share the address, the
 * GraphQL operation its body named, and then what its body held (`bodyKeys`), the one answered last of each kept. One
 * whose address has a port comes before one with none, and one with no hidden part before one with; and then a
 * request that names its operation comes before one that does not, one with more of its query before one with less,
 * and one told apart by its body before the one that is not, as the first rule that takes a request wins. `fits`
 * narrows them; `binary` counts the bodies that are no text, `silent` the requests no answer came to, `astray` those
 * whose address does not parse, `part` has those whose answer the file holds only a part of, `bare` those whose answer
 * it says had a body and holds none of, `inOrder` those answered in turn, whose answers rules give in that order
 * (`turnsOf`), `blind` those of them that were several requests no rule can tell apart, `inTurn` those whose other
 * answers no rule gives, and `lent` those whose answer a body never recorded gets, which with `exact` are none. Where
 * they are more than `most`, and not `exact`, the requests with the most answers in turn are given their last alone,
 * until they fit.
 */
export function answersOf(
  entries: HarEntry[],
  clean: (text: string) => string,
  fits: (r: { method: string; url: string; status: number }) => boolean,
  exact = false,
  most = Infinity,
) {
  let binary = 0;
  let silent = 0;
  let astray = 0;
  const [part, bare] = [new Set<string>(), new Set<string>()];
  const seen = new Map<string, Seen>();
  for (const [at, entry] of entries.entries()) {
    const { startedDateTime, time, request, response } = entry;
    const r = {
      // a rule takes a method in any letters: two of them are one request
      method: (request?.method ?? 'GET').toUpperCase(),
      url: request?.url ?? '',
      status: response?.status ?? 0,
    };
    if (!/^https?:\/\//i.test(r.url) || !fits(r)) continue;
    if (!URL.canParse(r.url)) {
      astray++;
      continue;
    }
    if (r.status < 100) {
      silent++;
      continue;
    }
    const given = givenIn(entry, clean);
    if (given.wordless) binary++;
    const u = new URL(r.url);
    const lacks = given.part ? part : given.bare ? bare : undefined;
    lacks?.add(clean(`${r.method} ${requestOf(u)}`));
    const { text: sent, keys } = sentIn(r.method === 'GET' ? undefined : request, clean);
    const op = bodyOperation(sent);
    const query = queryKeys(u, clean);
    const key = JSON.stringify([r.method, requestOf(u), inOneOrder(query), op, keys.toSorted()]);
    const was = seen.get(key);
    // asked twice, it is answered as it was last, in the place it was first; those it took the place of are one list,
    // added to and not copied, as a request a session asks a thousand times would copy it a thousand times
    const gone = was?.gone ?? [];
    if (was) gone.push({ ...was, gone: [] });
    const began = startedDateTime ? Date.parse(startedDateTime) : undefined;
    const ended = began === undefined ? undefined : began + (time ?? 0);
    const { text: body, header, to } = given;
    const answer = { ...r, type: response?.content?.mimeType, body, header, op, query };
    seen.set(key, { ...answer, keys, at, began, ended, sent, request, to, gone });
  }
  const groups = new Map<string, Seen[]>();
  for (const s of seen.values()) {
    const place = requestOf(new URL(s.url));
    const group = JSON.stringify([s.method, place, inOneOrder(s.query), s.op]);
    const same = groups.get(group);
    if (same) same.push(s);
    else groups.set(group, [s]);
  }
  const turns = new Map<Seen, Turn[]>();
  const all = [...groups.values()].flatMap((same, address) => {
    const told = toldApart(same, exact);
    for (const [s, given] of turnsOf(told, address, alike, exact)) turns.set(s, given);
    return told;
  });
  if (!exact) {
    let count = all.reduce((n, s) => n + (turns.get(s)?.length ?? 1), 0);
    for (const [s, { length }] of [...turns].sort(([, a], [, b]) => b.length - a.length)) {
      if (count <= most) break;
      turns.delete(s);
      count -= length - 1;
    }
  }
  // a query tells one apart only where another answer shares its address: each address counted once, not by each
  // answer against all the others
  const shared = new Map<string, number>();
  const placed = all.map((s) => {
    const u = new URL(s.url);
    const place = `${s.method} ${requestOf(u)}`;
    shared.set(place, (shared.get(place) ?? 0) + 1);
    return {
      s,
      place,
      port: Number(!!u.port),
      hidden: u.pathname.split('/').filter(wasHidden).length,
    };
  });
  const asked = (s: Seen) => (s.after ? 0 : (s.has?.length ?? 0));
  const answers = placed
    .map(({ place, ...of }) => ({
      ...of,
      query: (shared.get(place) ?? 0) > 1 ? of.s.query : undefined,
    }))
    .sort(
      (a, b) =>
        // a rule with no port takes a host at any, and one with a hidden part any value of it
        b.port - a.port ||
        a.hidden - b.hidden ||
        Number(!!b.s.op) - Number(!!a.s.op) ||
        (b.query?.length ?? 0) - (a.query?.length ?? 0) ||
        asked(b.s) - asked(a.s),
    )
    .flatMap(({ s, query }): Answered[] => {
      const { method, url, status, type, body, header, op, has } = s;
      const answer = { method, url, status, type, body, header, op, query, has };
      return (turns.get(s) ?? [{}]).map((turn) => ({ ...answer, ...turn }));
    });
  return {
    answers,
    binary,
    silent,
    astray,
    part: [...part],
    bare: [...bare],
    inOrder: inTurnOf(
      all.filter((s) => turns.has(s)),
      clean,
    ),
    blind: inTurnOf(
      all.filter((s) => turns.has(s) && differs(s, clean)),
      clean,
    ),
    inTurn: inTurnOf(
      all.filter((s) => !turns.has(s)),
      clean,
    ),
    lent: lentOf(all, clean),
  };
}
