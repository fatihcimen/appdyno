import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { leadOn, movedBy } from '../src/docs/moved.ts';
import { repoFile } from '../src/repo.ts';

const moved = {
  'guides/flows.md#retries': 'reference/flow-runs.md#retries',
  'guides/flows.md#on-ci': 'guides/ci.md',
  'guides/flows.tr.md#yeniden-denemeler': 'reference/flow-runs.tr.md#yeniden-denemeler',
};

test('a section that moved is known by the page it was on, in the language it was in', () => {
  const by = movedBy(moved);
  assert.deepEqual(by.get('/docs/guides/flows/'), {
    retries: '/docs/reference/flow-runs/#retries',
    'on-ci': '/docs/guides/ci/',
  });
  assert.deepEqual(by.get('/tr/docs/guides/flows/'), {
    'yeniden-denemeler': '/tr/docs/reference/flow-runs/#yeniden-denemeler',
  });
  assert.equal(by.get('/docs/guides/ci/'), undefined);
});

/** Runs the page's script at an address, with the sections the page has now, and says where it led on to. */
const wentTo = (hash: string, ids: string[]) => {
  let to: string | undefined;
  const on: Record<string, () => void> = {};
  const listen = (name: string, then: () => void) => (on[name] = then);
  runInNewContext(leadOn(movedBy(moved).get('/tr/docs/guides/flows/') ?? {}), {
    location: { hash, replace: (address: string) => (to = address) },
    document: {
      getElementById: (id: string) => ids.includes(id) || null,
      addEventListener: listen,
    },
    addEventListener: listen,
    decodeURIComponent,
  });
  on['DOMContentLoaded']?.();
  return to;
};

test('an old address leads on to where its section stands now', () => {
  assert.equal(wentTo('#yeniden-denemeler', []), '/tr/docs/reference/flow-runs/#yeniden-denemeler');
});

test('one that is still on the page, never was, or cannot be read stays where it is', () => {
  assert.equal(wentTo('#yeniden-denemeler', ['yeniden-denemeler']), undefined);
  assert.equal(wentTo('#baska', []), undefined);
  assert.equal(wentTo('#toString', []), undefined);
  assert.equal(wentTo('#%E0%A4%A', []), undefined);
  assert.equal(wentTo('', []), undefined);
});

test('every moved section of the docs has a page to lead on from', () => {
  const by = movedBy(JSON.parse(repoFile('docs/moved.json')) as Record<string, string>);
  assert.ok(by.size > 10);
  for (const page of by.keys()) assert.match(page, /^(\/tr)?\/docs\/(.+\/)?$/);
});
