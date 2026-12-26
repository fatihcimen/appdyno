import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { home } from '../src/i18n/home/index.ts';
import { words } from '../src/i18n/index.ts';
import { LANGS, SHARE, SHARE_KINDS, shareImageOf, shareKindOf } from '../src/site.ts';

test('a page is of the part of the site its path says', () => {
  assert.equal(shareKindOf('/'), 'landing');
  assert.equal(shareKindOf('/tr/'), 'landing');
  assert.equal(shareKindOf('/404.html'), 'landing');
  assert.equal(shareKindOf('/docs/guides/flows/'), 'guides');
  assert.equal(shareKindOf('/tr/docs/examples/shop/'), 'guides');
  assert.equal(shareKindOf('/docs/reference/tools/'), 'reference');
  assert.equal(shareKindOf('/tr/docs/'), 'reference');
});

test('each part has an image of its own in each language, small enough to come with a message, and words that fit', () => {
  const images = LANGS.flatMap((lang) => SHARE_KINDS.map((kind) => shareImageOf(lang, kind)));
  assert.equal(new Set(images).size, images.length);
  assert.equal(shareImageOf('en', 'landing'), '/share/landing.png');
  assert.equal(shareImageOf('tr', 'guides'), '/share/guides.tr.png');
  for (const lang of LANGS)
    for (const kind of SHARE_KINDS) {
      const { title, said, alt } = words[lang].share[kind];
      assert.ok(alt, `${lang} ${kind} says what it shows`);
      // three lines under the title at most, at the size a small card is read at
      assert.ok(said.length <= 84, `${lang} ${kind}: "${said}" is too long`);
      assert.doesNotMatch(title + said, /[<&]/);
      if (kind === 'landing') assert.equal(title, home[lang].hero.title);
      const png = readFileSync(new URL(`../public${shareImageOf(lang, kind)}`, import.meta.url));
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [SHARE.width, SHARE.height]);
      assert.ok(png.length < 200_000, `${lang} ${kind} is ${png.length} bytes`);
    }
});
