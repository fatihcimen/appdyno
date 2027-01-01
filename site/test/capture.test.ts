import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPTURE, FAILED, WORKED, copiesOf, differOf, span } from '../src/capture.ts';
import { repoFile } from '../src/repo.ts';
import { LANGS } from '../src/site.ts';

test("the sample capture's requests are the file's own, in the order they went out", () => {
  const { entries } = JSON.parse(repoFile('packages/testing/src/fixtures/shop.har')).log;
  assert.equal(CAPTURE.length, entries.length);
  assert.ok(CAPTURE.every((call, i) => call.at >= (CAPTURE[i - 1]?.at ?? 0)));
  assert.ok(CAPTURE.every((call) => call.at + call.ms <= span));
});

test('a filter keeps what its name says, and each keeps something and leaves something', () => {
  const kept = (is: (call: (typeof CAPTURE)[number]) => boolean) => CAPTURE.filter(is).length;
  for (const key of ['bad', 'slow', 'checkout'] as const) {
    const count = kept((call) => call.is.includes(key));
    assert.ok(count > 1 && count < CAPTURE.length, `${key}: ${count}`);
  }
  for (const call of CAPTURE) {
    assert.equal(call.is.includes('bad'), call.status === 0 || call.status >= 400, call.path);
    assert.equal(call.is.includes('slow'), call.ms > 500, call.path);
  }
});

test('the two checkouts compared differ as the guide says they do', () => {
  assert.deepEqual([FAILED.status, WORKED.status], [500, 201]);
  const differs = differOf(FAILED, WORKED);
  for (const lang of LANGS) {
    const guide = repoFile(`docs/guides/network${lang === 'tr' ? '.tr' : ''}.md`);
    for (const [key, worked, failed] of differs)
      assert.ok(
        guide.includes(`response.${key}: ${worked ?? 'none'} → ${failed ?? 'none'}`),
        `${lang}: ${key}`,
      );
  }
});

test('a request is written for each language with its address, its method and its body', () => {
  const copies = copiesOf(FAILED);
  assert.deepEqual(
    copies.map(([name]) => name),
    ['cURL', 'fetch', 'URLSession', 'Kotlin', 'Python'],
  );
  for (const [name, text] of copies) {
    assert.ok(text.includes('https://api.shop.test/v1/checkout'), name);
    assert.ok(text.includes('POST') || text.includes('.post('), name);
    assert.ok(FAILED.sent && text.replaceAll('\\', '').includes(FAILED.sent), name);
  }
});
