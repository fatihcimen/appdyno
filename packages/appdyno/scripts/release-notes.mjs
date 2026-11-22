// A release page's text: the changelog's section of a version, under a heading that says the day it came out, its links
// made whole, as a release page is no folder. `.github/workflows/release.yml` writes it before anything that cannot be
// taken back.
//   node packages/appdyno/scripts/release-notes.mjs <version>     the base of a link is $GITHUB_SERVER_URL/$GITHUB_REPOSITORY
// Exits 1 where either language's changelog has no `## <version> - YYYY-MM-DD` heading, nothing under it, or a figure
// still to be measured, as `[[MAC:device-pane-first]]`.
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const repo = join(import.meta.dirname, '../../..');

/**
 * The section of `version` in a changelog's text, its relative links made whole on the repository at that tag: none
 * where no heading names that version with a date.
 * @param {string} text
 * @param {string} version
 * @param {string} repository  as `https://github.com/owner/name`
 */
export function notesOf(text, version, repository) {
  const lines = text.split('\n');
  const head = `## ${version} - `;
  const at = lines.findIndex(
    (l) => l.startsWith(head) && /^\d{4}-\d\d-\d\d$/.test(l.slice(head.length)),
  );
  if (at < 0) return undefined;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  const body = lines
    .slice(at + 1, end < 0 ? undefined : end)
    .join('\n')
    .replace(/\]\(([A-Za-z][^):]*)\)/g, `](${repository}/blob/v${version}/$1)`)
    .trim();
  return body ? `${body}\n` : undefined;
}

/**
 * A figure written as `[[MAC:device-pane-first]]` until it is measured: none may go out in a release's notes.
 * @param {string} text
 */
export const placeholderIn = (text) => /\[\[[A-Z]+:[^\]\n]+\]\]/.exec(text)?.[0];

function main() {
  const version = process.argv[2];
  if (!version) {
    console.error('usage: release-notes.mjs <version>');
    return 2;
  }
  const repository = `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? 'fatihcimen/appdyno'}`;
  const [notes, ...others] = ['CHANGELOG.md', 'CHANGELOG.tr.md'].map((file) => {
    const said = notesOf(readFileSync(join(repo, file), 'utf8'), version, repository);
    if (!said)
      console.error(
        `${file} has no section under "## ${version} - YYYY-MM-DD": date the heading the day it is released`,
      );
    const left = said && placeholderIn(said);
    if (left)
      console.error(`${file} under ${version} holds ${left}, a figure still to be measured`);
    return left ? undefined : said;
  });
  if (!notes || others.includes(undefined)) return 1;
  process.stdout.write(notes);
  return 0;
}

if (realpathSync(process.argv[1] ?? '') === import.meta.filename) process.exitCode = main();
