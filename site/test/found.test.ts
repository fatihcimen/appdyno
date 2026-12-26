import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withClients } from '../src/clients.ts';
import { pageOf } from '../src/docs/transform.ts';
import { feedOf } from '../src/feed.ts';
import { bench } from '../src/i18n/benchmarks/index.ts';
import { changes } from '../src/i18n/changes/index.ts';
import { words } from '../src/i18n/index.ts';
import { mac } from '../src/i18n/mac/index.ts';
import { playground } from '../src/i18n/playground/index.ts';
import { start } from '../src/i18n/start/index.ts';
import { datesIn, sourcesOf } from '../src/lastmod.ts';
import { changesIn } from '../src/repo.ts';
import { LANGS } from '../src/site.ts';

test('each page says itself whole in a search result: no title over 62 characters, no description over 160', () => {
  for (const lang of LANGS)
    for (const { title, description } of [
      words[lang].meta,
      mac[lang],
      playground[lang],
      start[lang],
      bench[lang],
      changes[lang],
    ]) {
      const said = withClients(lang, description);
      assert.ok(title.length <= 62, `${title.length}: ${title}`);
      assert.ok(said.length >= 80 && said.length <= 160, `${said.length}: ${said}`);
    }
});

test("a page's first paragraph is its description also where it begins with a figure", () => {
  const text = '# Upgrade\n\n1.5 reads old flows as they are.\n\n| a |\n| - |\n\nLater words.\n';
  assert.equal(
    pageOf(text, 'guides/upgrade-1.5.md', new Set()).description,
    '1.5 reads old flows as they are.',
  );
  // a numbered list is no paragraph
  assert.equal(
    pageOf('# A\n\n1. One\n2. Two\n\nWords.\n', 'a.md', new Set()).description,
    'Words.',
  );
});

test('a page was changed when the newest of what it is made of was', () => {
  const dates = datesIn(
    '\u00012026-12-20T10:00:00+03:00\n\ndocs/guides/flows.md\nREADME.md\n' +
      '\u00012026-11-02T10:00:00+03:00\n\ndocs/guides/flows.md\nsite/src/i18n/mac/en.ts\n',
  );
  assert.equal(dates.get('docs/guides/flows.md'), '2026-12-20T10:00:00+03:00');
  assert.equal(dates.get('site/src/i18n/mac/en.ts'), '2026-11-02T10:00:00+03:00');
  // a page of its own, or the first page of a folder
  const beside = sourcesOf('/tr/docs/guides/flows/').map((file) =>
    file.replace('docs/guides/flows', ''),
  );
  assert.deepEqual(beside, ['.tr.md', '/README.tr.md']);
  assert.ok(sourcesOf('/mac/').includes('site/src/i18n/mac/en.ts'));
  assert.ok(sourcesOf('/tr/').includes('site/src/i18n/home/tr.ts'));
});

test('a release is read from the changelog with what each of its parts lists', () => {
  const text =
    '# Changelog\n\n## Unreleased\n\n### Added\n\n- Soon.\n\n## 1.2.0 - 2026-02-03\n\nWhat it is.\n\n### Added\n\n- One.\n- Two.\n\n### Fixed\n\n- Three.\n\n## 1.1.0 - 2026-01-02\n\nBefore.\n\n### Fixed\n\n- Four.\n';
  assert.deepEqual(changesIn(text), [
    {
      version: '1.2.0',
      date: '2026-02-03',
      summary: 'What it is.',
      parts: [
        { name: 'Added', lines: ['One.', 'Two.'] },
        { name: 'Fixed', lines: ['Three.'] },
      ],
    },
    {
      version: '1.1.0',
      date: '2026-01-02',
      summary: 'Before.',
      parts: [{ name: 'Fixed', lines: ['Four.'] }],
    },
  ]);
});

test('the feed has each release, its words escaped, by an address that stays', () => {
  const xml = feedOf(
    'en',
    [{ version: '1.2.0', date: '2026-02-03', summary: 'A `tap` & <more>.', parts: [] }],
    'Changes',
    'What changed.',
  );
  assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>/);
  assert.match(
    xml,
    /<guid isPermaLink="true">https:\/\/appdyno\.dev\/changelog\/#v1\.2\.0<\/guid>/,
  );
  assert.match(xml, /<pubDate>Tue, 03 Feb 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<description>A tap &amp; &lt;more&gt;\.<\/description>/);
});

test('the icons a browser and a phone ask for by name are there, at their sizes', () => {
  const read = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url));
  const ico = read('favicon.ico');
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2)], [0, 1]);
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i]);
  assert.deepEqual(sizes, [32, 48]);
  const touch = read('apple-touch-icon.png');
  assert.deepEqual([touch.readUInt32BE(16), touch.readUInt32BE(20)], [180, 180]);
});
