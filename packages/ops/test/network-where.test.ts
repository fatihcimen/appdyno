import type { NetworkCondition, NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';
import { cleanConditions, valuesAt, whereLook } from '../src/network-where.js';

const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);

const e: NetworkEntry = {
  id: 7,
  at: '2026-12-30T10:00:05.000Z',
  method: 'POST',
  url: 'https://api.shop.test:8443/v1/orders/41?page=2',
  status: 404,
  ms: 1500,
  bytes: 20_480,
};
const d: NetworkDetail = {
  requestHeaders: { Authorization: 'Bearer abcdef123456', 'X-Trace': 'trace-7' },
  responseHeaders: { 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': 'HIT' },
  requestBody: '{"cart":{"lines":[{"sku":"TEA","count":2},{"sku":"MUG","count":1}]}}',
  responseBody:
    '{"error":{"code":"OUT_OF_STOCK"},"total":12.5,"token":"s3cret-token-value","left":null}',
};
/** Whether the request fits one condition, its headers and bodies read. */
const one = (c: NetworkCondition, entry = e, detail: NetworkDetail | null = d) => {
  const look = whereLook({ of: [c] }, clean);
  look.take(entry, detail ?? undefined);
  return look.fits(entry);
};

describe('what a person narrows the requests by', () => {
  it.each<[NetworkCondition, boolean]>([
    [{ field: 'url', is: 'has', value: 'V1/Orders' }, true],
    [{ field: 'host', is: 'is', value: 'api.shop.test:8443' }, true],
    [{ field: 'host', is: 'is', value: 'api.shop.test' }, true],
    [{ field: 'host', is: 'ends', value: 'shop.test' }, true],
    [{ field: 'host', is: 'not', value: 'api.shop.test' }, false],
    [{ field: 'path', is: 'starts', value: '/v1/' }, true],
    [{ field: 'path', is: 'has', value: 'page=2' }, false],
    [{ field: 'method', is: 'is', value: 'post' }, true],
    [{ field: 'method', is: 'not', value: 'GET' }, true],
    [{ field: 'status', is: 'is', value: '4xx' }, true],
    [{ field: 'status', is: 'not', value: '4xx' }, false],
    [{ field: 'status', is: 'over', value: '399' }, true],
    [{ field: 'type', is: 'has', value: 'json' }, true],
    [{ field: 'ms', is: 'over', value: '1 s' }, true],
    [{ field: 'ms', is: 'over', value: '1,6 sn' }, false],
    [{ field: 'ms', is: 'under', value: '1500' }, false],
    [{ field: 'bytes', is: 'over', value: '20 KB' }, true],
    [{ field: 'bytes', is: 'over', value: '1 MB' }, false],
    [{ field: 'header', name: 'x-cache', is: 'is', value: 'hit' }, true],
    [{ field: 'header', name: 'X-Trace', is: 'there' }, true],
    [{ field: 'header', name: 'X-Nope', is: 'there' }, false],
    [{ field: 'header', name: 'X-Nope', is: 'gone' }, true],
    [{ field: 'sent', is: 'has', value: 'tea' }, true],
    [{ field: 'got', is: 'lacks', value: 'out_of_stock' }, false],
    [{ field: 'json', name: 'error.code', is: 'is', value: 'OUT_OF_STOCK' }, true],
    [{ field: 'json', name: '$.total', is: 'over', value: '12' }, true],
    [{ field: 'json', name: 'cart.lines[*].sku', is: 'is', value: 'MUG' }, true],
    [{ field: 'json', name: 'cart.lines[0].sku', is: 'is', value: 'MUG' }, false],
    [{ field: 'json', name: 'cart.lines[*].sku', is: 'not', value: 'MUG' }, false],
    [{ field: 'json', name: 'left', is: 'there' }, true],
    [{ field: 'json', name: 'nope', is: 'gone' }, true],
  ])('%j', (c, fits) => {
    expect(one(c)).toBe(fits);
  });

  it('is all of them, or any where that is asked', () => {
    const of: NetworkCondition[] = [
      { field: 'method', is: 'is', value: 'POST' },
      { field: 'status', is: 'is', value: '200' },
    ];
    expect(whereLook({ of }, clean).fits(e)).toBe(false);
    expect(whereLook({ of, any: true }, clean).fits(e)).toBe(true);
  });

  it('is within a time, whatever else is asked', () => {
    const at = Date.parse(e.at ?? '');
    const any: NetworkCondition[] = [{ field: 'method', is: 'is', value: 'POST' }];
    const within = (from: number, to: number, of = any) =>
      whereLook({ of, any: true, from, to }, clean).fits(e);
    expect(within(at - 1, at + 1)).toBe(true);
    expect(within(at - 1, at + 1, [])).toBe(true);
    expect(within(at + 1, at + 9)).toBe(false);
  });

  it('says nothing of what is not known yet: a request under way, and one whose body was not kept', () => {
    const flies: NetworkEntry = { ...e, inFlight: true };
    delete flies.status;
    expect(one({ field: 'status', is: 'not', value: '200' }, flies, null)).toBe(false);
    expect(one({ field: 'method', is: 'is', value: 'POST' }, flies, null)).toBe(true);
    expect(one({ field: 'got', is: 'lacks', value: 'x' }, e, null)).toBe(false);
    // a body kept in part may have it past what was kept
    const part: NetworkDetail = { ...d, responseBodySize: 9_000 };
    expect(one({ field: 'got', is: 'lacks', value: 'nowhere' }, e, part)).toBe(false);
    expect(one({ field: 'json', name: 'nope', is: 'gone' }, e, part)).toBe(false);
    expect(one({ field: 'got', is: 'has', value: 'out_of' }, e, part)).toBe(true);
    // one that failed has no status, and is none of 200
    const failed: NetworkEntry = { ...flies, inFlight: false, error: 'timed out' };
    expect(one({ field: 'status', is: 'not', value: '200' }, failed)).toBe(true);
  });

  it('reads headers and bodies only where a condition is of them', () => {
    expect(whereLook({ of: [{ field: 'url', is: 'has', value: 'a' }] }, clean).deep).toBe(false);
    expect(whereLook({ of: [{ field: 'got', is: 'has', value: 'a' }] }, clean).deep).toBe(true);
  });
});

describe('a hidden value', () => {
  it.each<NetworkCondition>([
    { field: 'header', name: 'Authorization', is: 'has', value: 'abcdef' },
    { field: 'header', name: 'Authorization', is: 'is', value: 'Bearer abcdef123456' },
    { field: 'got', is: 'has', value: 's3cret' },
    { field: 'json', name: 'token', is: 'is', value: 's3cret-token-value' },
    { field: 'json', name: 'token', is: 'starts', value: 's' },
    { field: 'json', name: 'token', is: 'over', value: '0' },
  ])('is found by no condition: %j', (c) => {
    expect(one(c)).toBe(false);
  });

  it.each<NetworkCondition>([
    { field: 'header', name: 'Authorization', is: 'not', value: 'Bearer abcdef123456' },
    { field: 'header', name: 'Authorization', is: 'lacks', value: 'abcdef' },
    { field: 'got', is: 'lacks', value: 's3cret' },
    { field: 'json', name: 'token', is: 'not', value: 's3cret-token-value' },
  ])('is told by none that is its contrary: %j', (c) => {
    // the same answer as for a value it has not
    expect(one(c)).toBe(true);
  });

  it('is there, as its name says', () => {
    expect(one({ field: 'header', name: 'Authorization', is: 'there' })).toBe(true);
    expect(one({ field: 'json', name: 'token', is: 'there' })).toBe(true);
  });

  it('goes from the conditions a window keeps', () => {
    const kept = cleanConditions(
      [
        { field: 'header', name: 'Authorization', is: 'is', value: 'Bearer abcdef123456' },
        { field: 'json', name: 'user.token', is: 'is', value: 's3cret-token-value' },
        { field: 'json', name: 'user.name', is: 'is', value: 'Ada' },
      ],
      clean,
    );
    expect(JSON.stringify(kept)).not.toMatch(/abcdef|s3cret/);
    expect(kept[2]).toEqual({ field: 'json', name: 'user.name', is: 'is', value: 'Ada' });
  });
});

describe('the values at a path', () => {
  const json = {
    a: { 'b c': [1, { d: 2 }, [3]] },
    list: [{ id: 1 }, { id: 2 }],
    'say "hi"': 'quoted',
    'back\\slash': 'slashed',
    şehir: 'İzmir',
    $ref: '#/a',
  };
  it.each([
    ['$', [json]],
    ['a["b c"][1].d', [2]],
    ["$.a['b c'][2][0]", [3]],
    ['list[*].id', [1, 2]],
    ['$["say \\"hi\\""]', ['quoted']],
    ['["back\\\\slash"]', ['slashed']],
    ['$["\\u015fehir"]', ['İzmir']],
    ['$.şehir', ['İzmir']],
    ['$ref', ['#/a']],
    ['$.$ref', ['#/a']],
    ['["no \\x escape"]', undefined],
    ['$..id', undefined],
    ['list[', undefined],
    ['', undefined],
  ])('%s', (path, values) => {
    expect(valuesAt(json, path)).toEqual(values);
  });
});
