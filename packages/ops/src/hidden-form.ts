import { credentialsHidden, ORDINARY } from './hidden-json.js';

/** The first line of a form sent in parts (`multipart/form-data`), which each part of it begins with. */
const FIRST_LINE = /^\s*(--[^\r\n]+)\r?\n/;
/** A part's own lines, after the end of the one it begins with, to the empty line its value comes after. */
const HEAD = /^[ \t]*\r?\n(?:[^\r\n]+\r?\n)+\r?\n/;
/** The name of a part's field, quoted or not. */
const FIELD = /^content-disposition:[^\r\n]*?;[ \t]*name=(?:"([^"\r\n]*)"|([^\s;"]+))/im;

/**
 * A text with each value that stands under a credential's key hidden, of a body that is JSON (`credentialsHidden`) or a
 * form sent in parts: there a part's whole value to the next part, or to the end of a form that was cut, and in a part
 * that is JSON as in such a body. `key`: as `credentialKey` makes it.
 */
export function partsHidden(text: string, key: RegExp) {
  const line = FIRST_LINE.exec(text)?.[1];
  if (line === undefined) return credentialsHidden(text, key);
  return `\n${text}`
    .split(`\n${line}`)
    .map((part) => {
      const head = HEAD.exec(part)?.[0] ?? '';
      const value = part.slice(head.length);
      const [, quoted, bare] = FIELD.exec(head) ?? [];
      key.lastIndex = 0;
      const named = key.exec(`${quoted ?? bare ?? ''}":`);
      const held = value.trim();
      if (!named || held === '' || (!named[1] && ORDINARY.test(held)))
        return `${head}${credentialsHidden(value, key)}`;
      return `${head}•••${value.endsWith('\r') ? '\r' : ''}`;
    })
    .join(`\n${line}`)
    .slice(1);
}

/** A quote that is percent-encoded, once or, as in an address in another, a few times: a value of JSON has one. */
const QUOTE = /%(?:25){0,3}22/g;
/** What a value of a query or a form comes after, by the character, and its rest from a quote on. */
const BEFORE = /[&#\s"=?/]/;
const REST = /[^&\s"]*(?<!\\)/y;
const ESCAPE = /%([\da-f]{2})?|\+/gi;
/** What a byte that is no letter by itself is read as, a `%` of no byte, and the space a form writes as `+`. */
const [BYTE, NO_BYTE, PLUS] = [0xe000, '\ue100', '\u00a0'];

/**
 * A percent-encoded value with what `clean` hides of it hidden: as it was written where that is nothing, else with each
 * character of the rest written again as it was, and one written two ways in it, which read the same, in one of them.
 */
function valueHidden(value: string, clean: (text: string) => string) {
  const written = new Map<string, string>();
  const read = value.replace(ESCAPE, (as: string, hex?: string) => {
    const byte = hex ? parseInt(hex, 16) : 0;
    const one = hex ? String.fromCharCode(byte < 128 ? byte : BYTE + byte) : NO_BYTE;
    const c = as === '+' ? PLUS : one;
    written.set(c, as);
    return c;
  });
  const shown = clean(read);
  return shown === read ? value : shown.replace(/\W/g, (c) => written.get(c) ?? c);
}

/**
 * A text with what `clean` hides hidden in its percent-encoded values that hold a quote too, so that JSON in an address
 * or a form is read as the server reads it. The mark stands there as it is, by which every reader knows it.
 */
export function encodedHidden(text: string, clean: (text: string) => string, deep = 3): string {
  const inner = deep > 0 ? (read: string) => clean(encodedHidden(read, clean, deep - 1)) : clean;
  let shown = '';
  let done = 0;
  for (const { index } of text.matchAll(QUOTE)) {
    if (index < done) continue;
    let from = index;
    while (from > done && !BEFORE.test(text.charAt(from - 1))) from--;
    REST.lastIndex = index;
    const to = index + (REST.exec(text)?.[0] ?? '').length;
    shown += text.slice(done, from) + valueHidden(text.slice(from, to), inner);
    done = to;
  }
  return shown + text.slice(done);
}
