import type { NetworkDetail } from '@appdyno/core';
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
