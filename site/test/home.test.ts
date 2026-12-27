import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { home } from '../src/i18n/home/index.ts';
import { HEADINGS, inline, readmeTable, releases, releasesIn, tableUnder } from '../src/repo.ts';
import { CATALOG, DIED, FLOW, RECORDED, REPLAY } from '../src/shop.ts';
import { LANGS } from '../src/site.ts';
import { TOOL_COUNT, toolsIn } from '../src/tools.ts';

/** A value's shape: its keys, and each list's length, so two languages can be held to one. */
const shapeOf = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(shapeOf)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shapeOf(inner)]))
      : typeof value;

test('the home page says the same things in each language, and nothing in either is empty', () => {
  assert.deepEqual(shapeOf(home.tr), shapeOf(home.en));
  const empty = (value: unknown, at: string): string[] =>
    typeof value === 'string'
      ? value.trim()
        ? []
        : [at]
      : Object.entries(value as object).flatMap(([key, inner]) => empty(inner, `${at}.${key}`));
  for (const lang of LANGS) assert.deepEqual(empty(home[lang], lang), []);
});

test('the home page says what the example proves, as its own files have it', () => {
  const readme = readFileSync(
    new URL('../../docs/examples/shop/README.md', import.meta.url),
    'utf8',
  );
  const cause = 'discount(forQuantity:)';
  assert.ok(readme.includes(cause));
  // three bags, five off a hundred for a line of two or more, as the app rounds it
  const bag = CATALOG.find((p) => p.name === 'Coffee beans')?.cents ?? 0;
  const paid = `$${(Math.round((3 * bag * 95) / 100) / 100).toFixed(2)}`;
  for (const lang of LANGS) {
    const { loop, keep } = home[lang];
    assert.ok(loop.cause.startsWith(cause), `${lang}: ${loop.cause}`);
    assert.equal(keep.placed, `Order placed: ${paid}`);
    assert.ok(keep.after.includes(paid), `${lang}: ${keep.after}`);
  }
});

test("each device's guide is a page the docs have in both languages", () => {
  for (const lang of LANGS)
    for (const [name, , guide] of home[lang].devices.kinds) {
      const page = /^\/docs\/(.+)\/$/.exec(guide ?? '')?.[1];
      assert.ok(page, `${name} leads to ${guide}, which is no page of the docs`);
      for (const end of ['.md', '.tr.md'])
        assert.ok(existsSync(new URL(`../../docs/${page}${end}`, import.meta.url)), page + end);
    }
});

test('what is said of where your data goes names the companies whose phones a build goes to', () => {
  for (const lang of LANGS) {
    const { trust, faq, devices } = home[lang];
    const free = faq.items.find((item) => item.a.includes('MIT'))?.a ?? '';
    for (const said of [trust.items.join(' '), free, devices.cloud.text])
      for (const company of ['BrowserStack', 'TestMu']) assert.ok(said.includes(company), said);
    const page = /^\/docs\/(.+)\/$/.exec(devices.cloud.guide)?.[1];
    for (const end of ['.md', '.tr.md'])
      assert.ok(existsSync(new URL(`../../docs/${page}${end}`, import.meta.url)), `${page}${end}`);
  }
});

test('a table is read from under its heading, with the paragraph that says what was run', () => {
  const text =
    '# A\n\n## Speed\n\nRun on a Mac:\n\n| call | ms |\n| --- | --: |\n| tap | 1 |\n| read | 2 |\n\nAfter.\n';
  assert.deepEqual(tableUnder(text, 'Speed'), {
    head: ['call', 'ms'],
    rows: [
      ['tap', '1'],
      ['read', '2'],
    ],
    before: 'Run on a Mac.',
    after: ['After.'],
  });
  assert.throws(() => tableUnder(text, 'Size'), /no heading/);
  assert.throws(
    () => tableUnder('## Speed\n\nNone.\n\n## Next\n\n| a |\n| - |\n', 'Speed'),
    /no table/,
  );
});

test("the README's tables the site shows are there in each language, a row as wide as its head", () => {
  for (const lang of LANGS)
    for (const { [lang]: heading } of Object.values(HEADINGS)) {
      const { head, rows, before } = readmeTable(lang, heading);
      assert.ok(rows.length > 0 && before, `${lang} ${heading}`);
      for (const row of rows)
        assert.equal(row.length, head.length, `${lang} ${heading}: ${row[0]}`);
    }
});

test('the latest releases come newest first, each with its date and first line', () => {
  assert.deepEqual(
    releasesIn('# Changes\n\n## 1.2.0 - 2026-02-01\n\nTwo.\n\n## 1.1.0 - 2026-01-01\nOne.\n'),
    [
      { version: '1.2.0', date: '2026-02-01', summary: 'Two.' },
      { version: '1.1.0', date: '2026-01-01', summary: 'One.' },
    ],
  );
  for (const lang of LANGS) assert.equal(releases(lang).length, 3, lang);
});

test("Markdown's code stays code, a link its words, and nothing else is markup", () => {
  assert.equal(
    inline('a `x<y` and [the guide](docs/guides/clients.md), **bold** <b>'),
    'a <code>x&lt;y</code> and the guide, bold &lt;b&gt;',
  );
});

test("the tools are counted from the server's own groups", () => {
  assert.deepEqual(
    toolsIn(
      "export const TOOLSETS = {\n  core: ['tap', 'read_screen'],\n  more: ['inspect_app'],\n} as const;",
    ),
    ['tap', 'read_screen', 'inspect_app'],
  );
  const source = readFileSync(
    new URL('../../packages/ops/src/toolsets.ts', import.meta.url),
    'utf8',
  );
  assert.equal(TOOL_COUNT, toolsIn(source).length);
  assert.ok(TOOL_COUNT > 10);
});

test("the shop example's lines are its own: the crash, the flow that keeps it out, and its replay", () => {
  // why it died and the example's own report, by a path that is nobody's
  assert.match(
    DIED[0] ?? '',
    /^APP_NOT_RUNNING: .*the app died: EXC_\w+ .+ \(\/Users\/you\/Library\/Logs\/DiagnosticReports\/Shop-[\d-]+\.ips\)$/,
  );
  assert.ok(DIED.some((line) => line.includes('Fatal error: Index out of range')));
  for (const lang of LANGS) {
    assert.equal(FLOW.at(-1), `assert text="${home[lang].keep.placed}"`);
    assert.ok(FLOW.includes(`app ${home.en.loop.prompt.split(' ')[1]?.replace(/,$/, '')}`));
  }
  assert.match(REPLAY, /^npx -y appdyno test flows\/checkout\.flow /);
  // the recorded run ends on the tap that took the app down
  assert.equal(RECORDED.calls.at(-1)?.args, '{"selector":{"text":"Place order"}}');
  assert.ok(RECORDED.calls.every((call) => Number.isInteger(call.ms) && call.ms > 0));
});
