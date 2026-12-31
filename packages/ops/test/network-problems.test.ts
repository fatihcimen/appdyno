import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { wentWrong, windowCounts } from '../src/network-problems.js';

/** The cases the window's own test reads: a list, its counts and its marks go by one rule, in two languages of code. */
const CASES = readFileSync(
  join(import.meta.dirname, '../../../mac/Viewer/fixtures/problems.jsonl'),
  'utf8',
)
  .trim()
  .split('\n')
  .map(
    (line) =>
      JSON.parse(line) as {
        says: string;
        entry: Partial<NetworkEntry> & { graphqlErrors?: boolean };
        kind?: 'carried' | 'inside';
      },
  );

const entryOf = (entry: Partial<NetworkEntry>, id = 1): NetworkEntry => ({
  id,
  method: 'POST',
  url: 'https://a.test/graphql',
  ms: 5,
  ...entry,
});

describe('a request that is a problem', () => {
  it.each(CASES)('$says: $kind', ({ entry, kind }) => {
    const { graphqlErrors = false, ...own } = entry;
    const e = entryOf(own);
    expect(wentWrong(e, graphqlErrors)).toBe(kind !== undefined);
    // one with a GraphQL answer's errors alone is none where nothing is known of its body
    expect(wentWrong(e)).toBe(kind === 'carried');
  });

  it('is counted once, for its host and its endpoint, with those of GraphQL errors alone apart', () => {
    const all = CASES.filter((c) => !c.entry.inFlight).map(
      ({ entry: { graphqlErrors, ...own } }, i) => ({
        entry: entryOf(own, i),
        errors: graphqlErrors === true,
      }),
    );
    const { counts, failing } = windowCounts(
      all.map((a) => a.entry),
      (e) => ({ operation: undefined, errors: all[Number(e.id)]?.errors === true }),
    );
    const of = (kind: string) => CASES.filter((c) => c.kind === kind).length;
    const wrong = of('carried') + of('inside');
    expect(of('inside')).toBeGreaterThan(0);
    expect(counts).toMatchObject({
      total: all.length,
      failed: wrong,
      graphql: of('inside'),
      hosts: { 'a.test': [all.length, wrong] },
    });
    expect(failing).toHaveLength(wrong);
  });
});
