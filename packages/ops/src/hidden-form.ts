import { credentialsHidden, ORDINARY } from './hidden-json.js';

/** The first line of a form sent in parts (`multipart/form-data`), which each part of it begins with. */
const FIRST_LINE = /^\s*(--[^\r\n]+)\r?\n/;
/** A part's own lines, after the end of the one it begins with, to the empty line its value comes after. */
const HEAD = /^[ \t]*\r?\n(?:[^\r\n]+\r?\n)+\r?\n/;
/** The name of a part's field, quoted or not. */
const FIELD = /^content-disposition:[^\r\n]*?;[ \t]*name=(?:"([^"\r\n]*)"|([^\s;"]+))/im;

/**
 * Whether what a form's field or an address's holds is hidden by its name, `key` asked of each part of one in brackets
 * (`user[token][0]`, `[` and `]` percent-encoded or not): all that is under a credential, as in JSON, and of the last
 * part itself, a value that may be one.
 */
function heldBy(name: string, value: string, key: RegExp) {
  const read = name.includes('%') ? name.replace(/%5B/gi, '[').replace(/%5D/gi, ']') : name;
  const parts = read.endsWith(']') ? read.slice(0, -1).split(/\]?\[/) : [read];
  return parts.some((part, i) => {
    key.lastIndex = 0;
    const named = key.exec(`${part}":`);
    return named && value !== '' && (named[1] || i + 1 < parts.length || !ORDINARY.test(value));
  });
}

/** A text that is a form from its start, and what stands between two of its fields: a line's end where each has its own. */
const FORM = /^[^\s&=?#/"<>{}]*=/;
const NEXT = /([&\n])(?=[^\s&=?#/"<>{}]*=)/;

/** A form's body with the value of each field that is a credential's hidden to the next field, whatever it holds. */
function fieldsHidden(text: string, key: RegExp) {
  if (!FORM.test(text)) return text;
  return text
    .split(NEXT)
    .map((field) => {
      const at = field.indexOf('=') + 1;
      const value = field.slice(at);
      if (at === 0 || !heldBy(field.slice(0, at - 1), value.trim(), key)) return field;
      return `${field.slice(0, at)}•••${value.endsWith('\r') ? '\r' : ''}`;
    })
    .join('');
}

/**
 * A text with each value that stands under a credential's key hidden, of a body that is JSON (`credentialsHidden`), a
 * form (`fieldsHidden`) or one sent in parts: there a part's whole value to the next part, or to the end of a form that
 * was cut, and in a part that is JSON as in such a body. `key`: as `credentialKey` makes it.
 */
export function partsHidden(text: string, key: RegExp) {
  const line = FIRST_LINE.exec(text)?.[1];
  if (line === undefined) return credentialsHidden(fieldsHidden(text, key), key);
  return `\n${text}`
    .split(`\n${line}`)
    .map((part) => {
      const head = HEAD.exec(part)?.[0] ?? '';
      const value = part.slice(head.length);
      const [, quoted, bare] = FIELD.exec(head) ?? [];
      if (!heldBy(quoted ?? bare ?? '', value.trim(), key))
        return `${head}${credentialsHidden(value, key)}`;
      return `${head}•••${value.endsWith('\r') ? '\r' : ''}`;
    })
    .join(`\n${line}`)
    .slice(1);
}

/** What a value of a query or a form comes after, by the character, and its rest from any place in it. */
const BEFORE = /[&#\s"=?/]/;
const REST = /[^&\s"]*(?<!\\)/y;

/** A text with each part of a query or a form in it that has a `mark` as `change` gives it, and the rest as it was. */
function partsChanged(text: string, mark: RegExp, change: (part: string) => string) {
  let shown = '';
  let done = 0;
  for (const { index } of text.matchAll(mark)) {
    if (index < done) continue;
    let from = index;
    while (from > done && !BEFORE.test(text.charAt(from - 1))) from--;
    REST.lastIndex = index;
    const to = index + (REST.exec(text)?.[0] ?? '').length;
    shown += text.slice(done, from) + change(text.slice(from, to));
    done = to;
  }
  return shown + text.slice(done);
}

/** The end of a name in brackets, and its `=`. */
const BRACKETED = /(?:\]|%5D)=/gi;

/** A text with the value of each field that is named in brackets hidden where a part of its name is a credential's. */
export const bracketsHidden = (text: string, key: RegExp) =>
  partsChanged(text, BRACKETED, (field) => {
    const at = field.indexOf('=') + 1;
    return heldBy(field.slice(0, at - 1), field.slice(at), key)
      ? `${field.slice(0, at)}•••`
      : field;
  });

/**
 * An element of XML to the end of its text, where it holds one: its name, with the prefix before it in the first group
 * alone, and the text, to the next element or whole where it is kept so (`CDATA`), or to the end of a body that was cut.
 * Also of XML that a text of it holds, with `&lt;` for `<`.
 */
const ELEMENT =
  /((?:<|&lt;)(?:[\w.-]{1,64}:)?([\w.-]{1,64})(?:\s+[\w:.-]+\s*=(?:(?!&[lg]t;)[^<>])*|\s*)(?:>|&gt;))((?:(?!&lt;)[^<])+|<!\[CDATA\[[^]*?(?:\]\]>|$))/g;

/** A text with what each element of XML holds hidden where its name is a credential's. */
export const elementsHidden = (text: string, key: RegExp) =>
  text.replace(ELEMENT, (as, tag: string, name: string, value: string) =>
    heldBy(name, value.trim(), key) ? `${tag}•••` : as,
  );

/** A quote that is percent-encoded, once or, as in an address in another, more often: a value of JSON has one. */
const QUOTE = /%(?:25)*22/g;
/**
 * How many times over a value is read, and how much is of all of a text's, in characters, each value counted as some
 * more: 4 MB of them would hold up an answer for seconds.
 */
const [MOST_DEEP, MOST_READ, EACH] = [4, 2_000_000, 40];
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
 * or a form is read as the server reads it. The mark stands there as it is, by which every reader knows it. A value past
 * what is read of them (`MOST_READ`) is hidden whole, as nobody knows what it holds.
 */
export function encodedHidden(
  text: string,
  clean: (text: string) => string,
  deep = MOST_DEEP,
  left = { read: MOST_READ },
): string {
  return partsChanged(text, QUOTE, (value) => {
    const cost = value.length + EACH;
    if (deep === 0 || cost > left.read) return '•••';
    left.read -= cost;
    return valueHidden(value, (read) => clean(encodedHidden(read, clean, deep - 1, left)));
  });
}
