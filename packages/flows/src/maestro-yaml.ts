import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseAllDocuments,
  type Document,
  type Node,
} from 'yaml';
import { FlowError } from './tokens.js';

/**
 * A Maestro file read with the line of all it holds, as an import names the line of what it cannot carry over. A word
 * keeps its text as it is written, `0123` too, as Maestro reads a text, beside the value YAML gives it.
 */
export type Y = { line: number } & (
  | { kind: 'none' }
  | { kind: 'word'; text: string; value: string | number | boolean }
  | { kind: 'list'; items: Y[] }
  | { kind: 'map'; entries: Map<string, Y> }
);

/** A flow of Maestro's: its first document says what it is for, its second what it does. */
export type MaestroFile = {
  head: Map<string, Y>;
  commands: Y[];
  lines: string[];
  /** Where a third part begins, which Maestro never reads. */
  unread?: number;
};

/** More values than any flow has: a few anchors that hold one another stand for millions. */
const MAX_VALUES = 100_000;
const MAX_DEPTH = 60;

/** Stands for a name's place in a text while it is read: Unicode keeps it for a program's own use, and no text has it. */
export const MARK = '\uFDD0';

const faulty = (what: string, line: number) => new FlowError(`not YAML: ${what}`, line);

/** A document's values with their lines, each alias read as what its anchor holds. */
function reader(doc: Document, lineAt: (n: Node) => number) {
  let values = 0;
  const read = (node: unknown, line: number, depth: number): Y => {
    if (++values > MAX_VALUES || depth > MAX_DEPTH)
      throw faulty('its anchors hold one another, or it is nested past any flow', line);
    if (isAlias(node)) {
      const held = node.resolve(doc);
      if (!held) throw faulty(`no anchor &${node.source}`, line);
      return read(held, line, depth + 1);
    }
    if (isScalar(node)) {
      const { value, source } = node;
      if (value === null || value === undefined) return { kind: 'none', line };
      if (typeof value === 'number' || typeof value === 'boolean')
        return { kind: 'word', line, text: source ?? String(value), value };
      const text = typeof value === 'string' ? value : (source ?? '');
      return { kind: 'word', line, text, value: text };
    }
    if (isSeq(node))
      return {
        kind: 'list',
        line,
        items: node.items.map((x) => read(x, lineAt(x as Node) || line, depth + 1)),
      };
    if (isMap(node)) {
      const entries = new Map<string, Y>();
      for (const { key, value } of node.items) {
        const at = lineAt(key as Node) || line;
        const name = read(key, at, depth + 1);
        if (name.kind !== 'word') throw faulty('a key is one word', at);
        entries.set(name.text, read(value, at, depth + 1));
      }
      return { kind: 'map', line, entries };
    }
    return { kind: 'none', line };
  };
  return read;
}

function documents(text: string): Y[] {
  const lines = new LineCounter();
  try {
    const docs = parseAllDocuments(text, { lineCounter: lines, prettyErrors: false });
    return [...docs].map((doc) => {
      const [fault] = doc.errors;
      if (fault) throw faulty(fault.message, lines.linePos(fault.pos[0]).line);
      const lineAt = (n: Node | null) => (n?.range ? lines.linePos(n.range[0]).line : 0);
      return reader(doc, lineAt)(doc.contents, lineAt(doc.contents) || 1, 0);
    });
  } catch (e) {
    // the parser goes as deep as the text does, past this program's stack where a text is made to
    if (e instanceof RangeError) throw faulty('it is nested past any flow', 0);
    throw e;
  }
}

/** Whether a text says it is a Maestro flow, though YAML cannot read it: its fault is then said, not passed over. */
export const saysMaestro = (text: string) => /^(appId|url)[ \t]*:/m.test(text);

/** A Maestro flow, or nothing for a YAML file of another kind; one that is no YAML throws at its line. */
export function readMaestro(text: string): MaestroFile | undefined {
  if (text.includes(MARK)) throw faulty('it holds U+FDD0, which no text may', 0);
  const [head, commands, ...rest] = documents(text).filter((d) => d.kind !== 'none');
  if (head?.kind !== 'map' || !(head.entries.has('appId') || head.entries.has('url')))
    return undefined;
  if (commands && commands.kind !== 'list')
    throw new FlowError('after its --- a Maestro flow is a list of commands', commands.line);
  const [more] = rest;
  return {
    head: head.entries,
    commands: commands?.items ?? [],
    lines: text.split(/\r?\n/),
    ...(more && { unread: more.line }),
  };
}

/** A map of a workspace's `config.yaml`, or nothing where it holds none. */
export function readConfig(text: string): Map<string, Y> | undefined {
  const [config] = documents(text);
  return config?.kind === 'map' ? config.entries : undefined;
}

/** A value as plain data, to compare with what an export writes. */
export const plainOf = (y: Y): unknown =>
  y.kind === 'none'
    ? null
    : y.kind === 'word'
      ? y.value
      : y.kind === 'list'
        ? y.items.map(plainOf)
        : Object.fromEntries([...y.entries].map(([k, v]) => [k, plainOf(v)]));
