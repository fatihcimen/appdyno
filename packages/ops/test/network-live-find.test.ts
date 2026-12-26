import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureFind } from '../src/network-live-find.js';

afterEach(() => vi.restoreAllMocks());

const entry = (id: number): NetworkEntry => ({ id, url: `https://a.test/${id}`, status: 200 });
const detail = (id: number): NetworkDetail => ({
  requestHeaders: {},
  responseHeaders: {},
  responseBody: `code-${id}`,
});

describe('a search in the bodies of a capture that runs', () => {
  it('goes on at the next look where one took its time, the latest first, and reads none twice', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const read: number[] = [];
    // each request takes its app 600 ms to give
    const many = (ids: number[]) => {
      now += 600 * ids.length;
      read.push(...ids);
      return Promise.resolve(new Map(ids.map((id) => [id, detail(id)])));
    };
    const one = Object.assign((id: number) => Promise.resolve(detail(id)), { many });
    const look = captureFind(['code-0'], (text) => text);
    const entries = [0, 1, 2, 3].map(entry);
    expect(await look(entries, one, { atOnce: 1 })).toMatchObject({
      inside: [{}],
      more: true,
    });
    expect(read).toEqual([3, 2]);
    expect(await look(entries, one, { atOnce: 1 })).toMatchObject({
      inside: [{ 0: 'got' }],
      more: false,
    });
    expect(read).toEqual([3, 2, 1, 0]);
  });

  it('stops where no one waits for it any more', async () => {
    const read: number[] = [];
    const one = (id: number) => {
      read.push(id);
      return Promise.resolve(detail(id));
    };
    await captureFind(['code'], (text) => text)([0, 1, 2].map(entry), one, {
      atOnce: 1,
      going: () => read.length < 1,
    });
    expect(read).toEqual([2]);
  });
});
