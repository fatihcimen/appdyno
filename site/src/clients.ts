import { HEADINGS, readmeTable, repoFile } from './repo.ts';
import type { Lang } from './site.ts';

/**
 * The MCP clients as the repository says them, in their one place: which were tested and which should work, from the
 * README's table, and how each is set up, from its own section of the clients guide. The site never writes a client's
 * name itself, so a client added, renamed or tested is shown at the next build.
 */

/** The names in the README's table of clients: its first row, connected and tested, and its last, not tried. */
export const clientsOf = (lang: Lang) => {
  const { rows } = readmeTable(lang, HEADINGS.clients[lang]);
  const tested = rows[0]?.[1] ?? '';
  const untried = rows.at(-1)?.[1] ?? '';
  if (rows.length < 2 || !tested || !untried)
    throw new Error("the README's table of clients has no tested or untried row");
  return { tested, untried, names: tested.split(',').map((name) => name.trim()) };
};

/**
 * Words with the clients' names in them, as the README has them: `{tested}` and `{untried}` are its lists, `{names}` is
 * any one of the tested, and `{every}` all of them.
 */
export const withClients = (lang: Lang, words: string) => {
  const { tested, untried, names } = clientsOf(lang);
  // British English puts no comma before the last of a list, as the docs do not
  const list = (type: 'conjunction' | 'disjunction') =>
    new Intl.ListFormat(lang === 'en' ? 'en-GB' : lang, { type }).format(names);
  return words
    .replaceAll('{tested}', tested)
    .replaceAll('{untried}', untried)
    .replaceAll('{names}', list('disjunction'))
    .replaceAll('{every}', list('conjunction'));
};

/** How a client is set up by hand: a command to run, or a file and what goes in it, and how to check it worked. */
export type Setup = {
  name: string;
  anchor: string;
  add?: string;
  file?: string;
  text?: string;
  check: string;
};

/** A heading's anchor as the docs give it: lower case, its punctuation gone, its spaces hyphens. */
export const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    .replaceAll(' ', '-');

/** A client's setup, from its section of a clients guide: the section whose heading starts with its name. */
export const setupIn = (guide: string, name: string): Setup => {
  const lines = guide.split('\n');
  const at = lines.findIndex((line) => line === `### ${name}` || line.startsWith(`### ${name} `));
  if (at < 0) throw new Error(`the clients guide has no section for ${name}`);
  const end = lines.findIndex((line, i) => i > at && /^#{2,3} /.test(line));
  const section = lines.slice(at + 1, end < 0 ? undefined : end).join('\n');
  const heading = (lines[at] ?? '').slice(4);
  // a file's contents: the first fenced block, its indent under a list item taken off
  const fence = /^( *)```\w*\n([^]*?)\n\1```$/m.exec(section);
  const indent = fence?.[1] ?? '';
  const text = fence?.[2]
    ?.split('\n')
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
    .join('\n');
  const codes = [...section.replace(/^ *```[^]*?^ *```$/gm, '').matchAll(/`([^`\n]+)`/g)].map(
    (m) => m[1] ?? '',
  );
  const add = codes.find((code) => / mcp add /.test(code));
  const file = codes.find((code) => code.startsWith('~/'));
  const check = codes.find((code) => / mcp list$|^MCP: List Servers$/.test(code));
  const named = { name: heading, anchor: anchorOf(heading) };
  if (check && add) return { ...named, add, check };
  if (check && text && file) return { ...named, file, text, check };
  throw new Error(`the clients guide's section for ${name} has no command and check`);
};

/** Each tested client's setup, in the README's order, from the clients guide in a language. */
export const setupsOf = (lang: Lang) => {
  const guide = repoFile(`docs/guides/clients${lang === 'tr' ? '.tr' : ''}.md`);
  return clientsOf(lang).names.map((name) => setupIn(guide, name));
};
