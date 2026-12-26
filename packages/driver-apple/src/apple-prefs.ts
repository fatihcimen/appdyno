import type { Pref, PrefType } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';

/** A plist's element, and the type a preference of it is. */
const TYPES: Record<string, PrefType> = {
  string: 'string',
  integer: 'int',
  real: 'float',
  true: 'bool',
  false: 'bool',
  date: 'date',
  data: 'data',
  array: 'array',
  dict: 'dict',
};

const unescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * An XML property list's top level as preferences, each by the element it is kept as: an array or a dictionary is read
 * whole as JSON, data as base64. `defaults export` and `plutil -convert xml1` write this form.
 */
export function prefsOfPlist(xml: string): Pref[] {
  const tokens = xml
    .replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<\/?plist[^>]*>/g, '')
    .match(/<[^>]+>|[^<]+/g);
  let i = 0;
  const next = () => {
    while (tokens?.[i] !== undefined && !tokens[i]?.startsWith('<') && tokens[i]?.trim() === '')
      i++;
    return tokens?.[i++] ?? '';
  };
  const peek = () => {
    const at = i;
    const t = next().trim();
    i = at;
    return t;
  };
  const text = (close: string) => {
    let s = '';
    for (let t = tokens?.[i]; t !== undefined && t !== close; t = tokens?.[++i]) s += t;
    i++;
    return unescape(s);
  };
  // each value as JSON would hold it, with the element it came from
  const value = (): [string, unknown] => {
    const open = next().trim();
    const tag = /^<(\w+)/.exec(open)?.[1] ?? '';
    if (open.endsWith('/>')) {
      const empty = { true: true, false: false, string: '', dict: {}, array: [] } as const;
      return [tag, empty[tag as keyof typeof empty]];
    }
    if (tag === 'dict') {
      const d: Record<string, unknown> = {};
      for (let t = next().trim(); t === '<key>'; t = next().trim()) {
        const key = text('</key>');
        d[key] = value()[1];
      }
      return [tag, d];
    }
    if (tag === 'array') {
      const a: unknown[] = [];
      while (!['</array>', ''].includes(peek())) a.push(value()[1]);
      next();
      return [tag, a];
    }
    const raw = text(`</${tag}>`);
    if (tag === 'integer' || tag === 'real') return [tag, Number(raw)];
    return [tag, tag === 'data' ? raw.replace(/\s+/g, '') : raw];
  };
  if (next().trim() !== '<dict>') return [];
  const prefs: Pref[] = [];
  for (let t = next().trim(); t === '<key>'; t = next().trim()) {
    const key = text('</key>');
    const [tag, v] = value();
    const type = TYPES[tag];
    if (!type) throw new DeviceError('INTERNAL', `a preference of an unknown kind: ${tag}`);
    prefs.push({ key, type, value: typeof v === 'string' ? v : JSON.stringify(v) });
  }
  return prefs;
}
