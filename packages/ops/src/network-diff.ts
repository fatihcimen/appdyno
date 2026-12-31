import { nextStep } from '@appdyno/core';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { exactJsonOf, isExact, type PathKey } from '@appdyno/flows';
import { cut, isObject, shown, SIDES, VALUE_CHARS, type Clean } from './network-body.js';
import { bodyOf, hidesUnder, type Side } from './network-has.js';
import { cleanHeaders } from './network-har.js';
import { sameAddress } from './network-address.js';
import { isCut, packingOf } from './network-kept.js';

/** The lines a comparison gives: the rest are counted. */
const MAX_DIFFS = 20;
/** What a window lists of one, and how much of a value: a person scrolls it, and reads a long one whole. */
const MAX_LISTED = 200;
const LISTED_CHARS = 400;

/**
 * Headers no two answers share, each a time, a mark of what an answer held or the name of one request: that they differ
 * says nothing. One a request has and the other lacks says something, whichever it is.
 */
const ALWAYS =
  /^(age|date|expires|last-modified|if-modified-since|etag|if-none-match|server-timing|x-(runtime|timer|response-time)|traceparent|tracestate|baggage|sentry-trace|b3|x-b3-\w+|cf-ray|x-amz-id-2|x-cloud-trace-context|(\w+-)*(request|correlation|trace|span|cf)-?id)$/i;

type Whole = { e: NetworkEntry; d: NetworkDetail | undefined };
type Part = 'address' | 'status' | 'query' | Side;
/** `hid`: a key it stands under hides all it holds. */
type Differs = {
  in: Part;
  at: string;
  key: PathKey | undefined;
  was: unknown;
  now: unknown;
  hid?: boolean;
};

/** What an object has under a key itself: every object answers to `constructor`. */
const ownOf = (of: Record<string, unknown>, key: string) =>
  Object.hasOwn(of, key) ? of[key] : undefined;

/**
 * Each place two JSON values of a part differ, by its path, an element of a list against the one of its index. A key
 * stands in the path as `clean` shows it, as one can be a value itself.
 */
function differencesBy(clean: Clean) {
  const differences = (
    part: Part,
    was: unknown,
    now: unknown,
    at = '',
    key?: PathKey,
    above = false,
  ): Differs[] => {
    const hid = above || hidesUnder(key, was, clean) || hidesUnder(key, now, clean);
    if (Array.isArray(was) && Array.isArray(now))
      return Array.from({ length: Math.max(was.length, now.length) }, (_, i) =>
        differences(part, was[i], now[i], `${at}[${i}]`, i, hid),
      ).flat();
    if (isObject(was) && isObject(now))
      return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((k) =>
        differences(part, ownOf(was, k), ownOf(now, k), `${at}.${clean(k)}`, k, hid),
      );
    return alike(was, now) ? [] : [{ in: part, at, key, was, now, hid }];
  };
  return differences;
}

/** Whether two values are one: numbers by what they are worth, but two ids too long for a double by their digits. */
function alike(was: unknown, now: unknown) {
  const [a, b] = [JSON.stringify(was), JSON.stringify(now)];
  if (a === b) return true;
  const number = (v: unknown) => typeof v === 'number' || isExact(v);
  return (
    number(was) &&
    number(now) &&
    Number(a) === Number(b) &&
    Math.abs(Number(a)) <= Number.MAX_SAFE_INTEGER
  );
}

/** What JSON calls a value that holds no other. */
const typeOf = (v: unknown) => (v === null ? 'null' : typeof v);
const holds = (v: unknown) => typeof v === 'object' && v !== null;
const textOf = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/** The types of two values that read alike and are not of one, as `"2"` and `2`: told by nothing else a person sees. */
function typesOf({ was, now }: Differs): [string, string] | undefined {
  if (was === undefined || now === undefined || holds(was) || holds(now)) return undefined;
  const types: [string, string] = [typeOf(was), typeOf(now)];
  return types[0] !== types[1] && textOf(was) === textOf(now) ? types : undefined;
}

/** One of its two values as it is shown. */
const valueOf = (x: Differs, v: unknown, clean: Clean, most?: number) =>
  x.hid && v !== undefined ? '•••' : shown(x.key, v, clean, most);

const placeOf = (e: NetworkEntry, url = e.url ?? '') =>
  `${e.method ?? 'GET'} ${url.split('?')[0] ?? ''}`;

/** Each name of an address's query with its values in their order, and each as the address hidden by `clean` has it. */
function queryOf({ url = '' }: NetworkEntry, clean: Clean) {
  const pairs = (of: string) => [...new URLSearchParams(/\?([^#]*)/.exec(of)?.[1])];
  const [raw, shown] = [pairs(url), pairs(clean(url))];
  // where the two no longer go side by side, no value is shown for another's
  const beside = shown.length === raw.length;
  const query = new Map<string, { raw: string; shown: string }[]>();
  for (const [i, [name, value]] of raw.entries()) {
    const same = query.get(name) ?? [];
    same.push({ raw: value, shown: (beside ? shown[i]?.[1] : undefined) ?? '•••' });
    query.set(name, same);
  }
  return query;
}

/** Two addresses but for their queries, where they are not one: told apart as they were sent, and shown as hidden. */
function addressDiffers(was: NetworkEntry, now: NetworkEntry, clean: Clean): Differs[] {
  const place = ({ url = '' }: NetworkEntry) => url.replace(/[?#].*$/s, '');
  if ((was.method ?? 'GET') === (now.method ?? 'GET') && sameAddress(place(was), place(now)))
    return [];
  const of = (e: NetworkEntry) => placeOf(e, clean(e.url ?? ''));
  return [{ in: 'address', at: '', key: undefined, was: of(was), now: of(now) }];
}

/** Each value of two queries that differs, told apart and shown the same way; a name given twice has a place for each. */
function queryDiffers(was: NetworkEntry, now: NetworkEntry, clean: Clean): Differs[] {
  const [a, b] = [queryOf(was, clean), queryOf(now, clean)];
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((name) => {
    const [x = [], y = []] = [a.get(name), b.get(name)];
    const most = Math.max(x.length, y.length);
    return Array.from({ length: most }, (_, i) => i)
      .filter((i) => x[i]?.raw !== y[i]?.raw)
      .map((i) => ({
        in: 'query' as const,
        at: `.${clean(name)}${most > 1 ? `[${i}]` : ''}`,
        key: name,
        was: x[i]?.shown,
        now: y[i]?.shown,
      }));
  });
}

/** What came of a request: its status, with why it failed where the two failed of other things. */
function outcomes(was: NetworkEntry, now: NetworkEntry, clean: Clean): [unknown, unknown] {
  if (was.error === now.error) return [was.status, now.status];
  const of = (e: NetworkEntry) => (e.error ? `${e.status ?? 0}, ${clean(e.error)}` : e.status);
  return [of(was), of(now)];
}

const sizeOf = (d: NetworkDetail | undefined, side: Side) =>
  side === 'request' ? d?.requestBodySize : d?.responseBodySize;

/**
 * Two bodies that are not both JSON: `unlike`, or `unsure` where they are alike in what was kept of each and more of
 * them was not. `was` and `now` are the text kept, the sizes what each was whole; `unsaid`: the requests of whose body
 * a file says nothing, which is not to say that it had none.
 */
type Bodies = {
  side: Side;
  unsaid: number[];
  unlike: boolean;
  was: string | undefined;
  now: string | undefined;
  sizes: [number | undefined, number | undefined];
};

/**
 * What differs between two requests, the earlier first: their address and status, their queries, and their bodies by
 * path where both are JSON, as whole ones where they are not. What came back stands before what was sent: a list that
 * holds no more leaves out the last.
 */
function compared(was: Whole, now: Whole, clean: Clean) {
  const differences = differencesBy(clean);
  const places = [
    ...addressDiffers(was.e, now.e, clean),
    ...differences('status', ...outcomes(was.e, now.e, clean)),
    ...queryDiffers(was.e, now.e, clean),
  ];
  const bodies: Bodies[] = [];
  for (const side of ['response', 'request'] as const) {
    const [a, b] = [bodyOf(was.d, side), bodyOf(now.d, side)];
    const [ja, jb] = [exactJsonOf(a), exactJsonOf(b)];
    const unsaid = [was, now]
      .filter(({ d }) => d?.unsaid?.includes(side) && bodyOf(d, side) === undefined)
      .map(({ e }) => e.id ?? 0);
    if (ja && jb) {
      places.push(...differences(side, ja.value, jb.value));
      continue;
    }
    const sizes: Bodies['sizes'] = [sizeOf(was.d, side), sizeOf(now.d, side)];
    // a size is what came, which says nothing of a text kept whole, nor of two not compressed alike
    const cut = [a, b].some((t, i) => (t === undefined ? !!sizes[i] : isCut(t, sizes[i])));
    const comparable = packingOf(was.d, side) === packingOf(now.d, side);
    const unlike =
      unsaid.length === 0 &&
      (a !== b || (cut && comparable && (sizes[0] ?? 0) !== (sizes[1] ?? 0)));
    if (unlike || cut || unsaid.length > 0)
      bodies.push({ side, unsaid, unlike, was: a, now: b, sizes });
  }
  return { places, bodies };
}

/** A line of two bodies that are not both JSON. */
function bodyLine({ side, unsaid, unlike, was, now, sizes: [a = 0, b = 0] }: Bodies) {
  if (unsaid.length > 0)
    return `${side} body: that of ${unsaid.join(' and ')} was not kept, so it is not compared`;
  const chars = (text: string | undefined) =>
    text === undefined ? 'none' : `${text.length} characters`;
  if (was !== now) return `${side} body: differs, ${chars(was)} → ${chars(now)}, not both JSON`;
  if (unlike) return `${side} body: differs, ${a} B → ${b} B, past what was kept`;
  if (was === undefined)
    return `${side} body: no text of its ${a} B was kept, so it is not compared`;
  const kept = Buffer.byteLength(was);
  return a > kept
    ? `${side} body: the first ${kept} of ${a} B were kept, the rest is not compared`
    : `${side} body: the first ${kept} B were kept of what ${a} B compressed open to, the rest is not compared`;
}

/** The requests of whose headers a file says nothing. */
const headless = (...both: Whole[]) =>
  both.filter(({ d }) => d?.unsaid?.includes('headers')).map(({ e }) => e.id ?? 0);

/** The headers of one side that differ by name in any case, each value as it may be shown, and which always do. */
function headersDiffer(was: Whole, now: Whole, side: Side, clean: Clean, most: number) {
  if (headless(was, now).length > 0) return [];
  const of = ({ d }: Whole) => {
    const headers = (side === 'request' ? d?.requestHeaders : d?.responseHeaders) ?? {};
    const raw = Object.values(headers);
    return new Map(
      cleanHeaders(clean, headers).map(
        (h, i) => [h.name.toLowerCase(), { ...h, raw: raw[i] }] as const,
      ),
    );
  };
  const [a, b] = [of(was), of(now)];
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((name) => {
    const [x, y] = [a.get(name), b.get(name)];
    if (x?.raw === y?.raw) return [];
    return [
      {
        in: side,
        at: (x ?? y)?.name ?? name,
        ...(x && { was: cut(x.value, most) }),
        ...(y && { now: cut(y.value, most) }),
        ...(x && y && ALWAYS.test(name) && { always: true as const }),
      },
    ];
  });
}

/**
 * What differs between two requests, as each was kept, in a few lines, which stand for two bodies that need not be read;
 * `bodies`: whether what they are from keeps bodies, as a list of headers alone says nothing of them.
 */
export function diffLines(was: Whole, now: Whole, clean: Clean, bodies = true) {
  const all = compared(was, now, clean);
  // a request with nothing kept has headers and bodies no one knows, which is not to have none
  const lacking = [was, now].filter((x) => !x.d).map((x) => x.e.id ?? 0);
  const isBody = (x: Differs) => SIDES.some((side) => side === x.in);
  const places = lacking.length > 0 ? all.places.filter((x) => !isBody(x)) : all.places;
  // of a capture that keeps none, their sizes alone
  const whole = lacking.length > 0 ? [] : all.bodies.filter((b) => bodies || b.unlike);
  const unlike =
    lacking.length > 0
      ? []
      : SIDES.flatMap((side) => headersDiffer(was, now, side, clean, VALUE_CHARS));
  const headers = unlike.filter((h) => !h.always);
  const always = unlike.filter((h) => h.always).map((h) => h.at);
  const count = places.length + whole.filter((b) => b.unlike).length + headers.length;
  const bare = lacking.length > 0 ? [] : headless(was, now);
  const none =
    lacking.length > 0
      ? 'address, status or query'
      : whole.length > 0 || bare.length > 0
        ? 'what was kept'
        : bodies
          ? 'address, status, query, headers or bodies'
          : 'address, status, query or headers';
  const at = (x: Differs) => `${x.in === 'query' ? 'request.query' : x.in}${x.at}`;
  const types = (x: Differs) => {
    const both = typesOf(x);
    return both ? ` (${both.join(' → ')})` : '';
  };
  const id = (e: NetworkEntry) => e.id ?? 0;
  return [
    `${id(was.e)} → ${id(now.e)}: ${count === 0 ? `no difference in ${none}` : `${count} differ`}`,
    ...places
      .slice(0, MAX_DIFFS)
      .map((x) => `${at(x)}: ${valueOf(x, x.was, clean)} → ${valueOf(x, x.now, clean)}${types(x)}`),
    ...(places.length > MAX_DIFFS ? [`${places.length - MAX_DIFFS} more differ`] : []),
    ...whole.map(bodyLine),
    ...(lacking.length > 0
      ? [`the headers and bodies of ${lacking.join(' and ')} were not kept, so none is compared`]
      : !bodies
        ? [
            `the bodies are not compared, as this capture keeps none: ${nextStep('capture_network', { action: 'start', bodies: true })}`,
          ]
        : []),
    ...(bare.length > 0
      ? [`the headers of ${bare.join(' and ')} were not kept, so none is compared`]
      : []),
    ...(was.e.kind || now.e.kind ? ["a socket's or a stream's messages are not compared"] : []),
    ...headers
      .slice(0, MAX_DIFFS)
      .map((h) => `${h.in} header ${h.at}: ${h.was ?? 'none'} → ${h.now ?? 'none'}`),
    ...(headers.length > MAX_DIFFS ? [`${headers.length - MAX_DIFFS} more headers differ`] : []),
    ...(always.length > 0
      ? [
          `${always.length === 1 ? '1 header that always differs' : `${always.length} headers that always differ`}: ${always.join(', ')}`,
        ]
      : []),
  ];
}

/**
 * The same comparison in its parts, for a window to set out and name in its own language: a place that one of the two
 * lacks has no value there, which a JSON null is not. `kept`: whether what they are from keeps bodies; where it keeps
 * none, that they read alike says nothing of them.
 */
export function whatDiffers(was: Whole, now: Whole, clean: Clean, kept = true) {
  const { places, bodies } = compared(was, now, clean);
  const types = (x: Differs) => {
    const both = typesOf(x);
    return both ? { types: both } : {};
  };
  const bytes = (text: string | undefined, size: number | undefined) =>
    size ?? (text === undefined ? undefined : Buffer.byteLength(text));
  return {
    differ: places.slice(0, MAX_LISTED).map((x) => ({
      in: x.in,
      ...(x.at && { at: x.at.replace(/^\./, '') }),
      ...(x.was !== undefined && { was: valueOf(x, x.was, clean, LISTED_CHARS) }),
      ...(x.now !== undefined && { now: valueOf(x, x.now, clean, LISTED_CHARS) }),
      ...types(x),
    })),
    ...(places.length > MAX_LISTED && { more: places.length - MAX_LISTED }),
    unlike: bodies
      .filter((b) => b.unlike)
      .map((b) => ({
        in: b.side,
        was: bytes(b.was, b.sizes[0]),
        now: bytes(b.now, b.sizes[1]),
      })),
    unsure: kept ? bodies.filter((b) => !b.unlike).map((b) => b.side) : [],
    ...(!kept && { bodiless: true as const }),
    headers: SIDES.flatMap((side) => headersDiffer(was, now, side, clean, LISTED_CHARS)),
  };
}
