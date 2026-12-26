import { LINE_END } from '@appdyno/core';
import { exactJsonOf, isExact, pathKeys, type PathKey } from './body-match.js';

/** A value a rule puts at a path of a JSON body. */
export type BodySet = { path: PathKey[]; value: unknown };

/**
 * What a rule's `set=` words change of a request it lets go to its server, and of the server's answer: headers the
 * request is sent with, the answer's own headers, and values at paths of its JSON body.
 */
export type Change = {
  request?: Record<string, string>;
  headers?: Record<string, string>;
  fields?: BodySet[];
};

/**
 * A header as a rule writes one, `Name: value`: its name and its value, the spaces before that left out, as
 * `^([!#$%&'*+.^_`|~\w-]+):\s*(.*)$` takes them. In one pass, as that pattern is not on many spaces that a line's end
 * follows.
 */
export function headerOf(word: string): [name: string, value: string] | undefined {
  const name = /^[!#$%&'*+.^_`|~\w-]+(?=:)/.exec(word)?.[0];
  if (name === undefined) return undefined;
  const value = word.slice(name.length + 1).trimStart();
  return LINE_END.test(value) ? undefined : [name, value];
}

/**
 * The words of each `set=` as what they change: `path=value`, a value of the answer's JSON body, by a path as `has=`
 * has one, the value read as JSON where it is JSON and as a text where not; `Name: value`, a header of the answer; and
 * `request Name: value`, one the request is sent with. A word that is none of them is given back, to be refused.
 */
export function changeOf(words: string[]): Change | { wrong: string } {
  const change: Change = {};
  for (const word of words) {
    const at = word.indexOf('=');
    const path = at > 0 ? pathKeys(word.slice(0, at)) : undefined;
    const request = /^request\s+/.exec(word);
    const header = headerOf(request ? word.slice(request[0].length) : word);
    if (path) {
      const parsed = exactJsonOf(word.slice(at + 1));
      (change.fields ??= []).push({ path, value: parsed ? parsed.value : word.slice(at + 1) });
    } else if (header) {
      const side = request ? (change.request ??= {}) : (change.headers ??= {});
      side[header[0]] = header[1];
    } else return { wrong: word };
  }
  return change;
}

const isObject = (v: unknown): v is Record<PathKey, unknown> =>
  v !== null && typeof v === 'object' && !isExact(v);

/** A path as a rule writes it: `data.items[0].name`. */
const written = (path: PathKey[]) =>
  path.map((k, i) => (typeof k === 'number' ? `[${k}]` : i ? `.${k}` : k)).join('');

/**
 * A JSON body with each value put at its path: its text, or why it was left as it came. The last key of a path may be
 * new to its object; the keys before it, and an index of an array, are there already. Every number beside it stays as it
 * was written.
 */
export function setIn(body: string, fields: BodySet[]): { body: string } | { unset: string } {
  const json = exactJsonOf(body);
  if (!json) return { unset: 'its body is not JSON' };
  for (const { path, value } of fields) {
    // its own keys alone, and a value set as its own: no path reaches or changes what all objects share
    let at: unknown = json.value;
    for (const key of path.slice(0, -1)) {
      at = isObject(at) && Object.hasOwn(at, key) ? at[key] : undefined;
      if (at === undefined) return { unset: `its body has no ${written(path)}` };
    }
    const last = path.at(-1);
    const fits = Array.isArray(at)
      ? typeof last === 'number' && last < at.length
      : isObject(at) && typeof last === 'string';
    if (!fits || last === undefined) return { unset: `its body has no ${written(path)}` };
    Object.defineProperty(at, last, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return { body: JSON.stringify(json.value) };
}
