// What docs/reference/clients-tried.json holds, the last run of the MCP clients against appdyno, and the two pages that
// say it in two languages: the README's table and the guide's. `try-clients.mjs` writes both, and a test holds them.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * How long a new install took to its first read of a screen, from its server's start, and to the next, in milliseconds.
 * @typedef {{ device: string; first: number; next: number }} First
 */
/** @typedef {{ appdyno: string; on: string; tools: number; clients: Record<string, string>; reads: First[] }} Tried */

const root = join(import.meta.dirname, '..');
const RECORD = 'docs/reference/clients-tried.json';

/**
 * Where a page says the run: from one phrase to the next, both its own. What stands outside, as what a client called
 * itself on an earlier day, is of its own run and stays.
 * @type {{ file: string; from: string; to: string; clients: string[]; reads?: boolean }[]}
 */
export const SAID = [
  ...[
    ['README.md', '| **Tested** ', '| **Should work** '],
    ['README.tr.md', '| **Test edildi** ', '| **Çalışması beklenir** '],
  ].map(([file = '', from = '', to = '']) => ({
    file,
    from,
    to,
    clients: ['Claude Code', 'Gemini CLI', 'opencode', 'Codex CLI', 'Cline CLI'],
  })),
  ...[
    ['docs/guides/clients.md', '## What this was tried on', 'No model was called in any of these.'],
    ['docs/guides/clients.tr.md', '## Neyle denendi', 'Bunların hiçbirinde bir model çağrılmadı.'],
  ].map(([file = '', from = '', to = '']) => ({
    file,
    from,
    to,
    reads: true,
    clients: ['Claude Code', 'Gemini CLI', 'opencode', 'Codex CLI', 'Cline CLI', 'MCP Inspector'],
  })),
];

export function tried() {
  /** @type {unknown} */
  const kept = JSON.parse(readFileSync(join(root, RECORD), 'utf8'));
  return /** @type {Tried} */ (kept);
}

/**
 * The part of a page that says the run.
 * @param {string} text
 * @param {{ file: string; from: string; to: string }} where
 */
function part(text, { file, from, to }) {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`${file} has no "${from}" before "${to}"`);
  return { before: text.slice(0, start), said: text.slice(start, end), after: text.slice(end) };
}

/** What a page has to say of a run, each as its words stand there. @param {Tried} t @param {string[]} clients */
const words = (t, clients) => [
  `appdyno ${t.appdyno}`,
  t.on,
  ...clients.map((name) => `${name} ${String(t.clients[name])}`),
];

/**
 * The first reads as the guide says them.
 * @param {'en' | 'tr'} lang
 * @param {First[]} reads
 */
export function readsSaid(lang, reads) {
  /** @param {number} ms */
  const s = (ms) => {
    if (ms < 1000) return `${ms} ms`;
    const tenths = (Math.round(ms / 100) / 10).toFixed(1);
    return lang === 'en' ? `${tenths} s` : `${tenths.replace('.', ',')} sn`;
  };
  if (lang === 'tr')
    return `Yeni bir kurulum ilk ekranını sunucusu başladıktan sonra okudu: ${reads
      .map((r) => `${r.device} ${s(r.first)}, sonraki okuma ${s(r.next)}`)
      .join('; ')}.`;
  return `A new install read its first screen ${reads
    .map(
      (r, i) =>
        `${s(r.first)} after${i ? '' : ' its server started'} on an ${r.device}, and the next in ${s(r.next)}`,
    )
    .join('; ')}.`;
}

/** @param {string} file */
const langOf = (file) => (file.endsWith('.tr.md') ? 'tr' : 'en');

/** What a page does not say of the last run: none where it is up to date. @param {Tried} t */
export const unsaid = (t = tried()) =>
  SAID.flatMap((where) => {
    const { said } = part(readFileSync(join(root, where.file), 'utf8'), where);
    const reads = where.reads ? [readsSaid(langOf(where.file), t.reads)] : [];
    return [...words(t, where.clients), ...reads]
      .filter((w) => !said.includes(w))
      .map((w) => `${where.file}: ${w}`);
  });

/**
 * A page with a new run in place of the last one.
 * @param {string} text
 * @param {(typeof SAID)[number]} where
 * @param {Tried} was
 * @param {Tried} now
 */
export function retold(text, where, was, now) {
  const { before, said, after } = part(text, where);
  const old = words(was, where.clients);
  const next = words(now, where.clients);
  const told = old.reduce((page, w, i) => page.replaceAll(w, next[i] ?? w), said);
  const counted = told.replaceAll(
    new RegExp(`\\b${was.tools}(?= (tools|aracı))`, 'g'),
    String(now.tools),
  );
  const lang = langOf(where.file);
  const timed = where.reads
    ? counted.replace(readsSaid(lang, was.reads), readsSaid(lang, now.reads))
    : counted;
  return before + timed + after;
}

/** The run kept, and both pages told of it. @param {Tried} now */
export function keep(now) {
  const was = tried();
  for (const where of SAID) {
    const file = join(root, where.file);
    writeFileSync(file, retold(readFileSync(file, 'utf8'), where, was, now));
  }
  writeFileSync(join(root, RECORD), `${JSON.stringify(now, null, 2)}\n`);
}
