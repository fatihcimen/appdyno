import type { NetworkDetail } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { diffLines } from '../src/network-diff.js';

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
      '0 → 1: no difference in address, status, query or bodies',
    ]);
  });
});
