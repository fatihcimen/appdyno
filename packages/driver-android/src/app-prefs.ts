import type { Pref, PrefType } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

/** A SharedPreferences element, and the type a preference of it is. */
const TYPES: Record<string, PrefType> = {
  string: 'string',
  int: 'int',
  long: 'long',
  float: 'float',
  boolean: 'bool',
  set: 'set',
};
const ELEMENTS = Object.fromEntries(Object.entries(TYPES).map(([el, type]) => [type, el]));

const unescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * One element of the map, whichever form it takes: `<int name="k" value="1" />`, `<string name="k">v</string>`, an
 * empty `<string name="k" />`, `<set name="k">` with its strings, or `<null name="k" />`.
 */
const ELEMENT =
  /<(\w+) name="([^"]*)"(?: value="([^"]*)")?\s*\/>|<(string|set) name="([^"]*)">([\s\S]*?)<\/\4>/g;

/** An element with the room it stands in on its line, which goes with it. */
const LINE = new RegExp(`[ \\t]*(?:${ELEMENT.source})[ \\t]*\\n?`, 'g');

/** A SharedPreferences file's preferences, each with the type it is kept as: a set as JSON. */
export function prefsOfXml(xml: string): Pref[] {
  const prefs: Pref[] = [];
  for (const m of xml.matchAll(ELEMENT)) {
    const [, tag = m[4] ?? '', name = m[5] ?? '', value, , , inner = ''] = m;
    const type = TYPES[tag];
    if (!type) continue;
    const text =
      type === 'set'
        ? JSON.stringify(
            [...inner.matchAll(/<string>([\s\S]*?)<\/string>/g)].map((s) => unescape(s[1] ?? '')),
          )
        : unescape(value ?? inner);
    prefs.push({ key: unescape(name), type, value: text });
  }
  return prefs;
}

/** The empty file SharedPreferences writes, for a key in a file the app has not written yet. */
export const EMPTY_PREFS =
  "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n</map>\n";

/** The file's text with one key set, or with no value removed: the rest of it as it was. */
export function withPref(xml: string, key: string, value?: Omit<Pref, 'key'>) {
  const name = escape(key);
  // a file the app emptied is `<map />`
  const kept = xml
    .replace(/<map\s*\/>/, '<map>\n</map>')
    .replace(LINE, (...m: (string | undefined)[]) =>
      unescape(m[2] ?? m[5] ?? '') === key ? '' : (m[0] ?? ''),
    );
  if (!value) return kept;
  const el = ELEMENTS[value.type];
  if (!el || value.type === 'set')
    throw new DeviceError('INVALID_ARGUMENT', `a ${value.type} is set by the app`);
  const line =
    value.type === 'string'
      ? `<string name="${name}">${escape(value.value)}</string>`
      : `<${el} name="${name}" value="${escape(value.value)}" />`;
  if (!kept.includes('</map>')) throw new DeviceError('INTERNAL', 'a preferences file with no map');
  return kept.replace('</map>', `    ${line}\n</map>`);
}
