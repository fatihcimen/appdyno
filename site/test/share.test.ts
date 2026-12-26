import assert from 'node:assert/strict';
import { test } from 'node:test';
import { words } from '../src/i18n/index.ts';
import { LANGS, SHARE_KINDS, shareImageOf, shareKindOf } from '../src/site.ts';

test('a page is of the part of the site its path says', () => {
  assert.equal(shareKindOf('/'), 'landing');
  assert.equal(shareKindOf('/tr/'), 'landing');
  assert.equal(shareKindOf('/404.html'), 'landing');
  assert.equal(shareKindOf('/docs/guides/flows/'), 'guides');
  assert.equal(shareKindOf('/tr/docs/examples/shop/'), 'guides');
  assert.equal(shareKindOf('/docs/reference/tools/'), 'reference');
  assert.equal(shareKindOf('/tr/docs/'), 'reference');
});

test('each part has an image of its own in each language, and lines that fit', () => {
  const images = LANGS.flatMap((lang) => SHARE_KINDS.map((kind) => shareImageOf(lang, kind)));
  assert.equal(new Set(images).size, images.length);
  assert.equal(shareImageOf('en', 'landing'), '/docs/images/social.png');
  assert.equal(shareImageOf('tr', 'guides'), '/share/guides.tr.png');
  for (const lang of LANGS)
    for (const kind of SHARE_KINDS) {
      const { lines, kind: name, alt } = words[lang].share[kind];
      assert.ok(alt, `${lang} ${kind} says what it shows`);
      assert.equal(Boolean(name), kind !== 'landing');
      // three lines under the name at most, and a line no wider than the room left of the hub
      assert.ok(lines.length + (name ? 1 : 0) <= 3, `${lang} ${kind} has too many lines`);
      for (const line of lines) {
        assert.ok(line.length <= 34, `${lang} ${kind}: "${line}" is too long`);
        assert.doesNotMatch(line, /[<&]/);
      }
    }
});
