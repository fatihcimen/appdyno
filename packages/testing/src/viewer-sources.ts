import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VIEWER_TEST_FILES } from '@appdyno/core';

/** Where the window's sources are. */
export const VIEWER_FOLDER = join(import.meta.dirname, '../../../mac/Viewer');

/** The window's compiled sources by name, its Objective-C and its Swift; with what tests it where asked for. */
export const viewerFiles = (withTests = false): string[] =>
  readdirSync(VIEWER_FOLDER)
    .filter((f) => /\.(m|swift)$/.test(f) && (withTests || !VIEWER_TEST_FILES.test(f)))
    .sort();

/** A source's text, for a rule that reads what it says and sends: Swift as `asObjectiveC` writes it. */
export function viewerSource(file: string): string {
  const text = readFileSync(join(VIEWER_FOLDER, file), 'utf8');
  return file.endsWith('.swift') ? asObjectiveC(text) : text;
}

/** A dictionary's opening: a bracket and a key that is a string. */
const OPENS = /\[(?=\s*"(?:[^"\\]|\\.)*"\s*:)/y;

/** Where the bracket opened at `from` closes, the strings between read as strings. */
function closes(swift: string, from: number): number {
  let depth = 0;
  for (let i = from; i < swift.length; i++) {
    if (swift[i] === '"') i = stringAt(swift, i).end - 1;
    else if (swift[i] === '(') depth++;
    else if (swift[i] === ')' && --depth === 0) return i;
  }
  throw new Error(`no end to ${swift.slice(from, from + 60)}`);
}

type Read = { text: string; values: string[]; end: number };

/** Between two strings that are one, written on two lines: what `+` joins, as Objective-C joins two with nothing. */
const JOINS = /\s*\+\s*(?=")/y;

/** The string that opens at `from`, with those joined to it. */
function sentenceAt(swift: string, from: number): Read {
  const first = stringAt(swift, from);
  JOINS.lastIndex = first.end;
  if (!JOINS.test(swift)) return first;
  const rest = sentenceAt(swift, JOINS.lastIndex);
  return {
    text: first.text + rest.text,
    values: [...first.values, ...rest.values],
    end: rest.end,
  };
}

/** The string that opens at `from`: its text with a `%@` for each value in it, those values, and where it ends. */
function stringAt(swift: string, from: number): Read {
  if (swift.startsWith('"""', from)) throw new Error('a string of many lines is not read here');
  let text = '';
  const values: string[] = [];
  for (let i = from + 1; i < swift.length; i++) {
    if (swift[i] === '"') return { text, values, end: i + 1 };
    if (swift.startsWith('\\(', i)) {
      const end = closes(swift, i + 1);
      values.push(asObjectiveC(swift.slice(i + 2, end)));
      text += '%@';
      i = end;
    } else if (swift[i] === '\\') text += swift.slice(i, ++i + 1);
    else text += swift[i] ?? '';
  }
  throw new Error(`no end to ${swift.slice(from, from + 60)}`);
}

/**
 * Swift with its strings and its dictionaries of strings written as Objective-C writes them, so that one rule reads
 * both: `["op": "x"]` opens as `@{@"op": @"x"`. The values in a string come after it, as a format's do. A comment stays
 * as it is.
 */
export function asObjectiveC(swift: string): string {
  let out = '';
  for (let i = 0; i < swift.length;) {
    OPENS.lastIndex = i;
    if (swift.startsWith('//', i)) {
      const end = swift.indexOf('\n', i);
      out += swift.slice(i, end < 0 ? undefined : end);
      i = end < 0 ? swift.length : end;
    } else if (swift[i] === '"') {
      const { text, values, end } = sentenceAt(swift, i);
      out += `@"${text}"${values.length > 0 ? `(${values.join(', ')})` : ''}`;
      i = end;
    } else if (OPENS.test(swift)) {
      out += '@{';
      i++;
    } else out += swift[i++] ?? '';
  }
  return out;
}
