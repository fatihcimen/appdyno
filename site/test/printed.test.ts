import assert from 'node:assert/strict';
import { test } from 'node:test';
import { printed } from '../src/components/home/printed.ts';

test('the receipt prints from the top, each line after the one before it, papers in their order', () => {
  const { at, end } = printed([
    [0, 1026, 26],
    [0, 26],
  ]);
  const all = at.flat();
  assert.deepEqual(
    all,
    all.toSorted((a, b) => a - b),
  );
  assert.equal(new Set(all).size, all.length);
  assert.ok(end > (all.at(-1) ?? 0));
});

test('a call that took long prints for longer, and none so long that a reader waits for it', () => {
  const took = (ms: number) => {
    const { at } = printed([[0, ms]]);
    return (at[0]?.[1] ?? 0) - (at[0]?.[0] ?? 0);
  };
  assert.ok(took(1600) > took(800));
  assert.equal(took(26), took(0));
  assert.equal(took(30_000), took(10_000));
  assert.ok(took(30_000) < 1000);
});

test('no line has printed before the page has come to the receipt', () => {
  assert.ok((printed([[0]]).at[0]?.[0] ?? 0) >= 500);
});
