import { BODY_CAP, type NetworkDetail } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { partLines } from '../src/network-body.js';
import { diffLines, whatDiffers } from '../src/network-diff.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const GET = { method: 'GET', url: 'https://a.test/x', status: 200 };
const got = (id: number, more: Partial<NetworkDetail>) => ({
  e: { ...GET, id },
  d: { requestHeaders: {}, responseHeaders: {}, ...more },
});
const lines = (was: Partial<NetworkDetail>, now: Partial<NetworkDetail>) =>
  diffLines(got(0, was), got(1, now), (text) => text);

describe('what differs between two requests whose bodies were not kept whole', () => {
  it('is their size, where what was kept of both is the same', () => {
    expect(
      lines(
        { responseBody: 'start', responseBodySize: 900 },
        { responseBody: 'start', responseBodySize: 950 },
      ),
    ).toEqual(['0 → 1: 1 differ', 'response body: differs, 900 B → 950 B, past what was kept']);
    // a picture, of which a capture keeps no text
    expect(lines({ responseBodySize: 67 }, { responseBodySize: 80 })).toEqual([
      '0 → 1: 1 differ',
      'response body: differs, 67 B → 80 B, past what was kept',
    ]);
  });

  it('is never said to be nothing', () => {
    expect(
      lines(
        { responseBody: 'start', responseBodySize: 900 },
        { responseBody: 'start', responseBodySize: 900 },
      ),
    ).toEqual([
      '0 → 1: no difference in what was kept',
      'response body: the first 5 of 900 B were kept, the rest is not compared',
    ]);
    // one that came compressed, cut where a capture stops keeping a body
    const cut = { responseBody: 'x'.repeat(64 * 1024), responseBodySize: 900 };
    expect(lines(cut, cut)).toEqual([
      '0 → 1: no difference in what was kept',
      'response body: the first 65536 B were kept of what 900 B compressed open to, the rest is not compared',
    ]);
    expect(lines({ responseBodySize: 67 }, { responseBodySize: 67 })).toEqual([
      '0 → 1: no difference in what was kept',
      'response body: no text of its 67 B was kept, so it is not compared',
    ]);
    const whole = { responseBody: '{"ok":true}', responseBodySize: 11 };
    expect(lines(whole, whole)).toEqual([
      '0 → 1: no difference in address, status, query, headers or bodies',
    ]);
  });
});

describe('what differs between two answers one of which came compressed', () => {
  const zip = { 'Content-Encoding': 'gzip' };
  const bodies = (more: Partial<NetworkDetail>, other: Partial<NetworkDetail>) =>
    lines(more, other).filter((l) => l.includes('body'));

  it('is not their size on the way, where both were kept whole and read the same', () => {
    const text = '<feed>'.padEnd(3239, 'a');
    expect(
      bodies(
        { responseBody: text, responseBodySize: 519, responseHeaders: zip },
        { responseBody: text, responseBodySize: 3239 },
      ),
    ).toEqual([]);
  });

  it('is not known where only the first of each was kept', () => {
    const text = 'a'.repeat(BODY_CAP);
    expect(
      bodies(
        { responseBody: text, responseBodySize: 9_000, responseHeaders: zip },
        { responseBody: text, responseBodySize: 90_000 },
      ),
    ).toEqual([
      `response body: the first ${BODY_CAP} B were kept of what 9000 B compressed open to, the rest is not compared`,
    ]);
    // both compressed alike, two sizes are two bodies
    expect(
      bodies(
        { responseBody: text, responseBodySize: 9_000, responseHeaders: zip },
        { responseBody: text, responseBodySize: 9_500, responseHeaders: zip },
      ),
    ).toEqual(['response body: differs, 9000 B → 9500 B, past what was kept']);
  });
});

describe('the headers of two requests', () => {
  it('are compared by their names in any case, and those alike are left out', () => {
    expect(
      lines(
        { requestHeaders: { 'X-Try': '1', Accept: 'a' }, responseHeaders: { etag: 'x' } },
        { requestHeaders: { 'x-try': '2', accept: 'a' }, responseHeaders: { Date: 'now' } },
      ),
    ).toEqual([
      '0 → 1: 3 differ',
      'request header X-Try: 1 → 2',
      'response header etag: x → none',
      'response header Date: none → now',
    ]);
  });

  it('that hide a value say that it differs, and not by what', () => {
    const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
    const of = (id: number, token: string) =>
      got(id, { requestHeaders: { Authorization: `Bearer ${token}` } });
    expect(diffLines(of(0, 'abc123xyz'), of(1, 'def456uvw'), clean).slice(1)).toEqual([
      'request header Authorization: ••• → •••',
    ]);
  });
});

describe('a body keyed by what a capture hides', () => {
  const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
  const kept = (n: number) => ({
    responseBody: JSON.stringify({ users: { 'alice@corp.com': { n, access_token: 'a' } } }),
  });

  it('gives its shape and a path it lacks with the key hidden, and every other key as it is', () => {
    const { d } = got(0, kept(1));
    expect(partLines(d, { shape: true, path: 'total' }, clean)).toEqual([
      'the response body has no total: its shape is {users: {•••: {n: number, access_token: string}}}',
      'response body shape: {users: {•••: {n: number, access_token: string}}}',
    ]);
  });

  it('is compared with the key hidden, in an answer and in the window', () => {
    const [was, now] = [got(0, kept(1)), got(1, kept(2))];
    expect(diffLines(was, now, clean)).toEqual(['0 → 1: 1 differ', 'response.users.•••.n: 1 → 2']);
    expect(whatDiffers(was, now, clean).differ).toEqual([
      { in: 'response', at: 'users.•••.n', was: '1', now: '2' },
    ]);
  });
});

describe('headers that differ from one answer to the next', () => {
  const id = (n: number) => ({
    requestHeaders: { traceparent: `00-${n}`, 'X-Try': '1' },
    responseHeaders: { Date: `at ${n}`, ETag: `W/"${n}"`, 'X-Request-Id': `r-${n}` },
  });

  it('are named in one line and are no difference, in an answer and in the window', () => {
    expect(lines(id(1), id(2))).toEqual([
      '0 → 1: no difference in address, status, query, headers or bodies',
      '4 headers that always differ: traceparent, Date, ETag, X-Request-Id',
    ]);
    const { headers } = whatDiffers(got(0, id(1)), got(1, id(2)), (text) => text);
    expect(headers).toContainEqual({
      in: 'response',
      at: 'Date',
      was: 'at 1',
      now: 'at 2',
      always: true,
    });
    expect(headers.every((h) => h.always)).toBe(true);
  });

  it('are counted apart from those that say something', () => {
    const now = { ...id(2), requestHeaders: { ...id(2).requestHeaders, 'X-Try': '2' } };
    expect(lines(id(1), now)).toEqual([
      '0 → 1: 1 differ',
      'request header X-Try: 1 → 2',
      '4 headers that always differ: traceparent, Date, ETag, X-Request-Id',
    ]);
  });

  it('say something where one of the two lacks them', () => {
    const { headers } = whatDiffers(
      got(0, { responseHeaders: { ETag: 'x' } }),
      got(1, {}),
      (text) => text,
    );
    expect(headers).toEqual([{ in: 'response', at: 'ETag', was: 'x' }]);
  });

  it('are none that only look like an id', () => {
    const of = (key: string) => ({ requestHeaders: { 'Idempotency-Key': key, 'X-User-Id': key } });
    expect(lines(of('a'), of('b'))[0]).toBe('0 → 1: 2 differ');
  });
});

describe('more places than are listed', () => {
  it('are left out of what was sent before what came back', () => {
    const many = (n: number) => JSON.stringify(Array.from({ length: 250 }, () => n));
    const of = (id: number) =>
      got(id, { requestBody: many(id), responseBody: `{"code":${id}}`, responseHeaders: {} });
    const { differ, more } = whatDiffers(of(0), of(1), (text) => text);
    expect(diffLines(of(0), of(1), (text) => text)[1]).toBe('response.code: 0 → 1');
    expect(differ[0]).toEqual({ in: 'response', at: 'code', was: '0', now: '1' });
    expect([differ.length, more]).toEqual([200, 51]);
  });
});

describe('two values that read alike and are not of one type', () => {
  const [was, now] = [
    got(0, { responseBody: '{"n":"2","gone":null,"on":"true","same":"a"}' }),
    got(1, { responseBody: '{"n":2,"gone":"null","on":true,"same":1}' }),
  ];

  it('say their types, in an answer and in the window', () => {
    expect(diffLines(was, now, (text) => text)).toEqual([
      '0 → 1: 4 differ',
      'response.n: "2" → 2 (string → number)',
      'response.gone: null → "null" (null → string)',
      'response.on: "true" → true (string → boolean)',
      'response.same: "a" → 1',
    ]);
    expect(whatDiffers(was, now, (text) => text).differ).toEqual([
      { in: 'response', at: 'n', was: '"2"', now: '2', types: ['string', 'number'] },
      { in: 'response', at: 'gone', was: 'null', now: '"null"', types: ['null', 'string'] },
      { in: 'response', at: 'on', was: '"true"', now: 'true', types: ['string', 'boolean'] },
      { in: 'response', at: 'same', was: '"a"', now: '1' },
    ]);
  });
});

describe('the addresses of two requests', () => {
  const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
  const at = (id: number, url: string) => ({
    e: { method: 'GET', url, status: 200, id },
    d: { requestHeaders: {}, responseHeaders: {} },
  });
  const both = (was: string, now: string) => ({
    said: diffLines(at(0, was), at(1, now), clean),
    told: whatDiffers(at(0, was), at(1, now), clean).differ,
  });

  it('are compared by each value of a name given more than once', () => {
    const { said, told } = both('https://a.test/x?id=1&id=2', 'https://a.test/x?id=3&id=2');
    expect(said).toEqual(['0 → 1: 1 differ', 'request.query.id[0]: "1" → "3"']);
    expect(told).toEqual([{ in: 'query', at: 'id[0]', was: '"1"', now: '"3"' }]);
    expect(both('https://a.test/x?id=1', 'https://a.test/x?id=1&id=2').said).toEqual([
      '0 → 1: 1 differ',
      'request.query.id[1]: none → "2"',
    ]);
  });

  it('say that a hidden value differs, and neither value', () => {
    const { said, told } = both(
      'https://a.test/me?token=aaa111&v=1',
      'https://a.test/me?token=bbb222&v=1',
    );
    expect(said).toEqual(['0 → 1: 1 differ', 'request.query.token: ••• → •••']);
    expect(told).toEqual([{ in: 'query', at: 'token', was: '•••', now: '•••' }]);
    expect(JSON.stringify([said, told])).not.toMatch(/aaa111|bbb222/);
  });
});

describe('two numbers too long for a double', () => {
  const both = (was: string, now: string) =>
    lines({ responseBody: `{"id":${was}}` }, { responseBody: `{"id":${now}}` });

  it('are compared and shown by their digits', () => {
    expect(both('9007199254740992', '9007199254740993')).toEqual([
      '0 → 1: 1 differ',
      'response.id: 9007199254740992 → 9007199254740993',
    ]);
  });

  it('are alike where they are written in two ways and worth the same', () => {
    expect(both('1.0', '1')).toEqual([
      '0 → 1: no difference in address, status, query, headers or bodies',
    ]);
  });
});

describe('what a comparison leaves out', () => {
  it('is said where the capture keeps no bodies, and of the messages of a socket', () => {
    const plain = (text: string) => text;
    expect(diffLines(got(0, {}), got(1, {}), plain, false)).toEqual([
      '0 → 1: no difference in address, status, query or headers',
      'the bodies are not compared, as this capture keeps none: appdyno capture-network start --bodies keeps them from then on',
    ]);
    // a size that came is known with no body kept
    expect(
      diffLines(got(0, { responseBodySize: 3 }), got(1, { responseBodySize: 4 }), plain, false)[1],
    ).toBe('response body: differs, 3 B → 4 B, past what was kept');
    const socket = (id: number) => ({ ...got(id, {}), e: { ...GET, id, kind: 'ws' as const } });
    expect(diffLines(socket(0), socket(1), plain)).toContain(
      "a socket's or a stream's messages are not compared",
    );
  });
});
