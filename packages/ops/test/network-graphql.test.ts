import { must, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  bodyOperation,
  graphqlSaid,
  operations,
  queryOperation,
  unheardAnswers,
} from '../src/network-graphql.js';
import { compactList } from '../src/network-list.js';

const asking = (operationName: string) =>
  JSON.stringify({ operationName, query: `query ${operationName} { me { id } }`, variables: {} });

describe('the GraphQL operation a request names', () => {
  it('is read from its JSON body, and from its query as a persisted query sent by GET has it', () => {
    expect(bodyOperation(asking('GetCart'))).toBe('GetCart');
    expect(bodyOperation('{"query":"{ me { id } }"}')).toBeUndefined();
    expect(bodyOperation('{"operationName":null,"query":"{ me }"}')).toBeUndefined();
    // a name the language does not write is none: it goes into a line of the list, and into a rule
    expect(bodyOperation('{"operationName":"a b"}')).toBeUndefined();
    expect(bodyOperation('"operationName" in a text that is no JSON')).toBeUndefined();
    expect(bodyOperation(`[${asking('GetCart')}]`)).toBeUndefined();
    expect(bodyOperation(undefined)).toBeUndefined();
    expect(
      queryOperation(
        'https://api.test/graphql?operationName=GetCart&extensions=%7B%22persistedQuery%22%3A%7B%7D%7D',
      ),
    ).toBe('GetCart');
    expect(queryOperation('https://api.test/graphql?id=7')).toBeUndefined();
    expect(queryOperation('operationName=GetCart, and no address')).toBeUndefined();
    expect(queryOperation(undefined)).toBeUndefined();
  });
});

const post = (id: number, url: string, more: Partial<NetworkEntry> = {}): NetworkEntry => ({
  id,
  method: 'POST',
  url,
  status: 200,
  ms: 100,
  bytes: 10,
  ...more,
});
const sent = (requestBody: string): NetworkDetail => ({
  requestHeaders: {},
  responseHeaders: {},
  requestBody,
});

describe("a GraphQL answer's errors", () => {
  const url = 'https://api.test/graphql';
  const errors = '{"data":null,"errors":[{"message":"sold out"}]}';

  it('are said beside its operation, as its status does not say them', async () => {
    expect(graphqlSaid(url, asking('GetCart'), () => errors)).toBe('GetCart, GraphQL errors');
    expect(graphqlSaid(url, '{"query":"{ me }"}', () => errors)).toBe('GraphQL errors');
    expect(graphqlSaid(`${url}?operationName=Me`, undefined, () => errors)).toBe(
      'Me, GraphQL errors',
    );
    // a capture that keeps bodies says the same as a file
    const capture = { since: 1_000, bodies: true };
    const detail = () => Promise.resolve({ ...sent(asking('GetCart')), responseBody: errors });
    const one = post(0, url);
    expect((await operations('graphql-errors', capture, [one], detail))(one)).toBe(
      'GetCart, GraphQL errors',
    );
  });

  it('are found in the answer of a query sent by GET too, as one a CDN is to keep', async () => {
    const detail = () =>
      Promise.resolve({ requestHeaders: {}, responseHeaders: {}, responseBody: errors });
    const asked = (id: number, at: string, more = {}) => post(id, at, { method: 'GET', ...more });
    const entries = [
      asked(0, `${url}?operationName=Cart&query=%7Bcart%7D`),
      asked(1, `${url}?query=%7Bcart%7D`),
      // an address that names its operation is one of GraphQL whatever its path
      asked(2, 'https://api.test/q?operationName=Cart&extensions=x'),
      asked(3, 'https://api.test/v1/cart'),
      // a subscription's socket, which has no answer to look in
      asked(4, url, { status: 101, kind: 'ws' }),
    ];
    const capture = { since: 1_000, bodies: true };
    expect(unheardAnswers('graphql-get', 1_000, entries).map((e) => e.id)).toEqual([0, 1, 2]);
    const named = await operations('graphql-get', capture, entries, detail);
    expect(entries.map(named)).toEqual([
      'Cart, GraphQL errors',
      'GraphQL errors',
      'Cart, GraphQL errors',
      undefined,
      undefined,
    ]);
    expect(unheardAnswers('graphql-get', 1_000, entries)).toEqual([]);
  });

  it('are none of an answer with an empty list, of a text, or of an API that is no GraphQL', () => {
    for (const got of ['{"data":{},"errors":[]}', '{"errors":"none"}', 'its "errors" page', ''])
      expect(
        graphqlSaid(url, asking('GetCart'), () => got),
        got,
      ).toBe('GetCart');
    expect(graphqlSaid('https://api.test/v1/pay', '{"n":1}', () => errors)).toBeUndefined();
  });
});

describe('the operations of a capture', () => {
  const entries = [
    post(0, 'https://api.test/graphql'),
    post(1, 'https://api.test/graphql'),
    post(2, 'https://api.test/graphql'),
    post(3, 'https://api.test/v1/track'),
    post(4, 'https://api.test/v1/pay'),
    post(5, 'https://api.test/v1/track'),
    post(6, 'https://other.test/graphql', { inFlight: true }),
    { id: 7, method: 'GET', url: 'https://api.test/graphql?operationName=Me&extensions=x' },
    post(8, 'https://one.test/api/graphql'),
  ];
  const bodies: Record<number, string> = {
    0: asking('GetCart'),
    1: asking('AddItem'),
    2: asking('GetCart'),
    3: '{"event":"open"}',
    5: '{"event":"close"}',
    8: asking('Me'),
  };
  const reading = () => {
    const read: number[] = [];
    const detail = (id: number) => {
      read.push(id);
      const body = bodies[id];
      return Promise.resolve(body === undefined ? undefined : sent(body));
    };
    return { read, detail };
  };

  it('are read from the bodies of the POSTs a list would fold and of all that is GraphQL by its address, each once', async () => {
    const { read, detail } = reading();
    const capture = { since: 1_000, bodies: true };
    const named = await operations('graphql-a', capture, entries, detail);
    expect(read).toEqual([0, 1, 2, 3, 5, 7, 8]);
    expect(entries.map(named)).toEqual([
      'GetCart',
      'AddItem',
      'GetCart',
      undefined,
      undefined,
      undefined,
      undefined,
      'Me',
      'Me',
    ]);
    // asked for again, nothing is read again; one that has ended since is, and another capture's are its own
    const later = [
      ...entries.slice(0, 6),
      post(6, 'https://other.test/graphql'),
      ...entries.slice(7),
    ];
    await operations('graphql-a', capture, later, detail);
    expect(read).toEqual([0, 1, 2, 3, 5, 7, 8, 6]);
    await operations('graphql-a', { since: 2_000, bodies: true }, entries.slice(0, 2), detail);
    expect(read).toEqual([0, 1, 2, 3, 5, 7, 8, 6, 0, 1]);
  });

  it('are those of the queries alone where the capture keeps no bodies, with nothing read', async () => {
    const { read, detail } = reading();
    for (const capture of [undefined, { since: 1_000 }]) {
      const named = await operations('graphql-b', capture, entries, detail);
      expect(entries.flatMap((e) => named(e) ?? [])).toEqual(['Me']);
    }
    expect(read).toEqual([]);
  });

  it('are those of the queries where the bodies cannot be read, as a stop took them, and are read again at the next list', async () => {
    const gone = new Error("the capture's folder is gone");
    const unread = Object.assign(() => Promise.reject(gone), { many: () => Promise.reject(gone) });
    const capture = { since: 1_000, bodies: true };
    const named = await operations('graphql-e', capture, entries, unread);
    expect(entries.flatMap((e) => named(e) ?? [])).toEqual(['Me']);
    const { read, detail } = reading();
    await operations('graphql-e', capture, entries, detail);
    expect(read).toEqual([0, 1, 2, 3, 5, 7, 8]);
  });

  it('are read many at once where the way reads many so, the latest of more than it reads in one answer', async () => {
    const many = Array.from({ length: 130 }, (_, i) => post(i, 'https://api.test/graphql'));
    const asked: number[][] = [];
    const detail = Object.assign(() => Promise.reject(new Error('read one by one')), {
      many: (ids: number[]) => {
        asked.push(ids);
        return Promise.resolve(new Map(ids.map((id) => [id, sent(asking(`Op${id % 2}`))])));
      },
    });
    const capture = { since: 1_000, bodies: true };
    const first = await operations('graphql-c', capture, many, detail);
    expect(asked[0]).toHaveLength(100);
    expect(asked[0]?.[0]).toBe(30);
    expect(first(must(many[0], 'a request'))).toBeUndefined();
    expect(first(must(many[129], 'a request'))).toBe('Op1');
    // the rest at the next read
    const second = await operations('graphql-c', capture, many, detail);
    expect(asked[1]).toEqual(Array.from({ length: 30 }, (_, i) => i));
    expect(second(must(many[0], 'a request'))).toBe('Op0');
    await operations('graphql-c', capture, many, detail);
    expect(asked).toHaveLength(2);
  });

  it('give each operation at one address its own line in the list, folded with its repeats', async () => {
    const { detail } = reading();
    const ended = entries.filter((e) => !e.inFlight);
    const named = await operations('graphql-d', { since: 1_000, bodies: true }, ended, detail);
    const lines = compactList(ended, (e) => String(e.id), undefined, named);
    expect(lines.map((l) => l.text)).toEqual([
      'api.test:',
      '  POST /graphql · GetCart ×2 200 median 100 ms (ids 0 to 2)',
      '  1 POST /graphql · AddItem 200 100 ms 10 B',
      '  POST /v1/track ×2 200 median 100 ms (ids 3 to 5)',
      '  4 POST /v1/pay 200 100 ms 10 B',
      '  7 GET /graphql?operationName&extensions · Me',
      'one.test:',
      '  8 POST /api/graphql · Me 200 100 ms 10 B',
    ]);
    expect(lines.reduce((n, l) => n + l.requests, 0)).toBe(ended.length);
  });
});
