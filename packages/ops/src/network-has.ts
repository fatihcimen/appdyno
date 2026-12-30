import { fold, type NetworkAnswer, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import {
  bodyHas,
  bodyMatch,
  exactJsonOf,
  isBrokenJson,
  jsonOf,
  valueAt,
  valueText,
  type BodyMatch,
  type PathKey,
} from '@appdyno/flows';
import { fits, type Filter } from './network-answer.js';
import type { Detail } from './network-detail.js';
import { cleanHeaders } from './network-har.js';
import { heldIn, type HeldIn } from './network-har-find.js';
import { lacking } from './network-kept.js';
import { saidIn, textsOf } from './network-messages.js';

export type Side = 'request' | 'response';

/** Which body some words are about, by the word before them, `response:` or `request:`; `otherwise` with neither. */
export function sideOf(words: string, otherwise: Side): { side: Side; rest: string } {
  const m = /^(request|response):\s*/.exec(words);
  return m
    ? { side: m[1] === 'request' ? 'request' : 'response', rest: words.slice(m[0].length) }
    : { side: otherwise, rest: words };
}

export const bodyOf = (d: NetworkDetail | undefined, side: Side) =>
  side === 'request' ? d?.requestBody : d?.responseBody;

/** A value with the key it stands under, so that what hides a credential by its name still knows it. */
export const keyed = (key: string | number | undefined, value: unknown) =>
  typeof key === 'string' ? JSON.stringify({ [key]: value }) : valueText(value);

type Clean = (text: string) => string;

/** A JSON text with each letter it wrote by an escape as itself: `\u00f6` or `\/`, as many a server writes them. */
const unescaped = (text: string) =>
  text.replace(/\\(?:u([\da-f]{4})|(["\\/]))/gi, (_, code?: string, itself?: string) =>
    code ? String.fromCharCode(parseInt(code, 16)) : (itself ?? ''),
  );

/** What each key hides of what it holds, by what cleans it: a list of thousands asks of the same few keys. */
const hiding = new WeakMap<Clean, Map<string, boolean>>();

/** Whether a key hides all an object or a list under it holds, as it does in the body itself: none of it is told alone. */
export function hidesUnder(key: PathKey | undefined, value: unknown, clean: Clean) {
  const list = Array.isArray(value);
  if (typeof key !== 'string' || !(list || (typeof value === 'object' && value !== null)))
    return false;
  const known = hiding.get(clean) ?? new Map<string, boolean>();
  hiding.set(clean, known);
  const name = `${list ? '[' : '{'}${key}`;
  const was = known.get(name);
  if (was !== undefined) return was;
  const hides = clean(JSON.stringify({ [key]: list ? ['a'] : { a: 'a' } })).endsWith(':"•••"}');
  known.set(name, hides);
  return hides;
}

/** Whether any key on the way to a value hides what is under it. */
export const hiddenAt = (json: unknown, path: PathKey[], clean: Clean) =>
  path.some((key, i) => hidesUnder(key, valueAt(json, path.slice(0, i + 1)), clean));

/**
 * Whether a value that is hidden in a body itself, as in a saved file, may be the one asked for: where the path leads to
 * it or through it, or anywhere in a body that is looked in for a text.
 */
function mayHide(body: string, { path }: BodyMatch) {
  if (!body.includes('•••')) return false;
  const json = path && jsonOf(body);
  if (!json) return true;
  return path.some((_, i) => {
    const on = valueAt(json.value, path.slice(0, i + 1));
    return typeof on === 'string' && on.includes('•••');
  });
}

/** The part of a request that holds some words, as an answer names it. */
const PART: Record<HeldIn, string> = {
  sentHeaders: 'request headers',
  sent: 'request body',
  gotHeaders: 'response headers',
  got: 'response body',
  messages: 'messages',
};
/** The word before `has` that looks in that part. */
const BEFORE: Partial<Record<HeldIn, string>> = {
  sentHeaders: 'header',
  gotHeaders: 'header',
  sent: 'request',
  got: 'response',
};
export const inPart = (part: HeldIn) => ` [in its ${PART[part]}]`;

/**
 * The headers that hold the words, as they are shown: `Name=value` one by its name and all of its value, or one of the
 * several it was given, or a text.
 */
function headersHold(d: NetworkDetail, words: string, clean: Clean): HeldIn | undefined {
  const at = words.indexOf('=');
  const name = at > 0 ? words.slice(0, at).trim().toLowerCase() : undefined;
  const value = words.slice(at + 1);
  const text = fold(words);
  const holds = (headers: Record<string, string>) =>
    cleanHeaders(clean, headers).some(
      (h) =>
        (h.name.toLowerCase() === name && [h.value, ...h.value.split(/,\s*/)].includes(value)) ||
        fold(`${h.name}: ${h.value}`).includes(text),
    );
  if (holds(d.responseHeaders)) return 'gotHeaders';
  return holds(d.requestHeaders) ? 'sentHeaders' : undefined;
}

/**
 * What `has` asks of a request. The word before it names the part: `request:` and `response:` a body, in which it is a
 * value by its path or a text, and `header:` the headers of both. With no such word a read looks in all of a request,
 * as the Network window's search does and by the same rules, and a check in the request's body, as a flow's step does.
 */
export function hasOf(has: string, clean: Clean, anywhere: boolean) {
  const word = /^(request|response|header):\s*/.exec(has);
  const part = word ? word[1] : anywhere ? undefined : 'request';
  const rest = word ? has.slice(word[0].length) : has;
  const match = bodyMatch(rest);
  const bodyHolds = (e: NetworkEntry, d: NetworkDetail | undefined, side: Side) =>
    textsOf(e, d, side).some(
      (t) => bodyHas(t, match) || (!match.path && t.includes('\\') && unescaped(t).includes(rest)),
    );
  /** By a value's path too, in what is shown of a body: a value it hides is not found there. */
  const byPath = (d: NetworkDetail, side: Side) => {
    const text = match.path && bodyOf(d, side);
    return !!text && bodyHas(text, match) && bodyHas(clean(text), match);
  };
  const everywhere = (e: NetworkEntry, d: NetworkDetail): HeldIn | undefined =>
    heldIn(d, [fold(rest)], clean, !!e.kind)[0] ??
    headersHold(d, rest, clean) ??
    (byPath(d, 'response') ? 'got' : byPath(d, 'request') ? 'sent' : undefined);

  /** The part that holds it, of those asked. */
  const held = (e: NetworkEntry, d: NetworkDetail | undefined): HeldIn | undefined => {
    if (part === 'request' || part === 'response')
      return bodyHolds(e, d, part)
        ? e.kind
          ? 'messages'
          : part === 'request'
            ? 'sent'
            : 'got'
        : undefined;
    if (!d) return undefined;
    return part === 'header' ? headersHold(d, rest, clean) : everywhere(e, d);
  };

  /**
   * Why a value may stand in a body though none was read there: what was kept of it, that a value of it is hidden, or
   * that it does not read as JSON.
   */
  const lacks = (e: NetworkEntry, d: NetworkDetail | undefined, side: Side) => {
    const texts = textsOf(e, d, side);
    const [its, s] = e.kind ? ['its messages', ''] : [`its ${side} body`, 's'];
    return (
      lacking(e, d, side) ??
      (match.path && texts.some(isBrokenJson)
        ? `${its} begin${s} as JSON and ${s ? 'does' : 'do'} not read as it`
        : texts.some((t) => mayHide(t, match))
          ? `${its} ${s ? 'has' : 'have'} a value hidden (•••)`
          : undefined)
    );
  };

  /** Why a request may hold it though nothing kept of it does. */
  const mayHold = (e: NetworkEntry, d: NetworkDetail | undefined) => {
    if (part === 'header') {
      if (!d) return 'its headers and bodies were not kept';
      return d.unsaid?.includes('headers')
        ? 'its headers were not kept'
        : hiddenHeader(d, rest, clean);
    }
    if (part === 'request' || part === 'response') return lacks(e, d, part);
    return lacks(e, d, 'request') ?? lacks(e, d, 'response');
  };

  /** What a request that fits in all else has in place of it, for a check that found none. */
  const instead = (e: NetworkEntry, d: NetworkDetail | undefined) => {
    const asked = clean(rest);
    const said = saidIn(d);
    if (part !== 'header' && (e.kind === 'ws' || (e.kind && said.length > 0))) {
      return said.length === 0
        ? 'its messages were not kept, or are no text'
        : `none of its ${said.length} messages kept has ${asked}`;
    }
    const other = d && everywhere(e, d);
    const elsewhere =
      other && BEFORE[other]
        ? `, and its ${PART[other]} ${PART[other].endsWith('s') ? 'have' : 'has'}: ${BEFORE[other]}: ${asked}`
        : '';
    if (part === 'header') return `${headersInstead(d, rest, clean)}${elsewhere}`;
    const side = part === 'response' ? 'response' : 'request';
    const why = lacks(e, d, side);
    const text = bodyOf(d, side);
    const json = match.path ? exactJsonOf(text) : undefined;
    const found = json && match.path ? valueAt(json.value, match.path) : undefined;
    if (found !== undefined && json && match.path) {
      const hid = hiddenAt(json.value, match.path, clean);
      const value = hid ? 'it hidden: •••' : clean(keyed(match.path.at(-1), found));
      return `its ${side} body has ${value.slice(0, 200)}${elsewhere}`;
    }
    if (text === undefined)
      return `${why ?? `its ${side} body was not kept, or is no text`}${elsewhere}`;
    return `${why ? `${why}, with no ${asked}` : `its ${side} body has no ${asked}`}${elsewhere}`;
  };

  /** Whether any part of it holds it, asked of or not. */
  const anywhereIn = (e: NetworkEntry, d: NetworkDetail | undefined) => !!d && !!everywhere(e, d);

  return { part, held, mayHold, instead, anywhereIn };
}
export type Has = ReturnType<typeof hasOf>;

/** The headers of the name the words begin with, as they are shown. */
function headersNamed(d: NetworkDetail, words: string, clean: Clean) {
  const name = /^[^=:]+/.exec(words)?.[0].trim().toLowerCase();
  return [d.requestHeaders, d.responseHeaders]
    .flatMap((h) => cleanHeaders(clean, h))
    .filter((h) => h.name.toLowerCase() === name);
}

/** Words that ask for a header by its name: up to its colon or `=`, or a name alone, which is told by its hyphen. */
const BY_NAME = /^[^\s=:]+\s*[=:]|^[a-z]+(-[a-z\d]+)+$/i;

/**
 * That a header asked for by its name is one whose value is hidden, or that a text may stand in one that is: said
 * whatever was asked for, so as to tell none.
 */
function hiddenHeader(d: NetworkDetail, words: string, clean: Clean) {
  const of = BY_NAME.test(words)
    ? headersNamed(d, words, clean)
    : [d.requestHeaders, d.responseHeaders].flatMap((h) => cleanHeaders(clean, h));
  const hidden = of.find((h) => h.value.includes('•••'));
  return hidden && `its ${hidden.name} header is hidden`;
}

/** What the headers have of the name asked for, or that none is of it. */
function headersInstead(d: NetworkDetail | undefined, words: string, clean: Clean) {
  if (!d) return 'its headers and bodies were not kept';
  const own = headersNamed(d, words, clean).map((h) => `${h.name}: ${h.value}`);
  return own.length > 0
    ? `its headers have ${own.join(', ').slice(0, 200)}`
    : `its headers have no ${clean(words)}`;
}

/** How long a read looks in what was kept of its requests, and how many it reads at once. */
const LOOK_MS = 3_000;
const AT_ONCE = 500;
/** The most requests a note names: the rest are counted. */
const MOST_NAMED = 5;

/** The words of a note on where a read looked and found none. */
const LOOKED: Record<string, string> = {
  request: "the requests' bodies alone; with no word before it, has looks in all of a request",
  response: "the answers' bodies alone; with no word before it, has looks in all of a request",
  header: 'the headers alone; with no word before it, has looks in all of a request',
};

/**
 * A read narrowed to the requests that hold `has`, each with the part that does where no word before it named one. None
 * of it is in a line of the list, so each request that fits what else is asked is read for it, the latest first, for as
 * long as an answer may take: its note says where it cut, and which requests it could look in only in part.
 */
export async function searched<A extends Filter, R extends NetworkAnswer>(
  read: R,
  detail: Detail,
  asked: A,
  has: Has,
  { atOnce = AT_ONCE, mostMs = LOOK_MS } = {},
): Promise<{
  read: R & Pick<NetworkAnswer, 'note'>;
  asked: A & { among: ReadonlyMap<number, string> };
}> {
  // a socket or a stream is looked in while it is open, as its messages come then
  const fit = read.entries.filter(
    (e) => e.url && e.id !== undefined && (!e.inFlight || e.kind) && fits(e, asked),
  );
  const left = [...fit].reverse();
  const among = new Map<number, string>();
  const partly: number[] = [];
  const until = performance.now() + mostMs;
  do {
    const some = left.splice(0, atOnce);
    const got = await detail.many?.(some.map((e) => e.id ?? 0));
    // one after another, where the way reads each by itself
    for (const [i, e] of some.entries()) {
      const id = e.id ?? 0;
      const d = got ? got.get(id) : await detail(id);
      const part = has.held(e, d);
      if (part) among.set(id, has.part ? '' : inPart(part));
      else if (has.mayHold(e, d)) partly.push(id);
      if (got || performance.now() < until) continue;
      left.unshift(...some.slice(i + 1));
      break;
    }
  } while (left.length > 0 && performance.now() < until);
  const looked = fit.length - left.length;
  const cut =
    left.length > 0
      ? `has looked in the latest ${looked} of ${fit.length} requests: contains, method, status or after narrows them`
      : undefined;
  const some = partly.slice(0, MOST_NAMED).reverse().join(', ');
  const unsure =
    partly.length > 0
      ? `${partly.length} of the ${looked} looked in ${partly.length === 1 ? 'was' : 'were'} kept only in part or not at all, and may have it: id ${some}${partly.length > MOST_NAMED ? ' the latest' : ''}`
      : undefined;
  const none =
    among.size === 0 && looked > 0 && has.part
      ? `has looked in ${LOOKED[has.part] ?? ''}`
      : undefined;
  const note = [read.note, cut, unsure, none].filter(Boolean).join('; ');
  return { read: { ...read, ...(note && { note }) }, asked: { ...asked, among } };
}
