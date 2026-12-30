/** A place in a JSON value: a key of an object, or the index of an array's element. */
export type PathKey = string | number;

/**
 * What a body must hold: `text` as it is written, somewhere in it; and where the words are `path=value`, as
 * `data.items[0].name=Tea`, the value at that path of a body that is JSON. A body that is no JSON has no paths, and is
 * searched for the text as written, so `name=Grace` finds a form's field too. One that begins as JSON and does not read
 * as it, as one cut half way, holds no value at all: its words elsewhere are not the value.
 */
export type BodyMatch = { text: string; path?: PathKey[]; equals?: string };

const KEY = String.raw`[\w$-]+`;
const PATH = new RegExp(String.raw`^(?:${KEY}|\[\d+\])(?:\.${KEY}|\[\d+\])*$`);

/** A path's keys in order, `data.items[0].price` as `data`, `items`, 0, `price`; none where the words are no path. */
export function pathKeys(path: string): PathKey[] | undefined {
  if (!PATH.test(path)) return undefined;
  return [...path.matchAll(new RegExp(String.raw`\[(\d+)\]|(${KEY})`, 'g'))].map((m) =>
    m[1] === undefined ? String(m[2]) : Number(m[1]),
  );
}

/** The words of a `has=` as what they ask of a body. */
export function bodyMatch(has: string): BodyMatch {
  const at = has.indexOf('=');
  const path = at > 0 ? pathKeys(has.slice(0, at)) : undefined;
  return path ? { text: has, path, equals: has.slice(at + 1) } : { text: has };
}

/** The value at a path of a JSON value; nothing where the path leads nowhere. */
export function valueAt(json: unknown, path: PathKey[]): unknown {
  let at = json;
  for (const key of path) {
    if (at === null || typeof at !== 'object') return undefined;
    at = Array.isArray(at)
      ? typeof key === 'number'
        ? (at as unknown[])[key]
        : undefined
      : Object.hasOwn(at, String(key))
        ? (at as Record<string, unknown>)[String(key)]
        : undefined;
  }
  return at;
}

/** A value as the words of a match name it: a text as it is, anything else as JSON writes it. */
export const valueText = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/** A body read as JSON; nothing where it is none. */
export function jsonOf(body: string | undefined): { value: unknown } | undefined {
  if (body === undefined) return undefined;
  try {
    return { value: JSON.parse(body) as unknown };
  } catch {
    return undefined;
  }
}

/**
 * How JSON that has keys begins: a line of a log begins with a bracket too, and a form with neither. Also after what some
 * servers write before it, so that no page of another site can run it: `)]}'` or a loop with no end.
 */
const BEGINS_JSON =
  /^\s*(?:\)\]\}'?,?\s*|(?:while\s*\(1\)|for\s*\(;;\));\s*)?(?:\{\s*(?:"|$)|\[\s*(?:[[{"]|$))/;

/** Whether a body begins as JSON and does not read as it: it was cut, or is broken, and no value of it can be told. */
export const isBrokenJson = (body: string | undefined) =>
  body !== undefined && BEGINS_JSON.test(body) && jsonOf(body) === undefined;

/** What Node's JSON does beside what its types say: a number as the text it was written as, read and written so. */
const own = JSON as unknown as {
  rawJSON: (text: string) => object;
  isRawJSON: (v: unknown) => boolean;
};

/** Whether a value `exactJsonOf` read is a number kept by its digits: `JSON.stringify` writes it as they were. */
export const isExact = (v: unknown) => own.isRawJSON(v);

/**
 * A body read as JSON, to compare or to write again: a number that a double would write in another way, as an id of 19
 * digits, is kept by its digits. Nothing where it is no JSON.
 */
export function exactJsonOf(body: string | undefined): { value: unknown } | undefined {
  if (body === undefined) return undefined;
  const digits = (_: string, v: unknown, at?: { source?: string }) =>
    typeof v === 'number' && at?.source !== undefined && at.source !== String(v)
      ? own.rawJSON(at.source)
      : v;
  try {
    return { value: JSON.parse(body, digits) as unknown };
  } catch {
    return undefined;
  }
}

/** Whether a body holds what was asked of it. */
export const bodyHas = (body: string | undefined, m: BodyMatch): boolean =>
  bodyHolds(body, m.path ? jsonOf(body) : undefined, m);

/**
 * Whether a body holds what was asked of it, as `bodyHas` has it, by the body read as JSON already (`json`, none where
 * it is no JSON): what asks many matches of one body reads it once.
 */
export function bodyHolds(
  body: string | undefined,
  json: { value: unknown } | undefined,
  m: BodyMatch,
): boolean {
  if (body === undefined) return false;
  if (!m.path) return body.includes(m.text);
  if (!json) return !BEGINS_JSON.test(body) && body.includes(m.text);
  const found = valueAt(json.value, m.path);
  // read as a number, an id of 19 digits is another: its own digits are what is asked for
  const long = typeof found === 'number' && Math.abs(found) > Number.MAX_SAFE_INTEGER;
  if (found !== undefined && !long && valueText(found) === m.equals) return true;
  return (
    typeof found === 'number' && valueText(valueAt(exactJsonOf(body)?.value, m.path)) === m.equals
  );
}
