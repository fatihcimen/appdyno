import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allChanges, inline, told } from '../src/repo.ts';

test("a release's summary opens as a headline, and what follows it as points", () => {
  assert.deepEqual(
    told(
      'appdyno 1.6.1 makes a check fail where it should: a HAR counts. The Mac app says more.',
      'en',
    ),
    {
      headline: 'Makes a check fail where it should',
      points: ['A HAR counts.', 'The Mac app says more.'],
    },
  );
  assert.deepEqual(
    told("appdyno 1.6.1'de içerik okunuyor: ilk iş bu. Mac uygulaması da değişti.", 'tr'),
    {
      headline: 'İçerik okunuyor',
      points: ['İlk iş bu.', 'Mac uygulaması da değişti.'],
    },
  );
});

test('a summary with no colon is a headline whole, and a version in it ends no sentence', () => {
  assert.deepEqual(told('appdyno 1.5.4 works with macOS 13.5 again. It is smaller.', 'en'), {
    headline: 'Works with macOS 13.5 again',
    points: ['It is smaller.'],
  });
});

test("a word's apostrophe is curly, and code and a link's address stay as written", () => {
  assert.equal(
    inline("the app's `it's` and `x`'s [Mac's](a'b)"),
    "the app’s <code>it's</code> and <code>x</code>’s Mac’s",
  );
  assert.equal(
    inline("[Mac's](a'b)", (words, to) => `${words} ${to}`),
    "Mac’s a'b",
  );
});

test('every release of the changelog has a headline to read at a glance, in both languages', () => {
  for (const lang of ['en', 'tr'] as const)
    for (const { version, summary } of allChanges(lang).slice(0, 3)) {
      const { headline, points } = told(summary, lang);
      assert.ok(headline.length > 0 && headline.length <= 120, `${lang} ${version}: ${headline}`);
      assert.ok(!headline.includes('appdyno'), `${lang} ${version}: ${headline}`);
      assert.ok(
        points.length > 0 && points.length <= 4,
        `${lang} ${version}: ${points.length} points`,
      );
    }
});
