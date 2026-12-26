import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAID } from '../src/docs/said.ts';
import {
  framed,
  keysOf,
  linkOf,
  listedIn,
  pageOf,
  routeOf,
  sourceOf,
} from '../src/docs/transform.ts';

const pages = new Set([
  'README.md',
  'README.tr.md',
  'guides/flows.md',
  'guides/flows.tr.md',
  'reference/perf.md',
  'reference/perf.tr.md',
  'examples/shop/README.md',
]);

test('a file of docs/ has its route in its language', () => {
  assert.equal(routeOf(sourceOf('README.md')), '/docs/');
  assert.equal(routeOf(sourceOf('README.tr.md')), '/tr/docs/');
  assert.equal(routeOf(sourceOf('guides/flows.tr.md')), '/tr/docs/guides/flows/');
  assert.equal(routeOf(sourceOf('examples/shop/README.md')), '/docs/examples/shop/');
});

test('the return key is drawn as a sign of the text, not as an emoji', () => {
  assert.equal(keysOf('**Repeat** (⌘↩)'), '**Repeat** (⌘↩\uFE0E)');
  assert.match(pageOf('# Keys\n\nSend is ⌘↩.', 'guides/flows.md', pages).body, /⌘↩\uFE0E\.$/);
});

test('a link leads to a page, an image or the file on GitHub', () => {
  const from = (link: string) => linkOf(link, 'guides/flows.tr.md', pages);
  assert.equal(from('../reference/perf.tr.md#kapı'), '/tr/docs/reference/perf/#kapı');
  assert.equal(from('flows.md'), '/docs/guides/flows/');
  assert.equal(from('../README.tr.md'), '/tr/docs/');
  assert.equal(from('../images/perf-gate.tr.svg'), '/docs/images/perf-gate.tr.svg');
  assert.equal(
    from('../../CONTRIBUTING.tr.md#commits'),
    'https://github.com/fatihcimen/appdyno/blob/main/CONTRIBUTING.tr.md#commits',
  );
  assert.equal(
    from('../examples/perf-gate.yml'),
    'https://github.com/fatihcimen/appdyno/blob/main/docs/examples/perf-gate.yml',
  );
  assert.equal(
    from('../../README.md'),
    'https://github.com/fatihcimen/appdyno/blob/main/README.md',
  );
  assert.equal(from('#here'), '#here');
  assert.equal(from('https://example.com/a.md'), 'https://example.com/a.md');
});

test('a page gives its title, its description and its body on the site', () => {
  const text = [
    '# Flows',
    '',
    '[Türkçe](flows.tr.md)',
    '',
    'A flow is what an agent did, **kept**. See [Performance](../reference/perf.md#the-gate).',
    '',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="../images/a.dark.svg">',
    '  <img src="../images/a.svg" alt="A picture">',
    '</picture>',
    '',
    'In code `[x](flows.md)` stays.',
    '',
    '```md',
    '[y](flows.md)',
    '```',
  ].join('\n');
  const page = pageOf(text, 'guides/flows.md', pages);
  assert.equal(page.title, 'Flows');
  assert.equal(page.description, 'A flow is what an agent did, kept. See Performance.');
  assert.ok(!page.body.includes('Türkçe'));
  assert.ok(page.body.includes('[Performance](/docs/reference/perf/#the-gate)'));
  assert.ok(
    page.body.includes(
      '<img class="dark:sl-hidden" src="/docs/images/a.svg" alt="A picture"><img class="light:sl-hidden" src="/docs/images/a.dark.svg" alt="A picture">',
    ),
  );
  assert.ok(page.body.includes('`[x](flows.md)`'));
  assert.ok(page.body.includes('```md\n[y](flows.md)\n```'));
});

test('a long first paragraph is cut at a word', () => {
  const page = pageOf(`# T\n\n${'word '.repeat(60)}`, 'a.md', pages);
  assert.ok(page.description.length <= 161);
  assert.ok(page.description.endsWith('word…'));
});

test('a page with no heading is refused', () => {
  assert.throws(() => pageOf('no heading', 'a.md', pages), /no heading/);
});

test('what a search result says of a page is of a page docs/ has, in both languages', () => {
  for (const [file, said] of Object.entries(SAID)) {
    assert.ok(existsSync(new URL(`../../docs/${file}`, import.meta.url)), file);
    const other = file.endsWith('.tr.md')
      ? file.replace(/\.tr\.md$/, '.md')
      : file.replace(/\.md$/, '.tr.md');
    assert.ok(other in SAID, `${file} is said in one language only`);
    assert.ok(said.length <= 160, `${file}: ${said.length} characters`);
  }
});

test('a page stands in the sidebar where its index lists it, under the name given there', () => {
  const listed = listedIn(
    [
      '1. [Simulators first](guides/ios-simulator.md), then [Tools, at a glance](reference/tools.md#at-a-glance).',
      '| [An iOS simulator](guides/ios-simulator.md) | drive one |',
      '| [Tools](reference/tools.md) | every tool |',
    ].join('\n'),
  );
  assert.deepEqual(
    [...listed],
    [
      ['guides/ios-simulator.md', { order: 1, label: 'An iOS simulator' }],
      ['reference/tools.md', { order: 2, label: 'Tools' }],
    ],
  );
});

test('the index of each language names every guide of a device in a few words', () => {
  for (const end of ['.md', '.tr.md']) {
    const index = readFileSync(new URL(`../../docs/README${end}`, import.meta.url), 'utf8');
    const listed = listedIn(index);
    for (const guide of ['ios-simulator', 'android-emulator', 'iphone', 'android-phone']) {
      const label = listed.get(`guides/${guide}${end}`)?.label ?? '';
      assert.ok(label && label.length <= 30, `guides/${guide}${end}: "${label}"`);
    }
  }
});

test('a table stands in a frame that can scroll, named by what its columns hold', () => {
  const table = (head: string) =>
    `<table><thead><tr>${head}</tr></thead><tbody><tr><td>1</td></tr></tbody></table>`;
  assert.equal(
    framed(
      `<p>a</p>${table('<th></th><th style="text-align:right"><code>tap</code> &amp; type</th>')}`,
    ),
    '<p>a</p><div class="frame" data-scrolls="tap &amp;amp; type">'.replace('&amp;amp;', '&amp;') +
      // a corner with nothing in it heads no column
      `${table('<td></td><th style="text-align:right"><code>tap</code> &amp; type</th>')}</div>`,
  );
  assert.equal(framed('<p>none</p>'), '<p>none</p>');
});
