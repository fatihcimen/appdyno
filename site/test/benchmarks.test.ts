import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barsOf, msOf } from '../src/components/benchmarks/speed.ts';
import { HEADINGS, linked, readmeTable } from '../src/repo.ts';

test('a time is read as the README writes it, in either language', () => {
  assert.equal(msOf('26 ms'), 26);
  assert.equal(msOf('1,026 ms'), 1026);
  assert.equal(msOf('1.026 ms'), 1026);
  assert.throws(() => msOf('about a second'), /no time/);
});

test('both languages draw the same bars, each a part of the longest call', () => {
  const [en, tr] = (['en', 'tr'] as const).map((lang) =>
    barsOf(readmeTable(lang, HEADINGS.speed[lang])),
  );
  assert.ok(en && tr);
  assert.deepEqual(
    en.map((bar) => bar.times.map(({ ms, part }) => [ms, part])),
    tr.map((bar) => bar.times.map(({ ms, part }) => [ms, part])),
  );
  const parts = en.flatMap((bar) => bar.times.map(({ part }) => part));
  assert.equal(Math.max(...parts), 100);
  assert.ok(Math.min(...parts) > 0);
});

test("a line of the README keeps its links, to the site's own pages", () => {
  assert.equal(
    linked('[Speed](docs/reference/perf.md#speed) has `every` <call>.'),
    '<a href="/docs/reference/perf/#speed">Speed</a> has <code>every</code> &lt;call&gt;.',
  );
  assert.equal(
    linked('[Hız](docs/reference/perf.tr.md#hız)'),
    '<a href="/tr/docs/reference/perf/#hız">Hız</a>',
  );
  assert.equal(linked('[changelog](CHANGELOG.md)'), '<a href="/changelog/">changelog</a>');
  assert.equal(linked('[günlük](CHANGELOG.tr.md)'), '<a href="/tr/changelog/">günlük</a>');
  assert.equal(
    linked('[x](https://example.com/a?b=1&c=2)'),
    '<a href="https://example.com/a?b=1&amp;c=2">x</a>',
  );
});
