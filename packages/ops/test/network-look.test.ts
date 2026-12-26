import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { hiddenRules, takenBy } from '../src/network-look.js';
import { ruleId } from '../src/network-rules.js';
import { NOT_TRUSTED } from '../src/proxy/tunnel.js';

const entry = (id: number, method: string, url: string, more: Partial<NetworkEntry> = {}) => ({
  id,
  method,
  url,
  ...more,
});
const ENTRIES: NetworkEntry[] = [
  entry(1, 'GET', 'https://api.test/v2/orders/7?page=2&page=3', { status: 200 }),
  entry(2, 'POST', 'https://API.test/v2/orders', { status: 201, rule: 'abcdef' }),
  entry(3, 'POST', 'https://api.test/graphql', { status: 200 }),
  entry(4, 'POST', 'https://api.test/graphql', { status: 200 }),
  entry(5, 'GET', 'http://cdn.test:8080/a.png', { inFlight: true }),
  entry(6, 'CONNECT', 'https://bank.test', { how: 'passed' }),
  entry(7, 'CONNECT', 'https://pinned.test', { error: NOT_TRUSTED }),
  { id: 8, host: 'no.address' },
  // sent again from this Mac, past the rules
  entry(9, 'GET', 'https://api.test/v2/orders/7?page=3', { status: 200, how: 'resent' }),
];
const details = new Map<number, NetworkDetail>([
  [1, { requestHeaders: { Accept: 'application/json' }, responseHeaders: {} }],
  [
    3,
    {
      requestHeaders: { 'Content-Type': 'application/json' },
      responseHeaders: {},
      requestBody: '{"operationName":"GetCart","n":{"id":7}}',
    },
  ],
]);

/** What is asked of a capture for a rule, and what it says. */
async function look(line: string) {
  const asked: number[] = [];
  const said = await takenBy(line, ENTRIES, (id) => {
    asked.push(id);
    return Promise.resolve(details.get(id));
  });
  return { ...said, asked };
}

describe('the requests a rule would take', () => {
  it('are found by the code that takes them, with nothing read where the address says it all', async () => {
    const all = { unsure: 0, asked: [] };
    expect(await look('api.test/v2/orders* status=500')).toEqual({ ...all, ids: [1, 2] });
    expect(await look('api.test/v2/orders* method=post status=500')).toEqual({ ...all, ids: [2] });
    expect(await look('*.test query="page=3" fail=dns')).toEqual({ ...all, ids: [1] });
    expect(await look('cdn.test:8080 delayMs=100')).toEqual({ ...all, ids: [5] });
    expect(await look('* regex="/v2/orders/\\\\d+" hold')).toEqual({ ...all, ids: [1] });
    expect(await look('api.test/none status=500')).toEqual({ ...all, ids: [] });
  });

  it('are those it would take on, and each of them, whatever it is set to take', async () => {
    expect((await look('api.test times=1 status=500 off')).ids).toEqual([1, 2, 3, 4]);
  });

  it('are asked for their headers and bodies only where their address fits, and one with none is not judged', async () => {
    expect(await look('api.test/graphql op=GetCart status=500')).toEqual({
      ids: [3],
      unsure: 1,
      asked: [3, 4],
    });
    expect(await look('api.test/graphql has=n.id=8 status=500')).toEqual({
      ids: [],
      unsure: 1,
      asked: [3, 4],
    });
    expect(await look('* when="accept: *json" fail=dns')).toMatchObject({ ids: [1], unsure: 3 });
  });

  it('are read many at once where the capture reads them so, and a body kept in part is not judged by it', async () => {
    const read: number[][] = [];
    const kept: NetworkDetail = {
      requestHeaders: {},
      responseHeaders: {},
      requestBody: '{"n":',
      requestBodySize: 90_000,
    };
    const detail = Object.assign(() => Promise.reject(new Error('one by one')), {
      many: (ids: number[]) => {
        read.push(ids);
        return Promise.resolve(new Map(ids.map((id) => [id, kept])));
      },
    });
    const all = [entry(1, 'GET', 'https://a.test/x'), entry(2, 'GET', 'https://b.test/x')];
    expect(await takenBy('a.test has=n fail=dns', all, detail)).toEqual({ ids: [1], unsure: 0 });
    expect(await takenBy('a.test has=m fail=dns', all, detail)).toEqual({ ids: [], unsure: 1 });
    // what it asks of its headers alone is known whole
    expect(await takenBy('* when="X-A: 1" fail=dns', all, detail)).toEqual({ ids: [], unsure: 0 });
    expect(read).toEqual([[1], [1], [1, 2]]);
    expect(await takenBy('* has=n fail=dns', all, detail, () => false)).toBeUndefined();
  });

  it('of a connection that passed unread are judged by its host alone, as the proxy judges it', async () => {
    expect((await look('bank.test fail=dns')).ids).toEqual([6]);
    expect((await look('pinned.test/login fail=dns')).ids).toEqual([]);
    expect((await look('* fail=dns')).ids).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('a rule another above it hides', () => {
  const hidden = (...lines: string[]) =>
    [...hiddenRules(lines)].map(([id, by]) => [
      lines.findIndex((l) => ruleId(l) === id),
      lines.findIndex((l) => ruleId(l) === by),
    ]);

  it('takes nothing the first does not take', () => {
    expect(hidden('api.test/a status=500', 'api.test/a fail=dns')).toEqual([[1, 0]]);
    expect(hidden('*.test delayMs=10', 'api.test/a method=GET status=500')).toEqual([[1, 0]]);
    expect(hidden('* fail=dns', 'a.test regex="/x+" status=500')).toEqual([[1, 0]]);
    expect(hidden('a.test/v1/* fail=dns', 'A.test:8080/v1/*/items* status=500')).toEqual([[1, 0]]);
    expect(
      hidden(
        'a.test/x method=post query="a=1" when="X-A: 1*" has=n=1 status=500',
        'a.test/x method=POST query="b=2&a=1" when="x-a:1*" has=n=1 has=more fail=dns',
      ),
    ).toEqual([[1, 0]]);
    expect(hidden('a.test regex="/x+" fail=dns', 'a.test regex="/x+" status=500')).toEqual([
      [1, 0],
    ]);
    expect(hidden('a.test regex="/x+" fail=dns', 'a.test/xx status=500')).toEqual([[1, 0]]);
  });

  it('is none where the first may leave it a request', () => {
    expect(hidden('api.test/a status=500', 'api.test/b status=500')).toEqual([]);
    // off, or done after so many
    expect(hidden('* fail=dns off', 'a.test status=500')).toEqual([]);
    expect(hidden('* fail=dns times=2', 'a.test status=500')).toEqual([]);
    // each asks what the second does not
    expect(hidden('a.test method=GET fail=dns', 'a.test status=500')).toEqual([]);
    expect(hidden('a.test query="a=1" fail=dns', 'a.test query="a=2" status=500')).toEqual([]);
    expect(hidden('a.test when="X-A: 1" fail=dns', 'a.test when="X-A: 1*" status=500')).toEqual([]);
    expect(hidden('a.test has=x fail=dns', 'a.test status=500')).toEqual([]);
    expect(hidden('a.test/v1/* fail=dns', 'a.test status=500')).toEqual([]);
    expect(hidden('a.test:8080 fail=dns', 'a.test status=500')).toEqual([]);
    // what a pattern takes is not looked into: it says nothing it does not know
    expect(hidden('a.test regex="/x+" fail=dns', 'a.test/x* status=500')).toEqual([]);
    expect(hidden('a.test/x* fail=dns', 'a.test regex="/xx" status=500')).toEqual([]);
    // the later never hides the first, and one that is off hides nothing and is not said to be hidden
    expect(hidden('a.test/x fail=dns', '* status=500')).toEqual([]);
    expect(hidden('* fail=dns', 'a.test status=500 off')).toEqual([]);
  });
});
