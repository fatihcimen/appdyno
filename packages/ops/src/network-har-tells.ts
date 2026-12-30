import { exactJsonOf, isExact } from '@appdyno/flows';
import { hidesUnder } from './network-has.js';

/** A hidden value, as an answer or a HAR writes one: a live request carries the real one, which this never matches. */
export const HIDDEN = '•••';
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

/** A whole number's digits, those of one a double does not hold as they were written; none of any other value. */
function wholeOf(value: unknown): string | undefined {
  if (!isExact(value)) return Number.isInteger(value) ? String(value) : undefined;
  const digits = JSON.stringify(value);
  const n = Number(digits);
  return /^-?\d+$/.test(digits) && !Number.isSafeInteger(n) ? digits : wholeOf(n);
}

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
  if (value !== null && typeof value === 'object' && !isExact(value))
    return Object.entries(value).flatMap(([k, v]) =>
      KEY.test(k) && !hidesUnder(k, v, clean)
        ? leavesOf(v, path ? `${path}.${k}` : k, k, clean)
        : [],
    );
  const text =
    typeof value === 'string' || typeof value === 'boolean' ? String(value) : wholeOf(value);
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
  const json = exactJsonOf(body);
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

/**
 * The pairs of a query that tell one request from another on a replay, as `query=` takes them, each once, as a rule
 * asks whether a request has it and not how often; none where none do.
 */
export function queryKeys(u: URL, clean: (text: string) => string) {
  // a pair as an address holds it, after its `?`: the redaction hides some there, a `code` of any length among them
  const inAddress = (text: string) => clean(`?${text}`).slice(1);
  const pairs = [...u.searchParams]
    .filter(([k, v]) => keeps(k, v, inAddress))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return [...new Set(pairs)].join('&') || undefined;
}
