import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BODY_CAP, type NetworkDetail, type NetworkEntry } from '@appdyno/core';
import { namedHidden } from '../src/hidden-values.js';
import { openHar } from '../src/network-har-file.js';
import { harEntries, harOf } from '../src/network-har.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const file = (entries: object[]) => {
  const path = join(mkdtempSync(join(tmpdir(), 'appdyno-har-request-')), 'a.har');
  writeFileSync(path, JSON.stringify({ log: { entries } }));
  return path;
};

const harRequest = async (har: string, id: number) => (await openHar(har)).whole(id);

describe('one request of a HAR file', () => {
  it('has an answer that came compressed by the size of its text, beside what came', async () => {
    const text = '<feed>'.padEnd(3239, 'a');
    const entry = { id: 0, method: 'GET', url: 'https://a.test/feed', status: 200, bytes: 519 };
    const detail = (responseBody: string): NetworkDetail => ({
      requestHeaders: {},
      responseHeaders: { 'Content-Encoding': 'gzip' },
      responseBody,
      responseBodySize: 519,
    });
    const answerOf = async (body: string) =>
      (
        await harOf(
          [entry],
          () => Promise.resolve(detail(body)),
          (t) => t,
        )
      ).log.entries[0]?.response;
    expect(await answerOf(text)).toMatchObject({ content: { size: 3239 }, bodySize: 519 });
    // of one kept in part the size of its text is not known: a size unlike the text's says it was cut
    expect(await answerOf('a'.repeat(BODY_CAP))).toMatchObject({ content: { size: 519 } });
  });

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
    expect(await harEntries(har)).toMatchObject([
      { method: 'GET', url: 'https://a.test/down', status: 0, error: 'offline' },
      { method: 'POST', url: 'https://a.test/pay', status: 503, how: 'mocked' },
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

  it('keeps of a body what a capture keeps: text to 4 MB, a picture whole within it, other bytes by their size', async () => {
    const long = 'x'.repeat(4 * 1024 * 1024 + 9);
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
            size: 5 * 1024 * 1024,
            mimeType: 'image/png',
            text: Buffer.alloc(5 * 1024 * 1024).toString('base64'),
            encoding: 'base64',
          },
        },
      },
    ]);
    const [text, zip, big] = await Promise.all([0, 1, 2].map((id) => harRequest(har, id)));
    expect(text?.detail.responseBody?.length).toBe(4 * 1024 * 1024);
    expect(zip?.detail).toEqual({
      requestHeaders: {},
      responseHeaders: {},
      responseBodySize: 3,
      unsaid: ['headers'],
    });
    expect(big?.detail).not.toHaveProperty('responseImage');
    expect(text?.timings).toBeUndefined();
  });
});

describe('a capture saved as a HAR', () => {
  const entries: NetworkEntry[] = [
    {
      id: 0,
      method: 'POST',
      url: 'https://a.test/orders/5500000000000004/pay?email=qa%40example.com&at=1765000000000',
      status: 200,
      ms: 40,
    },
  ];
  const detail: NetworkDetail = {
    requestHeaders: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer abcdefgh12345678',
      'X-User': 'Jane Doe',
      From: 'Jane <jane@example.com>',
    },
    requestBody: '{"card":"4111 1111 1111 1111","at":1765000000000,"mail":"ayse@example.com"}',
    requestBodySize: 75,
    responseHeaders: { 'Content-Type': 'application/json', 'X-Request-Id': '4111111111111112' },
    responseBody:
      '{"receipt":"sent to ayse@example.com","last":"5500000000000004","icon":"logo@2x.png","ref":"ORD5500000000000004"}',
    responseBodySize: 113,
  };
  const saved = (clean: (text: string) => string) =>
    harOf(entries, () => Promise.resolve(detail), clean);

  it("hides a card's number and an address in its link, headers and bodies, and a listed header's value", async () => {
    const policy = { ...DEFAULT_POLICY, named: namedHidden(['x-user']) };
    const har = await saved((t) => redactNetwork(policy, t));
    expect(har.log.entries).toMatchObject([
      {
        request: {
          url: 'https://a.test/orders/5500000000000004/pay?email=•••&at=1765000000000',
          queryString: [
            { name: 'email', value: '•••' },
            { name: 'at', value: '1765000000000' },
          ],
          headers: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Authorization', value: '•••' },
            { name: 'X-User', value: '•••' },
            { name: 'From', value: 'Jane <•••>' },
          ],
          postData: { text: '{"card":"•••","at":1765000000000,"mail":"•••"}' },
        },
        response: {
          headers: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'X-Request-Id', value: '4111111111111112' },
          ],
          content: {
            text: '{"receipt":"sent to •••","last":"•••","icon":"logo@2x.png","ref":"ORD5500000000000004"}',
          },
        },
      },
    ]);
    const text = JSON.stringify(har);
    for (const secret of ['4111 1111', 'ayse@', 'jane@', 'qa%40', 'Jane Doe', 'abcdefgh'])
      expect(text, secret).not.toContain(secret);
  });

  it('holds what was sent where nothing cleans it, as a person who asks for real values is shown', async () => {
    const har = await saved((t) => t);
    expect(har.log.entries).toMatchObject([
      {
        request: {
          url: entries[0]?.url,
          headers: Object.entries(detail.requestHeaders).map(([name, value]) => ({ name, value })),
          postData: { text: detail.requestBody },
        },
        response: { content: { text: detail.responseBody } },
      },
    ]);
  });
});
