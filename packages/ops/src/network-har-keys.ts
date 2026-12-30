import { bodyHolds, bodyMatch, jsonOf } from '@appdyno/flows';
import { bodyOperation } from './network-graphql.js';
import { turnsOf, type Turn } from './network-har-turns.js';
import { hidesUnder } from './network-has.js';
import { isCut } from './network-kept.js';

/** What a HAR file holds of each request and its answer, as far as a rule is made of it. */
export type HarEntry = {
  startedDateTime?: string;
  time?: number;
  request?: { method?: string; url?: string; postData?: { text?: string } };
  response?: {
    status?: number;
    content?: { mimeType?: string; text?: string; encoding?: string; size?: number };
  };
};

/** An answer as it was given: what a rule that gives it again is made of. */
export type Answered = {
  method: string;
  url: string;
  status: number;
  type?: string | undefined;
  body?: string | undefined;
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

/** A hidden value, as an answer or a HAR writes one: a live request carries the real one, which this never matches. */
const HIDDEN = '•••';
/** The most `has=` a rule is told apart by: the first values that differ, in the body's order. */
const MAX_HAS = 3;
/** A value past this long is no key: a text or a blob, which a request seldom repeats as it was. */
const MAX_KEY_VALUE = 100;
/** A key a `has=` path names, as a flow's body match reads it. */
const KEY = /^[\w$-]+$/;

/**
 * A field or a query pair whose value is new at each request, by its name with `_` and `-` left out and in lower case:
 * a time, a random or once-only word, an id of the request itself, a signature of it, or a name of `_` alone, as a
 * cache buster has it.
 */
const ONCE =
  /^(|t|ts|cb|now|time|date|datetime|timestamp|nonce|cnonce|uuid|guid|rand|random|requestid|reqid|traceid|spanid|correlationid|idempotencykey|clientmutationid|cachebuster|sentat|signature|sig)$|(timestamp|nonce|requestid|traceid)$/;
/** A date with its time, as ISO 8601 writes one. */
const MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
/** Seconds or milliseconds since 1970, between 2001 and 2100: a moment, where a count or an id is seldom that long. */
const EPOCH = /^\d{10}(\d{3})?$/;
const YEARS = [Date.UTC(2001, 8, 9), Date.UTC(2100, 0, 1)] as const;

/**
 * Whether a value is one a replay's request carries anew, a moment or a once-only word, by the name it has or by its
 * shape, so that no rule asks it of a live request. A random id with a name that does not say so is kept: such a key
 * misses on a replay, and the request takes the last answer at its address, as a request with no key does.
 */
export function onceOnly(name: string, value: string) {
  if (ONCE.test(name.replace(/[_-]/g, '').toLowerCase()) || MOMENT.test(value)) return true;
  if (!EPOCH.test(value)) return false;
  const ms = value.length === 10 ? Number(value) * 1000 : Number(value);
  return ms >= YEARS[0] && ms < YEARS[1];
}

/**
 * Whether a value can tell one request from another on a replay: none that was hidden, or that the redaction would
 * hide, as a live request carries the real one and a rule's line is read by whoever lists the rules; none new at each
 * request; none across lines; and none too long to be a key.
 */
const keeps = (name: string, value: string, clean: (text: string) => string) =>
  value.length <= MAX_KEY_VALUE &&
  !value.includes(HIDDEN) &&
  // a rule's line is one line: a value across two would be asked as another
  !/[\r\n]/.test(value) &&
  clean(`${name}=${value}`) === `${name}=${value}` &&
  !onceOnly(name, value);

/**
 * Each value of a JSON body by its path, as `has=` names one: a text, a whole number or a truth. None that is under a
 * key that hides all it holds, whose own name says nothing of it.
 */
function leavesOf(
  value: unknown,
  path: string,
  name: string,
  clean: (text: string) => string,
): [path: string, name: string, value: string][] {
  if (Array.isArray(value))
    return value.flatMap((v, i) => leavesOf(v, `${path}[${i}]`, name, clean));
  if (value !== null && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) =>
      KEY.test(k) && !hidesUnder(k, v, clean)
        ? leavesOf(v, path ? `${path}.${k}` : k, k, clean)
        : [],
    );
  const text =
    typeof value === 'string' || typeof value === 'boolean' || Number.isInteger(value)
      ? String(value)
      : undefined;
  return text === undefined || !path ? [] : [[path, name, text]];
}

/** A form's fields, `a=1&b=2`, as a body that is no JSON holds them, each matched by `has=` as the text it is. */
const FORM = /^[\w.$-]+=[^&\s]*(&[\w.$-]+=[^&\s]*)*$/;

/**
 * What of a request's body tells it apart on a replay, each `path=value` as `has=` takes it: the values of a JSON
 * body, or a form's fields as written, that `keeps` lets be a key. None of a body that is neither.
 */
export function bodyKeys(body: string | undefined, clean: (text: string) => string) {
  if (!body) return [];
  const json = jsonOf(body);
  const leaves = json
    ? leavesOf(json.value, '', '', clean)
    : FORM.test(body.trim())
      ? body
          .trim()
          .split('&')
          .map((pair): [string, string, string] => {
            const at = pair.indexOf('=');
            return [pair.slice(0, at), pair.slice(0, at), pair.slice(at + 1)];
          })
      : [];
  return leaves.filter(([, name, v]) => keeps(name, v, clean)).map(([path, , v]) => `${path}=${v}`);
}

/** The pairs of a query that tell one request from another on a replay, as `query=` takes them; none where none do. */
export function queryKeys(u: URL, clean: (text: string) => string) {
  // a pair as an address holds it, after its `?`: the redaction hides some there, a `code` of any length among them
  const inAddress = (text: string) => clean(`?${text}`).slice(1);
  return (
    [...u.searchParams]
      .filter(([k, v]) => keeps(k, v, inAddress))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&') || undefined
  );
}

/**
 * The request a rule takes, `host/path`, a part of the path that was hidden (`•••`) as `*`: the live request carries
 * the real one.
 */
export function requestOf(u: URL) {
  const path = u.pathname
    .split('/')
    .map((part) => (safeDecode(part).includes(HIDDEN) ? '*' : part))
    .join('/');
  return `${u.host}${path}`;
}

const safeDecode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

export type Seen = Answered & {
  keys: string[];
  at: number;
  /** When it was sent and when its answer had come, in ms, where the file says. */
  began: number | undefined;
  ended: number | undefined;
  sent: string | undefined;
  /** The answers that gave way to this one, as one rule gives one. */
  gone: Seen[];
  /** What its own body held, where the rule of its last answer asks for less, so that no other body takes its turn. */
  own?: string[] | undefined;
  /** It goes after the others of its address: `rest`, told from them by what it lacks; `lent`, given to any other body. */
  after?: 'rest' | 'lent';
};

/** An answer's body without what is new in each, as `onceOnly` knows it: two alike but for a time are one answer. */
const steady = (body: string | undefined) => {
  const json = jsonOf(body);
  return json
    ? JSON.stringify(json.value, (name, v: unknown) =>
        name !== '' && (typeof v === 'string' || typeof v === 'number') && onceOnly(name, `${v}`)
          ? null
          : v,
      )
    : (body ?? '');
};
const alike = (a: Answered, b: Answered) =>
  a.status === b.status && steady(a.body) === steady(b.body);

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

/**
 * Within the answers to one request, its address, query and operation alike, what tells each from the others: values
 * of its own body, as `has=` reads a body, each the one that the most of the others still alike do not hold, the
 * body's order first among equals, until none is alike; at most `MAX_HAS`. One goes without, and takes what the others
 * do not: the one that nothing tells apart, so that a body none was recorded with is given no answer another body
 * got; the last of several such, which the others of them give way to; or, where each is told apart, the one answered
 * last, as a request for a new id is answered as that address last was.
 *
 * With `exact`, where a request no rule takes fails, a body that was never recorded is such a request: each is asked by
 * what tells it, and the one that nothing tells apart by what it does hold, after the others. Bodies that made no
 * difference to the answer are asked by none, as one alone at its address is.
 */
function toldApart(same: Seen[], exact: boolean): Seen[] {
  if (same.length === 1) return same;
  const latest = (some: Seen[]) => some.reduce((a, b) => (b.at > a.at ? b : a));
  const goneTo = (one: Seen, others: Seen[]) => [
    ...one.gone,
    ...others.filter((s) => s !== one).flatMap((s) => [...s.gone, s]),
  ];
  const newest = latest(same);
  if (exact && same.every((s) => alike(s, newest)))
    return [{ ...newest, gone: goneTo(newest, same) }];
  // each body is read once, and each key made a match once, however many of the others it is held to
  const read = new Map(same.map((o) => [o, jsonOf(o.sent)]));
  const told = same.map((s) => {
    const asked = s.keys.map(bodyMatch);
    let alike = same.filter((o) => o !== s);
    const has: string[] = [];
    while (alike.length > 0 && has.length < MAX_HAS) {
      const left = asked.map((m) => alike.filter((o) => bodyHolds(o.sent, read.get(o), m)));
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
  const own = rest.has ?? (rest.keys.length > 0 ? rest.keys.slice(0, MAX_HAS) : undefined);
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

/** The requests whose last answer any other body at their address is given, as a message names them. */
const lentOf = (all: Seen[], clean: (text: string) => string) =>
  all
    .filter((s) => s.after === 'lent')
    .map((s) => `${s.method} ${clean(requestOf(new URL(s.url)))} (${s.status})`);

/**
 * The answers of a HAR's requests a replay gives, in the order their rules go: one for each request it tells apart, by
 * its method, its address, the pairs of its query `queryKeys` keeps where several answers share the address, the
 * GraphQL operation its body named, and then what its body held (`bodyKeys`), the one answered last of each kept. A
 * request that names its operation comes before one that does not, one with more of its query before one with less,
 * and one told apart by its body before the one that is not, as the first rule that takes a request wins. `fits`
 * narrows them; `binary` counts the bodies that are no text, `silent` the requests no answer came to, `astray` those
 * whose address does not parse, `part` has those whose answer the file holds only a part of, `bare` those whose answer
 * it says had a body and holds none of, `inOrder` those answered in turn, whose answers rules give in that order
 * (`turnsOf`), `inTurn` those whose other answers no rule gives, and `lent` those whose answer a body never recorded
 * gets, which with `exact` are none. Where they are more than `most`, and not `exact`, the requests with the most
 * answers in turn are given their last alone, until they fit.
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
  for (const [at, { startedDateTime, time, request, response }] of entries.entries()) {
    const r = {
      method: request?.method ?? 'GET',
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
    const content = response?.content;
    const text = content?.encoding === undefined ? content?.text : undefined;
    if (content?.encoding !== undefined && content.text) binary++;
    const u = new URL(r.url);
    const lacks = content?.text ? (isCut(content.text, content.size) ? part : undefined) : bare;
    // a size below 0 is one the file does not know, and these two have no body
    const some =
      (content?.size ?? 0) > 0 || ((content?.size ?? 0) < 0 && ![204, 304].includes(r.status));
    if (lacks && some) lacks.add(clean(`${r.method} ${requestOf(u)}`));
    const sent = r.method === 'GET' ? undefined : request?.postData?.text;
    const op = bodyOperation(sent);
    const keys = bodyKeys(sent, clean);
    const query = queryKeys(u, clean);
    const key = JSON.stringify([r.method, requestOf(u), query, op, keys]);
    const was = seen.get(key);
    // asked twice, it is answered as it was last, in the place it was first; those it took the place of are one list,
    // added to and not copied, as a request a session asks a thousand times would copy it a thousand times
    const gone = was?.gone ?? [];
    if (was) gone.push({ ...was, gone: [] });
    const began = startedDateTime ? Date.parse(startedDateTime) : undefined;
    const ended = began === undefined ? undefined : began + (time ?? 0);
    const answer = { ...r, type: content?.mimeType, body: text, op, query };
    seen.set(key, { ...answer, keys, at, began, ended, sent, gone });
  }
  const groups = new Map<string, Seen[]>();
  for (const s of seen.values()) {
    const group = JSON.stringify([s.method, requestOf(new URL(s.url)), s.query, s.op]);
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
    const place = `${s.method} ${requestOf(new URL(s.url))}`;
    shared.set(place, (shared.get(place) ?? 0) + 1);
    return { s, place };
  });
  const asked = (s: Seen) => (s.after ? 0 : (s.has?.length ?? 0));
  const answers = placed
    .map(({ s, place }) => ({ s, query: (shared.get(place) ?? 0) > 1 ? s.query : undefined }))
    .sort(
      (a, b) =>
        Number(!!b.s.op) - Number(!!a.s.op) ||
        (b.query?.length ?? 0) - (a.query?.length ?? 0) ||
        asked(b.s) - asked(a.s),
    )
    .flatMap(({ s, query }): Answered[] => {
      const { method, url, status, type, body, op, has } = s;
      const answer = { method, url, status, type, body, op, query, has };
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
    inTurn: inTurnOf(
      all.filter((s) => !turns.has(s)),
      clean,
    ),
    lent: lentOf(all, clean),
  };
}
