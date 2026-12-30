import { exactJsonOf, isExact } from '@appdyno/flows';
import { fieldOf, type HarEntry } from './network-har.js';
import { hidesUnder } from './network-has.js';
import { bodyKeys, HIDDEN, onceOnly } from './network-har-tells.js';

type Clean = (text: string) => string;
type Request = HarEntry['request'];

/** A form's name or value that is sent as it is written, where a file may have any other as it was or percent-encoded. */
const PLAIN = /^[\w.-]*$/;

/**
 * What a request of a HAR was sent with, as a rule reads it: its text, or the text of a form whose fields a file gives
 * alone; and what of it tells it apart (`bodyKeys`), of such fields those alone that are sent as they are written.
 */
export function sentIn(request: Request, clean: Clean) {
  const { text, mimeType = '', params = [] } = request?.postData ?? {};
  if (text !== undefined || !/x-www-form-urlencoded/i.test(mimeType))
    return { text, keys: bodyKeys(text, clean) };
  const plain = params.filter(({ name = '', value = '' }) => PLAIN.test(name) && PLAIN.test(value));
  return {
    text: params.map(fieldOf).join('&'),
    keys: bodyKeys(plain.map(fieldOf).join('&'), clean),
  };
}

/** A moment, and seconds or milliseconds since 1970, in a text of any other words. */
const MOMENTS =
  /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}[\d:.]*(?:Z|[+-]\d{2}:?\d{2})?|(?<!\d)\d{10}(?:\d{3})?(?!\d)/g;
const noMoments = (text: string) => text.replace(MOMENTS, (m) => (onceOnly('at', m) ? '' : m));

/** What of a value makes two requests: none of one that is new in each, and what is left of one that hides some. */
function leftOf(name: string, value: string, clean: Clean) {
  if (onceOnly(name, value)) return undefined;
  const left = clean(`${name}=${value}`).slice(name.length + 1);
  return left === HIDDEN ? undefined : noMoments(left);
}

const byName = ([a]: [string, unknown], [b]: [string, unknown]) => (a < b ? -1 : a > b ? 1 : 0);

/** A JSON value with its keys in one order, each value by what `leftOf` leaves of it. */
function jsonRest(value: unknown, name: string, clean: Clean): unknown {
  if (Array.isArray(value)) return value.map((v) => jsonRest(v, name, clean));
  if (value !== null && typeof value === 'object' && !isExact(value))
    return {
      of: Object.entries(value)
        .sort(byName)
        .flatMap(([k, v]) => {
          const rest = hidesUnder(k, v, clean) ? undefined : jsonRest(v, k, clean);
          return rest === undefined ? [] : [[k, rest]];
        }),
    };
  if (typeof value === 'string') return leftOf(name, value, clean);
  // seconds since 1970 may have a fraction
  const whole = JSON.stringify(value).replace(/\.\d+$/, '');
  return leftOf(name, whole, clean) ? value : undefined;
}

/** The pairs of a form or a query in one order, each value by what `leftOf` leaves of it; `meta[ts]` is a `ts`. */
const pairsRest = (pairs: Iterable<[string, string]>, clean: Clean) =>
  [...pairs]
    .flatMap(([k, v]) => {
      const left = leftOf(/([^[\]]+)\]?$/.exec(k)?.[1] ?? k, v, clean);
      return left === undefined ? [] : [`${k}=${left}`];
    })
    .sort();

/** A body that is the text of a form, whatever its names hold. */
const PAIRS = /^[^\s=&<{[][^\s=&]*=\S*$/;
/** A field of a form sent in parts, an element of XML and an attribute of one, each with its name and its value. */
const NAMED = [
  /(?<=[; ])name="([^"]*)"\r?\n\r?\n([^\r\n]*)/g,
  /<(?:[\w.-]+:)?([\w.-]+)(?![\w.-])[^<>]*>([^<>]+)(?=<\/)/g,
  /(?<![\w.-])([\w.-]+)="([^"<>]*)"/g,
];

/** Any other text without what is new in each request, as is the line that parts a form's fields. */
function textRest(text: string, clean: Clean) {
  const line = /^--([^\r\n]+)\r?\n/.exec(text)?.[1];
  const cleaned = clean(text);
  return noMoments(
    NAMED.reduce(
      (rest, named) =>
        rest.replace(named, (all, name: string, value: string) =>
          onceOnly(name, value) || /^messageid$/i.test(name) ? name : all,
        ),
      line ? cleaned.replaceAll(line, '') : cleaned,
    ),
  );
}

/**
 * All that a request of a HAR was sent with, its query and its body, but for what a replay's sends anew and what was
 * hidden: two of one method and address that differ in it are two requests, also where a rule may ask for none of what
 * they differ in, as a number with a fraction, a null, a long text or a body that is neither JSON nor a form.
 */
export function restOf(request: Request, clean: Clean) {
  const { url = '', postData } = request ?? {};
  const { text, params = [] } = postData ?? {};
  const inAddress = (t: string) => clean(`?${t}`).slice(1);
  const query = pairsRest(new URL(url).searchParams, inAddress);
  const json = exactJsonOf(text);
  const body = json
    ? jsonRest(json.value, 'body', clean)
    : text === undefined
      ? pairsRest(
          params.map(({ name = '', value = '' }) => [name, value]),
          clean,
        )
      : PAIRS.test(text.trim())
        ? pairsRest(new URLSearchParams(text.trim()), clean)
        : textRest(text, clean);
  return JSON.stringify([query, body]);
}
