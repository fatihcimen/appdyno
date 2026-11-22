import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { harEntries, harOf, harRequest } from '../src/network-har.js';

const file = (entries: object[]) => {
  const path = join(mkdtempSync(join(tmpdir(), 'appdyno-har-request-')), 'a.har');
  writeFileSync(path, JSON.stringify({ log: { entries } }));
  return path;
};

describe('one request of a HAR file', () => {
  it("reads appdyno's own save back as it was written: a failed request, a mocked one, a time with no phases", async () => {
    const entries: NetworkEntry[] = [
      { id: 0, method: 'GET', url: 'https://a.test/down', status: 0, ms: 30, error: 'offline' },
      { id: 1, method: 'POST', url: 'https://a.test/pay', status: 503, ms: 12, how: 'mocked' },
    ];
    const details: Record<number, NetworkDetail> = {
      1: {
        requestHeaders: { 'Content-Type': 'application/json' },
        requestBody: '{"n":1}',
        requestBodySize: 7,
        responseHeaders: { 'Content-Type': 'application/json' },
        responseBody: '{"error":"down"}',
        responseBodySize: 16,
      },
    };
    const saved = await harOf(
      entries,
      (id) => Promise.resolve(details[id]),
      (t) => t,
    );
    const har = file(saved.log.entries);
    expect((await harEntries(har)).map((e) => [e.method, e.url, e.status])).toEqual([
      ['GET', 'https://a.test/down', 0],
      ['POST', 'https://a.test/pay', 503],
    ]);
    const pay = await harRequest(har, 1);
    expect(pay?.detail).toEqual({ ...details[1], requestBodySize: 7 });
    // the whole time stands as the wait, as a HAR must have one, and no protocol where none was measured
    expect(pay?.timings).toEqual({
      dns: -1,
      connect: -1,
      tls: -1,
      wait: 12,
      receive: 0,
      cache: false,
      har: true,
    });
  });

  it('is the one at its place as the list numbers them, a request listed twice counted once', async () => {
    const har = file([
      { _id: 1, request: { method: 'GET', url: 'https://a.test/1' }, response: { status: 200 } },
      { _id: 1, request: { method: 'GET', url: 'https://a.test/1' }, response: { status: 200 } },
      {
        _id: 2,
        request: { method: 'GET', url: 'https://a.test/2' },
        response: {
          status: 200,
          headers: [
            { name: 'Set-Cookie', value: 'a=1' },
            { name: 'Set-Cookie', value: 'b=2' },
          ],
          content: {
            size: 2,
            mimeType: 'application/json',
            text: Buffer.from('{}').toString('base64'),
            encoding: 'base64',
          },
        },
      },
    ]);
    expect((await harEntries(har)).map((e) => e.url)).toEqual([
      'https://a.test/1',
      'https://a.test/2',
    ]);
    expect(await harRequest(har, 1)).toMatchObject({
      entry: { id: 1, url: 'https://a.test/2', status: 200 },
      detail: { responseHeaders: { 'Set-Cookie': 'a=1, b=2' }, responseBody: '{}' },
    });
    expect(await harRequest(har, 2)).toBeUndefined();
  });

  it('keeps of a body what a capture keeps: text to 64 kB, a picture whole within it, other bytes by their size', async () => {
    const long = 'x'.repeat(70 * 1024);
    const har = file([
      {
        request: { url: 'https://a.test/text' },
        response: { content: { size: long.length, mimeType: 'text/plain', text: long } },
      },
      {
        request: { url: 'https://a.test/zip' },
        response: {
          content: { size: 3, mimeType: 'application/zip', text: 'AAAA', encoding: 'base64' },
        },
      },
      {
        request: { url: 'https://a.test/big.png' },
        response: {
          content: {
            size: 70 * 1024,
            mimeType: 'image/png',
            text: Buffer.alloc(70 * 1024).toString('base64'),
            encoding: 'base64',
          },
        },
      },
    ]);
    const [text, zip, big] = await Promise.all([0, 1, 2].map((id) => harRequest(har, id)));
    expect(text?.detail.responseBody?.length).toBe(64 * 1024);
    expect(zip?.detail).toEqual({ requestHeaders: {}, responseHeaders: {}, responseBodySize: 3 });
    expect(big?.detail).not.toHaveProperty('responseImage');
    expect(text?.timings).toBeUndefined();
  });
});
