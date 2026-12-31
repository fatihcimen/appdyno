import { onLine, type DataEntry } from '@appdyno/core';

/** The lines a list gives: past them it says how many more there are, and a path narrows it. */
const MOST_LINES = 200;
const UNITS = ['B', 'KB', 'MB', 'GB'];

/** A size as a person reads it: bytes, then KB, MB and GB, to two figures past the point below ten. */
export function sizeText(bytes: number) {
  let n = bytes;
  let unit = 0;
  while (n >= 1024 && unit < UNITS.length - 1) {
    n /= 1024;
    unit++;
  }
  return `${unit === 0 || n >= 10 ? String(Math.round(n)) : n.toFixed(1)} ${UNITS[unit] ?? 'B'}`;
}

type Node = { name: string; size: number; files: number; folder: boolean; kids: Map<string, Node> };

const node = (name: string, folder: boolean): Node => ({
  name,
  size: 0,
  files: 0,
  folder,
  kids: new Map(),
});

/** The entries under `from` as a tree, each folder the size and count of every file under it. */
export function treeOf(entries: DataEntry[], from: string) {
  const top = node(from, true);
  const lead = from ? `${from}/` : '';
  for (const e of entries) {
    if (!e.path.startsWith(lead) || e.path === from) continue;
    const parts = e.path.slice(lead.length).split('/');
    let at = top;
    parts.forEach((name, i) => {
      const last = i === parts.length - 1;
      const next = at.kids.get(name) ?? node(name, !last || e.folder === true);
      at.kids.set(name, next);
      if (!e.folder) {
        at.size += e.size;
        at.files += 1;
      }
      at = next;
    });
    if (!e.folder) {
      at.size = e.size;
      at.files = 1;
    }
  }
  return top;
}

/** Folders first, each part by its name. */
const ordered = (n: Node) =>
  [...n.kids.values()].sort(
    (a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name),
  );

/**
 * The tree as lines, `depth` levels under its top, two spaces a level: a folder ends in `/`, and one whose content is
 * past the depth says how many files it holds. Past the most a list gives, how many more lines there are.
 */
export function treeLines(top: Node, depth: number, most = MOST_LINES) {
  const lines: string[] = [];
  let more = 0;
  const walk = (n: Node, level: number) => {
    for (const kid of ordered(n)) {
      if (lines.length >= most) {
        more++;
        continue;
      }
      const cut = kid.folder && level + 1 >= depth && kid.kids.size > 0;
      const count = cut ? `, ${String(kid.files)} file${kid.files === 1 ? '' : 's'}` : '';
      lines.push(
        `${'  '.repeat(level)}${onLine(kid.name)}${kid.folder ? '/' : ''} ${sizeText(kid.size)}${count}`,
      );
      if (kid.folder && !cut) walk(kid, level + 1);
    }
  };
  walk(top, 0);
  if (more > 0) lines.push(`${String(more)} more: a path narrows the list`);
  return lines;
}
