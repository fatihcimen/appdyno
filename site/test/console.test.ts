import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JOBS, jobsOf, lineOf, type Piece } from '../src/components/landing/scenarios.ts';
import { words } from '../src/i18n/index.ts';

const text = (line: Piece[] | undefined) =>
  (line ?? []).map((p) => (typeof p === 'string' ? p : p.text)).join('');
const kinds = (line: Piece[] | undefined) =>
  (line ?? []).flatMap((p) => (typeof p === 'string' ? [] : [`${p.kind}:${p.text}`]));

test("a log's line reads as it did, its colored words in pieces of their own", () => {
  const jobs = jobsOf(words.en);
  const [asked, called, , read] = jobs.checkout.map(lineOf);
  assert.equal(text(asked), 'you: test the checkout with three bags');
  assert.deepEqual(kinds(asked), ['ask:you: test the checkout with three bags']);
  assert.equal(text(called), '→ read_screen  84 ms');
  assert.deepEqual(kinds(called), ['k:→ read_screen', 't:84 ms']);
  assert.equal(
    text(read),
    '  @cart "Cart 0"  @guji "Ethiopia Guji"  @huila "Colombia Huila"  @kenya "Kenya Nyeri"  @place "Place order"',
  );
  assert.deepEqual(kinds(read), ['r:@cart', 'r:@guji', 'r:@huila', 'r:@kenya', 'r:@place']);
  assert.equal(
    text(lineOf({ call: 'tap_screen', args: '{"ref":"@guji"}', took: '190 ms' })),
    '→ tap_screen {"ref":"@guji"}  190 ms',
  );
});

test('no line carries markup, in either language', () => {
  for (const t of Object.values(words))
    for (const job of JOBS)
      for (const step of jobsOf(t)[job])
        for (const p of lineOf(step) ?? [])
          assert.doesNotMatch(typeof p === 'string' ? p : p.text, /<\w|<\//, job);
});
