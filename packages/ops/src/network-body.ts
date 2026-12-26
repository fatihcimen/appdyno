import type { NetworkDetail } from '@appdyno/core';
import { isExact, jsonOf, pathKeys, valueAt, type PathKey } from '@appdyno/flows';
import { bodyOf, hiddenAt, keyed, sideOf, type Side } from './network-has.js';
import { isCut, keptOf } from './network-kept.js';
import { ToolError } from './tool.js';

/** A shape or a value in an answer to here: past it the body itself is what to read. */
const MAX_CHARS = 2_000;
export const VALUE_CHARS = 80;
/** The kinds a list's elements are told by, before the rest are left to a word. */
const MAX_KINDS = 4;

export type Clean = (text: string) => string;
export const SIDES: readonly Side[] = ['request', 'response'];

/** Whether a value holds others by their keys, which a number kept by its digits does not. */
export const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && !isExact(v);

const asItIs: Clean = (text) => text;

/** What several values are, as one: objects by all their keys, one in not all of them marked `?`. */
function shapeOfAll(values: unknown[], clean: Clean): string {
  if (values.length > 0 && values.every(isObject)) {
    const keys = [...new Set(values.flatMap((v) => Object.keys(v)))];
    const parts = keys.map((k) => {
      const held = values.filter((v) => Object.hasOwn(v, k));
      const all = held.map((v) => v[k]);
      return `${clean(k)}${held.length < values.length ? '?' : ''}: ${shapeOfAll(all, clean)}`;
    });
    return `{${parts.join(', ')}}`;
  }
  const kinds = [...new Set(values.map((v) => shapeOf(v, clean)))];
  return kinds.length > MAX_KINDS
    ? `${kinds.slice(0, MAX_KINDS).join(' | ')} | …`
    : kinds.join(' | ');
}

/**
 * What a JSON value is made of and none of what it holds: each key with its type, a list with how many it holds and
 * what they are. A reader that pays for each character learns where a value is before it asks for it. `clean` hides a key
 * that is a value itself, as in a map keyed by e-mail addresses.
 */
export function shapeOf(v: unknown, clean = asItIs): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return v.length === 0 ? '[]' : `[${v.length} × ${shapeOfAll(v, clean)}]`;
  return isObject(v) ? shapeOfAll([v], clean) : typeof v;
}

/** A name for one thing and not a kind of thing: a number, a UUID or a long hex, as ids are written. */
export const ONE = /^(?:\d+|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|[\da-f]{16,})$/i;

/** Where a key that names one thing, an id a map is keyed by, is written: every such key is one place. */
const ANY_ONE = '.{id}';

/** A key as a path writes it: `.name`, quoted in brackets where it is no plain word, and an id as `{id}`. */
const keyIn = (key: string) =>
  ONE.test(key) ? ANY_ONE : /^[\w$-]+$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;

/**
 * Each place in some JSON values by its path from `at`, with every kind of value found there, as `null | string`: the
 * elements of a list as one under `[]`, the values of a map keyed by ids as one under `{id}`, and `absent` beside a key
 * that some of its objects lack. Types alone, as `shapeOf` gives them, and no count and no id: what tells two runs'
 * answers apart is a field gone or a type changed, never how many came or which.
 */
export function shapePaths(values: unknown[], at: string): Record<string, string> {
  const kinds = new Map<string, Set<string>>();
  const walk = (held: unknown[], path: string, absent: boolean) => {
    const here = kinds.get(path) ?? new Set<string>();
    kinds.set(path, here);
    if (absent) here.add('absent');
    for (const v of held) here.add(v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
    const objects = held.filter(isObject);
    const keys = new Map<string, { having: Set<object>; values: unknown[] }>();
    for (const o of objects)
      for (const [key, v] of Object.entries(o)) {
        const name = keyIn(key);
        const place = keys.get(name) ?? { having: new Set<object>(), values: [] };
        keys.set(name, place);
        place.having.add(o);
        place.values.push(v);
      }
    // a map that came empty lacks no field, as a list that came empty lacks no element
    for (const [name, place] of keys)
      walk(place.values, `${path}${name}`, name !== ANY_ONE && place.having.size < objects.length);
    const items = held.filter((v): v is unknown[] => Array.isArray(v)).flat();
    if (items.length > 0) walk(items, `${path}[]`, false);
  };
  walk(values, at, false);
  const shape: Record<string, string> = {};
  for (const [path, k] of kinds) shape[path] = [...k].sort().join(' | ');
  return shape;
}

export const cut = (text: string, most = VALUE_CHARS) =>
  text.length > most ? `${text.slice(0, most)}…` : text;

/** The value at a path as an answer shows it, hidden where any key on its way hides what is under it. */
export function shownAt(json: unknown, path: PathKey[], clean: Clean, most = VALUE_CHARS) {
  return hiddenAt(json, path, clean) ? '•••' : shown(path.at(-1), valueAt(json, path), clean, most);
}

/** A value as an answer shows it: hidden where its key names a credential, which the value alone cannot tell. */
export function shown(key: PathKey | undefined, value: unknown, clean: Clean, most = VALUE_CHARS) {
  if (value === undefined) return 'none';
  const whole = keyed(key, value);
  if (isObject(value) || Array.isArray(value)) return cut(clean(JSON.stringify(value)), most);
  const text = clean(JSON.stringify(value));
  return clean(whole) === whole && text !== '"•••"' ? cut(text, most) : '•••';
}

/** Why a body gives no JSON, in a line: not kept, cut where it was kept, or no JSON at all. */
function unread(d: NetworkDetail | undefined, side: Side) {
  const text = bodyOf(d, side);
  const size = side === 'request' ? d?.requestBodySize : d?.responseBodySize;
  if (text === undefined) return `the ${side} body was not kept, or is no text`;
  return isCut(text, size)
    ? `the ${side} body is ${keptOf(text, size)}: no whole JSON`
    : `the ${side} body is no JSON`;
}

/** One value of a request's body by its path, the answer's unless the path begins `request:`. */
export function valueLine(d: NetworkDetail | undefined, words: string, clean: Clean) {
  const { side, rest } = sideOf(words, 'response');
  const keys = pathKeys(rest);
  if (!keys)
    throw new ToolError(
      `path is keys and indexes, as data.items[0].price: ${rest}`,
      'INVALID_ARGUMENT',
    );
  const json = jsonOf(bodyOf(d, side));
  if (!json) return unread(d, side);
  const value = valueAt(json.value, keys);
  return value === undefined
    ? `the ${side} body has no ${rest}: its shape is ${cut(shapeOf(json.value, clean), MAX_CHARS)}`
    : `${side} ${rest}: ${shownAt(json.value, keys, clean, MAX_CHARS)}`;
}

/** The shape of each body of a request that is JSON, and of one that is not why. */
export const shapeLines = (d: NetworkDetail | undefined, clean: Clean) =>
  SIDES.flatMap((side) => {
    const json = jsonOf(bodyOf(d, side));
    if (json) return [`${side} body shape: ${cut(shapeOf(json.value, clean), MAX_CHARS)}`];
    // one that sent no body has none to say it of; one whose body was not kept has
    return side === 'request' && d && d.requestBody === undefined && !d.requestBodySize
      ? []
      : [unread(d, side)];
  });

/** The parts of one request a read asks for: a value by its path, and its bodies' shapes. */
export const partLines = (
  d: NetworkDetail | undefined,
  asked: { path?: string | undefined; shape?: boolean | undefined },
  clean: Clean,
) => [
  ...(asked.path === undefined ? [] : [valueLine(d, asked.path, clean)]),
  ...(asked.shape ? shapeLines(d, clean) : []),
];
