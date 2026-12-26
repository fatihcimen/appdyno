import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pagesIn } from './docs/loader.ts';
import { keysOf, linkOf } from './docs/transform.ts';
import { pathIn, type Lang } from './site.ts';

/**
 * What the site shows of the repository's own files, read at each build so a figure on the site is the one the README
 * holds: the README's measured tables, and the releases the changelog lists.
 */

/** The repository's root, the nearest folder up from where the site is built that holds the workspace: a built page's
 * own address is in dist/, so it cannot say. */
const rootOf = (dir: string): string => {
  if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
  if (dirname(dir) === dir) throw new Error('the site is built outside the repository');
  return rootOf(dirname(dir));
};
export const ROOT = rootOf(process.cwd());

/** A file of the repository, by its path from the root. */
export const repoFile = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const read = (name: string, lang: Lang) => repoFile(`${name}${lang === 'tr' ? '.tr' : ''}.md`);

/** A Markdown table: its header's cells and each row's, as written, with `code` kept as backticks. */
export type Table = { head: string[]; rows: string[][] };

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

/**
 * The first table under a heading of a Markdown text, and the paragraph just before it, which says what was run on
 * what. Throws when the heading or its table is gone, so a build stops rather than show nothing.
 */
export const tableUnder = (text: string, heading: string) => {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => line.replace(/^#+\s*/, '') === heading && /^#/.test(line));
  if (at < 0) throw new Error(`no heading "${heading}"`);
  const start = lines.findIndex((line, i) => i > at && line.startsWith('|'));
  if (start < 0 || lines.slice(at + 1, start).some((line) => /^#{1,3} /.test(line)))
    throw new Error(`no table under "${heading}"`);
  const end = lines.findIndex((line, i) => i > start && !line.startsWith('|'));
  const [head = [], , ...rows] = lines.slice(start, end < 0 ? undefined : end).map(cellsOf);
  const before = lines
    .slice(at + 1, start)
    .join('\n')
    .trim()
    .split(/\n\s*\n/)
    .pop();
  // what the section says after the table, a paragraph at a time, up to the next heading
  const next = lines.findIndex((line, i) => i > start && /^#{1,6} /.test(line));
  const after = lines
    .slice(end < 0 ? lines.length : end, next < 0 ? undefined : next)
    .join('\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  // the paragraph leads into the table with a colon; standing under it, it ends as a sentence
  return { head, rows, before: (before ?? '').replace(/:\s*$/, '.'), after };
};

/** A table of the README, in a language, by its heading there. */
export const readmeTable = (lang: Lang, heading: string) =>
  tableUnder(read('README', lang), heading);

/** A release the changelog lists: its version, its date and the first lines it says of itself. */
export type Release = { version: string; date: string; summary: string };

export const releasesIn = (text: string): Release[] =>
  [...text.matchAll(/^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})\n+([^\n]+)/gm)].map(
    ([, version = '', date = '', summary = '']) => ({ version, date, summary }),
  );

/** A release with all it lists: each part of its section by the name the changelog gives it, and the part's lines. */
export type Changes = Release & { parts: { name: string; lines: string[] }[] };

export const changesIn = (text: string): Changes[] =>
  text.split(/^(?=## )/m).flatMap((section) =>
    releasesIn(section).map((release) => ({
      ...release,
      parts: section
        .split(/^### /m)
        .slice(1)
        .map((part) => ({
          name: part.slice(0, part.indexOf('\n')).trim(),
          lines: [...part.matchAll(/^- (.+)$/gm)].map(([, line = '']) => line),
        })),
    })),
  );

/**
 * A release's summary as it is read at a glance: what its first sentence says up to a colon, without the name and the
 * version the page has over it already, and then what follows, a sentence at a time.
 */
export const told = (summary: string, lang: Lang) => {
  const opens = (text: string) => text.slice(0, 1).toLocaleUpperCase(lang) + text.slice(1);
  const [first = '', ...rest] = summary
    .replace(/^appdyno \d+\.\d+\.\d+(?:['’]\p{L}+|,)?\s+/u, '')
    .split(/(?<=\.)\s+/);
  const colon = first.indexOf(': ');
  return {
    headline: opens(colon < 0 ? first.replace(/\.$/, '') : first.slice(0, colon)),
    points: colon < 0 ? rest : [opens(first.slice(colon + 2)), ...rest],
  };
};

/** The changelog's name, in each language, for what an upgrade must mind. */
export const BREAKING: Readonly<Record<Lang, string>> = {
  en: 'Breaking',
  tr: 'Uyumluluğu bozan değişiklikler',
};

/** Every release, newest first, in a language, with all it lists. */
export const allChanges = (lang: Lang) => changesIn(read('CHANGELOG', lang));

/** The latest releases, newest first, in a language. */
export const releases = (lang: Lang, count = 3) =>
  releasesIn(read('CHANGELOG', lang)).slice(0, count);

/** The apostrophe of a word as the site's own words write it: the repository's Markdown keeps the straight one. */
export const curly = (md: string) =>
  md.replace(
    /(`[^`]+`|\]\([^)]*\))|(?<=[\p{L}\p{N}`])'(?=\p{L})/gu,
    (_, kept?: string) => kept ?? '’',
  );

/**
 * Markdown's inline code and links in a line, as HTML: code kept, a link as its words, or as `link` writes it.
 * Everything else is escaped.
 */
export const inline = (md: string, link = (words: string, _to: string) => words) =>
  keysOf(curly(md))
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, words: string, to: string) => link(words, to))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

/** The changelog has a page here too, outside docs/. */
const CHANGELOG: Readonly<Record<string, string>> = {
  'CHANGELOG.md': pathIn('en', '/changelog/'),
  'CHANGELOG.tr.md': pathIn('tr', '/changelog/'),
};

/** A line of the README with its links, to the site's own pages where they lead to what it shows. */
export const linked = (md: string) => {
  const pages = new Set(pagesIn(join(ROOT, 'docs')));
  return inline(
    md,
    (words, to) => `<a href="${CHANGELOG[to] ?? linkOf(to, '../README.md', pages)}">${words}</a>`,
  );
};

/** The README's headings of each table the site shows, in each language. */
export const HEADINGS = {
  speed: { en: 'Speed', tr: 'Hız' },
  apps: { en: 'On real apps', tr: 'Gerçek uygulamalarda' },
  clients: { en: 'MCP clients', tr: 'MCP istemcileri' },
} as const;
