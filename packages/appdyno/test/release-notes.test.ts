import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { notesOf, placeholderIn } from '../scripts/release-notes.mjs';

const root = join(import.meta.dirname, '../../..');
const REPO = 'https://github.com/owner/name';
const CHANGELOG = [
  '# Changelog',
  '',
  '## Unreleased',
  '',
  '- Next.',
  '',
  '## 1.4.0 - 2026-11-20',
  '',
  '- A [guide](docs/guides/flows.md), [a site](https://appdyno.dev) and [a page](#a).',
  '',
  '## 1.3.0',
  '',
  '- Before dates.',
  '',
  '## 1.3.0-rc.1 - 2026-11-16',
  '',
  '- A candidate.',
].join('\n');

describe("a release's notes", () => {
  it("are its version's section, under a heading with its day, with the links to the repository made whole", () => {
    expect(notesOf(CHANGELOG, '1.4.0', REPO)).toBe(
      `- A [guide](${REPO}/blob/v1.4.0/docs/guides/flows.md), [a site](https://appdyno.dev) and [a page](#a).\n`,
    );
  });

  it('are none under a heading with no day, nor for a version that only begins another', () => {
    expect(notesOf(CHANGELOG, '1.3.0', REPO)).toBeUndefined();
    expect(notesOf(CHANGELOG, '1.3', REPO)).toBeUndefined();
    expect(
      notesOf('## 1.5.0 - 2026-12-01\n\n## 1.4.0 - 2026-11-20\n', '1.5.0', REPO),
    ).toBeUndefined();
  });

  it('hold no figure still to be measured, which Unreleased may hold until the day', () => {
    expect(placeholderIn('took [[MAC:device-pane-first]], and [b] stays')).toBe(
      '[[MAC:device-pane-first]]',
    );
    expect(placeholderIn('- A [guide](docs/guides/flows.md) and [b].')).toBeUndefined();
    for (const file of ['CHANGELOG.md', 'CHANGELOG.tr.md']) {
      const dated = readFileSync(join(root, file), 'utf8')
        .split(/^## /m)
        .filter((s) => /^\S+ - \d{4}-\d\d-\d\d\n/.test(s));
      expect(dated.length, file).toBeGreaterThan(10);
      expect(
        dated.filter((s) => placeholderIn(s)).map((s) => s.split('\n')[0]),
        file,
      ).toEqual([]);
    }
  });

  it('refuse a version whose heading is not dated, saying how it is written', () => {
    const r = spawnSync(
      process.execPath,
      [join(root, 'packages/appdyno/scripts/release-notes.mjs'), '0.0.1'],
      {
        encoding: 'utf8',
      },
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('CHANGELOG.md has no section under "## 0.0.1 - YYYY-MM-DD"');
    expect(r.stderr).toContain('CHANGELOG.tr.md has no section');
  });
});
