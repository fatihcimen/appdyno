import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mockRule } from '@appdyno/flows';
import { describe, expect, it } from 'vitest';
import { rulesFromHar } from '../src/network-from.js';
import { ruleStep } from '../src/network-rules.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { RuleBook } from '../src/proxy/rules.js';

const asking = (operationName: string) =>
  JSON.stringify({ operationName, query: `query ${operationName} { me { id } }`, variables: {} });

describe('rules from a HAR with GraphQL in it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-graphql-'));
  const entry = (method: string, url: string, status: number, text?: string) => ({
    request: { method, url, ...(text !== undefined && { postData: { text } }) },
    response: { status, content: { size: 0 } },
  });
  const file = join(dir, 'shop.har');
  writeFileSync(
    file,
    JSON.stringify({
      log: {
        entries: [
          entry('POST', 'https://api.test/graphql', 500, asking('GetCart')),
          entry('POST', 'https://api.test/graphql', 200, '{"query":"{ me { id } }"}'),
          entry('POST', 'https://api.test/graphql', 200, asking('GetCart')),
          entry('POST', 'https://api.test/graphql', 201, asking('AddItem')),
          entry('GET', 'https://api.test/graphql?operationName=GetCart&extensions=x', 200),
          entry('GET', 'https://api.test/graphql?operationName=Me&extensions=x', 203),
        ],
      },
    }),
  );
  const made = rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, file, {}, (t) => t);

  it('have a rule for each operation at one address, as it was last answered, the named ones first', () => {
    expect(made.lines.map((l) => ruleStep(l).args)).toEqual([
      { request: 'api.test/graphql', method: 'POST', op: 'GetCart', status: 200 },
      { request: 'api.test/graphql', method: 'POST', op: 'AddItem', status: 201 },
      { request: 'api.test/graphql', query: 'operationName=GetCart&extensions=x', status: 200 },
      { request: 'api.test/graphql', query: 'operationName=Me&extensions=x', status: 203 },
      { request: 'api.test/graphql', method: 'POST', status: 200 },
    ]);
    expect(made.notes[0]).toMatch(/^5 rules from /);
  });

  it('replay two operations sent to one address apart', () => {
    const book = new RuleBook(
      made.lines.map((l) => mockRule(ruleStep(l))),
      new Map(),
    );
    const url = new URL('https://api.test/graphql');
    const taken = (body: string) =>
      book.take({ method: 'POST', url, header: () => undefined, body })?.status;
    expect(taken(asking('AddItem'))).toBe(201);
    expect(taken(asking('GetCart'))).toBe(200);
    // one that names no operation is answered as the one that named none was
    expect(taken('{"query":"{ me { id } }"}')).toBe(200);
    expect(
      book.take({
        method: 'GET',
        url: new URL('https://api.test/graphql?extensions=x&operationName=Me'),
        header: () => undefined,
      })?.status,
    ).toBe(203);
  });
});
