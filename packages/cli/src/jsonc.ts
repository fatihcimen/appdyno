/** A JSON settings file edited by its text: all but the one entry stays as it was, comments included. */

type Member = { name: string; start: number; value: number; end: number; comma?: number };
type Members = { members: Member[]; close: number };
/** Where in the file: a key of it, or the keys that lead to a place in it, and none for the file itself. */
type Place = string | readonly string[];

const keysOf = (place: Place) => (typeof place === 'string' ? [place] : place);

const isSpace = (c: string | undefined) => c === ' ' || c === '\t' || c === '\n' || c === '\r';

function spaceAfter(t: string, at: number) {
  let i = at;
  while (isSpace(t[i])) i++;
  return i;
}

function spaceBefore(t: string, at: number) {
  let i = at;
  while (i > 0 && isSpace(t[i - 1])) i--;
  return i;
}

function stringEnd(t: string, at: number) {
  let i = at + 1;
  while (i < t.length && t[i] !== '"') i += t[i] === '\\' ? 2 : 1;
  return i + 1;
}

/** The text with what `change` makes of its parts outside strings. */
function outsideStrings(
  text: string,
  change: (i: number) => { to: string; next: number } | undefined,
) {
  const parts: string[] = [];
  let from = 0;
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      i = stringEnd(text, i);
      continue;
    }
    const changed = change(i);
    if (!changed) {
      i++;
      continue;
    }
    parts.push(text.slice(from, i), changed.to);
    from = i = changed.next;
  }
  return parts.join('') + text.slice(from);
}

/**
 * Comments blanked at their offsets, so that a place in this is the same place in the file. Their line breaks go too:
 * a break in here is one a member can be put after.
 */
const uncommented = (text: string) =>
  outsideStrings(text, (i) => {
    const line = text.startsWith('//', i);
    if (!line && !text.startsWith('/*', i)) return;
    const found = text.indexOf(line ? '\n' : '*/', i);
    if (found < 0 && !line) throw new Error('a comment has no end');
    const next = found < 0 ? text.length : line ? found : found + 2;
    return { to: ' '.repeat(next - i), next };
  });

const withoutTrailingCommas = (text: string) =>
  outsideStrings(text, (i) => {
    if (text[i] !== ',') return;
    const next = text[spaceAfter(text, i + 1)];
    return next === '}' || next === ']' ? { to: ' ', next: i + 1 } : undefined;
  });

function valueEnd(t: string, at: number) {
  if (t[at] === '"') return stringEnd(t, at);
  let i = at;
  if (t[at] !== '{' && t[at] !== '[') {
    while (!isSpace(t[i]) && !',}]'.includes(t.charAt(i))) i++;
    return i;
  }
  for (let depth = 0; ;) {
    if (t[i] === '"') {
      i = stringEnd(t, i);
      continue;
    }
    if (t[i] === '{' || t[i] === '[') depth++;
    if ((t[i] === '}' || t[i] === ']') && --depth === 0) return i + 1;
    i++;
  }
}

/** The members of the object that opens at `open`, in text already known to be JSON. */
function membersOf(t: string, open: number): Members {
  const members: Member[] = [];
  let i = spaceAfter(t, open + 1);
  while (t[i] !== '}') {
    const nameEnd = stringEnd(t, i);
    const value = spaceAfter(t, spaceAfter(t, nameEnd) + 1);
    const end = valueEnd(t, value);
    const after = spaceAfter(t, end);
    const comma = t[after] === ',' ? after : undefined;
    const name = JSON.parse(t.slice(i, nameEnd)) as string;
    members.push({ name, start: i, value, end, ...(comma !== undefined && { comma }) });
    i = comma === undefined ? after : spaceAfter(t, comma + 1);
  }
  return { members, close: i };
}

const lineIndent = (t: string, at: number) =>
  /^[ \t]*/.exec(t.slice(t.lastIndexOf('\n', at - 1) + 1, at))?.[0] ?? '';

const splice = (t: string, from: number, to: number, text: string) =>
  t.slice(0, from) + text + t.slice(to);

/** An entry on one line. No string in JSON holds a line break; any may hold a bracket, and it is a person's. */
const oneLine = (entry: unknown) => {
  const text = JSON.stringify(entry, null, 1).replace(/\n\s*/g, ' ');
  return outsideStrings(text, (i) => {
    const two = text.slice(i, i + 2);
    return two === '[ ' || two === ' ]' ? { to: two.trim(), next: i + 2 } : undefined;
  });
};

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** Text with its first member at the front: no comma already there needs touching, and removing is its inverse. */
function insert(
  text: string,
  plain: string,
  open: number,
  at: Members,
  unit: string,
  member: (indent: string) => string,
) {
  const outer = lineIndent(plain, open);
  const first = at.members[0];
  if (!first) {
    const line = `\n${outer}${unit}${member(outer + unit)}`;
    return text.slice(open + 1, at.close).trim() === ''
      ? splice(text, open + 1, at.close, `${line}\n${outer}`)
      : splice(text, open + 1, open + 1, line);
  }
  if (!plain.slice(open + 1, first.start).includes('\n'))
    return splice(text, first.start, first.start, `${member(outer)}, `);
  const indent = lineIndent(plain, first.start);
  const eol = plain.indexOf('\n', open);
  return splice(text, eol, eol, `\n${indent}${member(indent)},`);
}

/** What can stand after anything on a line: nothing, or a comment to its end. */
const LINE_ENDS = /^[ \t\r]*(?:\/\/.*)?$/;

function cut(text: string, open: number, { members }: Members, i: number) {
  const m = members[i];
  if (!m) throw new Error(`no member ${i} to cut`);
  const next = members[i + 1];
  const previous = members[i - 1];
  const past = m.comma === undefined ? m.end : m.comma + 1;
  const gap = spaceBefore(text, m.start);
  // the line goes with the member only if what stays of it can join the line above: a comment there takes in the rest
  const rest = text.slice(past, text.indexOf('\n', past));
  const from = text.slice(gap, m.start).includes('\n') && !LINE_ENDS.test(rest) ? m.start : gap;
  if (members.length === 1) {
    if (text.slice(open + 1, m.start).trim() !== '') return splice(text, from, past, '');
    const end = spaceAfter(text, past);
    return splice(text, open + 1, text[end] === '}' ? end : past, '');
  }
  if (next && !text.slice(past, next.start).includes('\n'))
    return splice(text, m.start, spaceAfter(text, past), '');
  const left = splice(text, from, past, '');
  // a last member with no comma of its own leaves the one before it trailing
  return !next && m.comma === undefined && previous?.comma !== undefined
    ? splice(left, previous.comma, previous.comma + 1, '')
    : left;
}

/**
 * Why `json` is none, and on which line of its file: `JSON.parse` may quote the text around the place, from 10 characters
 * before it, and a person's keys stand there.
 */
const notJson = (e: unknown, json: string, text: string) =>
  (e as Error).message.replace(
    /, (\.{3})?"(.*)"(?:\.{3})? is not valid JSON$/s,
    (_, cut: string | undefined, quoted: string) =>
      cut ? ` in line ${text.slice(0, json.indexOf(quoted) + 10).split('\n').length}` : '',
  );

/** The places of a list's items, in text already known to be JSON, and of the bracket that ends it. */
function itemsOf(t: string, open: number) {
  const items: Omit<Member, 'name' | 'value'>[] = [];
  let i = spaceAfter(t, open + 1);
  while (t[i] !== ']') {
    const end = valueEnd(t, i);
    const after = spaceAfter(t, end);
    const comma = t[after] === ',' ? after : undefined;
    items.push({ start: i, end, ...(comma !== undefined && { comma }) });
    i = comma === undefined ? after : spaceAfter(t, comma + 1);
  }
  return { items, close: i };
}

/** The text with one item of a list gone, and what a person wrote beside it still there. */
function cutItem(
  text: string,
  open: number,
  { items, close }: ReturnType<typeof itemsOf>,
  i: number,
) {
  const it = items[i];
  if (!it) throw new Error(`no item ${i} to cut`);
  const previous = items[i - 1];
  if (items[i + 1] && it.comma !== undefined)
    return splice(text, it.start, spaceAfter(text, it.comma + 1), '');
  const cut = splice(text, spaceBefore(text, it.start), (it.comma ?? it.end - 1) + 1, '');
  if (!previous)
    return text.slice(open + 1, it.start).trim() === '' && text.slice(it.end, close).trim() === ''
      ? splice(text, open + 1, close, '')
      : cut;
  // the last one, with no comma of its own, leaves the one before it trailing
  return it.comma === undefined && previous.comma !== undefined
    ? splice(cut, previous.comma, previous.comma + 1, '')
    : cut;
}

export function jsonEdit(strict: boolean) {
  /** The file as JSON, or the reason it is not; an empty file is an empty object. */
  function parsed(file: string) {
    const text = file.trim() === '' ? '{}\n' : file;
    const plain = strict ? text : uncommented(text);
    const json = strict ? text : withoutTrailingCommas(plain);
    let root: unknown;
    try {
      root = JSON.parse(json);
    } catch (e) {
      throw new Error(`not JSON: ${notJson(e, json, text)}`, { cause: e });
    }
    if (!isObject(root)) throw new Error('not a JSON object');
    return { text, plain, root, open: spaceAfter(plain, 0) };
  }

  /** The object at a place, or nothing where the file has none. */
  function objectAt(root: Record<string, unknown>, keys: readonly string[]) {
    let at: Record<string, unknown> | undefined = root;
    for (const [i, key] of keys.entries()) {
      const next: unknown = at?.[key];
      if (next !== undefined && !isObject(next))
        throw new Error(`"${keys.slice(0, i + 1).join('.')}" is not an object`);
      at = next;
    }
    return at;
  }

  /** As far as the file goes along these keys: where that object opens, and the keys it has none of. */
  function reached({ plain, root, open }: ReturnType<typeof parsed>, keys: readonly string[]) {
    objectAt(root, keys);
    let at = open;
    for (const [i, key] of keys.entries()) {
      const next = membersOf(plain, at).members.findLast((m) => m.name === key);
      if (!next) return { at, rest: keys.slice(i) };
      at = next.value;
    }
    return { at, rest: [] };
  }

  /** A list left empty stays: it is the user's, and only the entry is this tool's. A name that stands twice goes twice. */
  function remove(file: string, place: Place, name: string): string {
    const whole = parsed(file);
    const { at, rest } = reached(whole, keysOf(place));
    const inner = membersOf(whole.plain, at);
    const i = inner.members.findLastIndex((m) => m.name === name);
    return rest.length > 0 || i < 0
      ? whole.text
      : remove(cut(whole.text, at, inner, i), place, name);
  }

  function write(file: string, place: Place, name: string, entry: unknown): string {
    const whole = parsed(file);
    const { text, plain, open } = whole;
    const { at, rest } = reached(whole, keysOf(place));
    const first = membersOf(plain, open).members[0];
    const unit =
      (first && plain.slice(open + 1, first.start).includes('\n')
        ? lineIndent(plain, first.start)
        : '') || '  ';
    const inner = membersOf(plain, at);
    const have = rest.length === 0 && inner.members.findLast((m) => m.name === name);
    if (have) return splice(text, have.value, have.end, oneLine(entry));
    /** The entry in the keys that are not there yet, a line each. */
    const within = ([key, ...more]: readonly string[], indent: string): string =>
      key === undefined
        ? `${JSON.stringify(name)}: ${oneLine(entry)}`
        : `${JSON.stringify(key)}: {\n${indent}${unit}${within(more, indent + unit)}\n${indent}}`;
    return insert(text, plain, at, inner, unit, (indent) => within(rest, indent));
  }

  /** Where the list `name` opens at a place, and what it holds; none where the file has no such list. */
  function listAt(whole: ReturnType<typeof parsed>, place: Place, name: string) {
    const keys = keysOf(place);
    const list = objectAt(whole.root, keys)?.[name];
    if (list === undefined) return undefined;
    if (!Array.isArray(list)) throw new Error(`"${[...keys, name].join('.')}" is not a list`);
    const { at } = reached(whole, keys);
    const found = membersOf(whole.plain, at).members.findLast((m) => m.name === name);
    return found && { from: found.value, holds: list as unknown[] };
  }

  /** A list of a file, one item at a time: a person's own items, and the comments among them, stay as they are. */
  const list = {
    /** With `item` at its front, where taking it out again is the inverse. */
    add(file: string, place: Place, name: string, item: string): string {
      const at = parsed(file);
      const found = listAt(at, place, name);
      if (!found) return write(file, place, name, [item]);
      const { text, plain } = at;
      const word = JSON.stringify(item);
      const first = itemsOf(plain, found.from).items[0];
      if (!first) return splice(text, found.from + 1, found.from + 1, word);
      const lines = plain.slice(found.from + 1, first.start).includes('\n');
      const gap = lines ? `,\n${lineIndent(plain, first.start)}` : ', ';
      return splice(text, first.start, first.start, word + gap);
    },

    /** Without any of `items`, however often each stands there. */
    remove(file: string, place: Place, name: string, items: string[]): string {
      const at = parsed(file);
      const found = listAt(at, place, name);
      const i = found?.holds.findIndex((x) => typeof x === 'string' && items.includes(x)) ?? -1;
      if (!found || i < 0) return file;
      const cut = cutItem(at.text, found.from, itemsOf(at.plain, found.from), i);
      return list.remove(cut, place, name, items);
    },
  };

  return {
    remove,
    write,
    list,

    /** One key of the entry, put or, with no value, taken out: what a person wrote beside it stays. */
    set: (file: string, place: Place, name: string, key: string, value: unknown) =>
      value === undefined
        ? remove(file, [...keysOf(place), name], key)
        : write(file, [...keysOf(place), name], key, value),

    read: (file: string, place: Place, name: string) =>
      objectAt(parsed(file).root, keysOf(place))?.[name],

    /** All the file says but the entry. */
    others(file: string, place: Place, name: string) {
      const { root } = parsed(file);
      const keys = keysOf(place);
      objectAt(root, keys);
      const without = (at: unknown, [key, ...more]: readonly string[]): Record<string, unknown> => {
        const { [key ?? name]: next, ...rest } = (at ?? {}) as Record<string, unknown>;
        return key === undefined ? rest : { ...rest, [key]: without(next, more) };
      };
      return without(root, keys);
    },
  };
}
