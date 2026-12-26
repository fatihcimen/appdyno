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
