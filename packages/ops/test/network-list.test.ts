import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { compactList, endpointKey } from '../src/network-list.js';

const get = (id: number, url: string, more: Partial<NetworkEntry> = {}): NetworkEntry => ({
  id,
  method: 'GET',
  url,
  status: 200,
  ms: 100 + id,
  bytes: 10,
  ...more,
});

describe('a list of requests as few lines as tell them apart', () => {
  it('has failures first and whole, each host once, repeats folded, a query by its names, pictures counted', () => {
    const entries = [
      get(0, 'https://api.test/v1/items?page=1&limit=20'),
      get(1, 'https://api.test/v1/items?page=2&limit=20'),
      get(2, 'https://cdn.test/a/1.png'),
      get(3, 'https://api.test/v1/items?page=3&limit=20', { status: 304, ms: 9 }),
      get(4, 'https://api.test/v1/cart', { method: 'POST', status: 422 }),
      get(5, 'https://img.test/b/2.JPG?w=200'),
      get(6, 'https://api.test/v1/me', { how: 'mocked' }),
      get(7, 'https://other.test/ping', { status: 0, error: 'timed out' }),
    ];
    const lines = compactList(
      entries,
      (e) => `${String(e.id)} ${String(e.url)}`,
      (e) => (e.how ? ` [${e.how}]` : ''),
    );
    expect(lines.map((l) => l.text)).toEqual([
      '! 4 https://api.test/v1/cart',
      '! 7 https://other.test/ping',
      'api.test:',
      '  GET /v1/items?page&limit ×3 200/304 median 100 ms (ids 0 to 3)',
      '  6 GET /v1/me 200 106 ms 10 B [mocked]',
      'images: 2 from cdn.test, img.test',
    ]);
    // every request is in one line, and no other
    expect(lines.reduce((n, l) => n + l.requests, 0)).toBe(entries.length);
  });

  it('gives each GraphQL operation at one address its own line, where the address alone would fold them', () => {
    const ops = ['GetCart', 'AddItem', 'GetCart', undefined];
    const entries = ops.map((_, id) => get(id, 'https://api.test/graphql', { method: 'POST' }));
    const lines = compactList(
      entries,
      (e) => String(e.id),
      undefined,
      (e) => ops[e.id ?? -1],
    );
    expect(lines.map((l) => l.text)).toEqual([
      'api.test:',
      '  POST /graphql · GetCart ×2 200 median 101 ms (ids 0 to 2)',
      '  1 POST /graphql · AddItem 200 101 ms 10 B',
      '  3 POST /graphql 200 103 ms 10 B',
    ]);
    expect(lines.reduce((n, l) => n + l.requests, 0)).toBe(entries.length);
    // with no name known they fold as they did
    expect(compactList(entries, (e) => String(e.id)).map((l) => l.text)).toEqual([
      'api.test:',
      '  POST /graphql ×4 200 median 102 ms (ids 0 to 3)',
    ]);
  });

  it('has the middle of the two in the middle where an even number is folded', () => {
    const times = (...ms: number[]) =>
      compactList(
        ms.map((t, id) => get(id, 'https://api.test/v1/pay', { ms: t })),
        () => '',
      )[1]?.text;
    expect(times(990, 10)).toBe('  GET /v1/pay ×2 200 median 500 ms (ids 0 to 1)');
    expect(times(30, 10, 990, 21)).toBe('  GET /v1/pay ×4 200 median 26 ms (ids 0 to 3)');
    expect(times(990, 10, 30)).toBe('  GET /v1/pay ×3 200 median 30 ms (ids 0 to 2)');
  });

  it('is as few lines of a long session, in the time it takes to go through it', () => {
    const many = Array.from({ length: 150_000 }, (_, id) =>
      get(id, `https://api.test/v1/items?page=${id}`, { ms: 40 }),
    );
    // a copy of the group for each request took minutes, and its ids are more than a call has room for
    const from = performance.now();
    expect(compactList(many, () => '').map((l) => l.text)).toEqual([
      'api.test:',
      '  GET /v1/items?page ×150000 200 median 40 ms (ids 0 to 149999)',
    ]);
    expect(performance.now() - from).toBeLessThan(5_000);
  });

  it('folds a failure that came again the same way into one line, as each attempt of a refused connection does', () => {
    const refused = (id: number) =>
      get(id, 'https://pinned.test:443', { method: 'CONNECT', status: 0, error: 'tls refused' });
    const entries = [refused(0), get(1, 'https://other.test/ping'), refused(2), refused(3)];
    const lines = compactList(entries, (e) => `${String(e.id)} ${String(e.url)} ${String(e.ms)}`);
    expect(lines.map((l) => l.text)).toEqual([
      '! CONNECT https://pinned.test:443 ×3 failed: tls refused (ids 0 to 3)',
      'other.test:',
      '  1 GET /ping 200 101 ms 10 B',
    ]);
    expect(lines.reduce((n, l) => n + l.requests, 0)).toBe(entries.length);
  });

  it('says one reason at several places once, with the places, and how many where one came again', () => {
    const refused = (id: number, host: string) =>
      get(id, `https://${host}`, { method: 'CONNECT', status: 0, error: 'no certificate taken' });
    const entries = [refused(0, 'a.test'), refused(1, 'b.test'), refused(2, 'c.test')];
    const lines = compactList(entries, (e) => String(e.id));
    expect(lines.map((l) => l.text)).toEqual([
      '! CONNECT https://a.test, https://b.test, https://c.test failed: no certificate taken (ids 0 to 2)',
    ]);
    const twice = compactList([...entries, refused(3, 'a.test')], (e) => String(e.id));
    expect(twice[0]?.text).toBe(
      '! CONNECT https://a.test, https://b.test, https://c.test ×4 failed: no certificate taken (ids 0 to 3)',
    );
    expect(twice[0]?.requests).toBe(4);
  });

  it('counts the failures past the most it lists, and takes an address that is none as it is', () => {
    const many = Array.from({ length: 23 }, (_, i) =>
      get(i, `https://a.test/${i}`, { status: 500 }),
    );
    const lines = compactList([...many, get(23, 'not a link')], (e) => String(e.id));
    expect(lines[0]).toEqual({
      text: '! 3 more before these: status problem, failed, 4xx or 5xx lists them',
      requests: 3,
    });
    expect(lines[1]?.text).toBe('! 3');
    expect(lines.slice(21).map((l) => l.text)).toEqual([
      ':',
      '  23 GET not a link 200 123 ms 10 B',
    ]);
  });
});

describe('the endpoint a person’s window groups requests by', () => {
  const key = (url: string, method?: string) => endpointKey({ url, ...(method && { method }) });

  it('is its method, its host and its path, each part that names one thing the same for all', () => {
    expect(key('https://a.test/v2/orders/81')).toBe('GET a.test/v2/orders/{id}');
    expect(key('https://a.test/v2/orders/82/items/7', 'DELETE')).toBe(
      'DELETE a.test/v2/orders/{id}/items/{id}',
    );
    expect(key('https://a.test/u/0b1f2c3d-1111-2222-3333-444455556666')).toBe('GET a.test/u/{id}');
    expect(key('https://a.test:8443/')).toBe('GET a.test:8443/');
  });

  it('has nothing of its query, whose names and values differ from call to call', () => {
    expect(key('https://a.test/feed?page=2&cursor=x')).toBe(key('https://a.test/feed'));
  });

  it('is one for each GraphQL operation at an address', () => {
    const e = { method: 'POST', url: 'https://a.test/graphql' };
    expect(endpointKey(e, 'GetCart')).toBe('POST a.test/graphql · GetCart');
    expect(endpointKey(e)).toBe('POST a.test/graphql');
  });

  it('is none of a request that went to no address', () => {
    expect(endpointKey({ host: 'a.test' })).toBeUndefined();
    expect(key('not an address')).toBeUndefined();
    expect(key('data:image/png;base64,AA==')).toBeUndefined();
  });
});
