import { LONG_CAP, type NetworkDetail } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { harAgain } from '../src/network-har-again.js';
import { harOf } from '../src/network-har.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';
import { shop } from './shop-har.js';

const JSON_TYPE = 'application/json';
const named = (headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => ({ name, value }));

/** One request as a program may write it, with what `request` and `response` say of theirs. */
const har = (request: object, response: object) =>
  JSON.stringify({
    log: {
      version: '1.2',
      creator: { name: 'another', version: '1' },
      entries: [
        {
          startedDateTime: '2026-12-01T12:00:00.000Z',
          time: 10,
          request: {
            method: 'POST',
            url: 'https://api.test/pay',
            headers: named({ 'Content-Type': JSON_TYPE }),
            ...request,
          },
          response: { status: 200, headers: named({ 'Content-Type': JSON_TYPE }), ...response },
        },
      ],
    },
  });
const text = '{"ok":true}';
const WHOLE = { content: { size: text.length, mimeType: JSON_TYPE, text } };

const absent = async (file: string, has: string) =>
  (await shop(file).network({ action: 'check', has, absent: true })).text;

/** A file that does not say what a request held is no proof that it held nothing. */
describe('a check of absent in a HAR file with fields missing', () => {
  it.each([
    ['no size and no body', {}],
    ['a size not known', { bodySize: -1 }],
  ])('cannot tell of what was sent, with %s', async (_, request) => {
    const file = har(request, WHOLE);
    expect(await absent(file, 'request: token=x')).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*its request body was not kept/,
    );
    expect(await absent(file, 'response: token=x')).toMatch(/^none: /);
  });

  it.each([
    ['no content', {}],
    ['a content of no size', { content: { mimeType: JSON_TYPE } }],
    ['a size not known', { content: { size: -1, mimeType: JSON_TYPE } }],
  ])('cannot tell of the answer, with %s', async (_, response) => {
    const file = har({ bodySize: 0 }, response);
    expect(await absent(file, 'response: error=x')).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*its response body was not kept/,
    );
    expect(await absent(file, 'request: token=x')).toMatch(/^none: /);
  });

  it('takes a GET for one that sent nothing, and an answer that may hold none for none', async () => {
    const get = { method: 'GET', bodySize: -1 };
    expect(await absent(har(get, { status: 304 }), 'request: token=x')).toMatch(/^none: /);
    for (const status of [204, 304])
      expect(await absent(har(get, { status }), 'response: error=x')).toMatch(/^none: /);
    const head = { ...get, method: 'HEAD' };
    expect(await absent(har(head, {}), 'response: error=x')).toMatch(/^none: /);
  });

  it.each([
    ['none on either side', []],
    ['no list of them', undefined],
  ])('cannot tell of a header, with %s', async (_, headers) => {
    expect(await absent(har({ headers }, { ...WHOLE, headers }), 'header: X-Debug=1')).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*its headers were not kept/,
    );
  });

  it('nor in one saved of a capture that kept no bodies', async () => {
    const e = { id: 0, method: 'POST', url: 'https://api.test/pay', status: 200, ms: 10 };
    const file = JSON.stringify(
      await harOf([{ ...e, bytes: 11 }], () => Promise.resolve(undefined), String),
    );
    for (const has of ['request: token=x', 'response: error=x', 'header: X-Debug=1'])
      expect(await absent(file, has), has).toMatch(/^CHECK_FAILED: 1 request could not be looked/);
  });
});

/** An address whose value was hidden as the file was saved is no proof that it held another. */
describe('a check of absent by an address with a value hidden in it', () => {
  const json = '%7B%22token%22%3A%22•••%22%7D';
  const url = `https://api.test/pay?token=•••&to=•••&page=2&v=${json}`;
  const file = har({ method: 'GET', url }, WHOLE);
  const by = async (asked: object) =>
    (await shop(file).network({ action: 'check', absent: true, ...asked })).text;

  it.each([
    'token=abc123secret',
    'to=ada@site.test',
    '4111111111111111',
    '%22token%22%3A%22abc%22',
  ])('cannot tell of %s', async (contains) => {
    expect(await by({ contains })).toMatch(
      /^CHECK_FAILED: 1 request has a value of its address hidden, and may have /,
    );
    expect(await by({ contains, method: 'POST' })).toMatch(/^none: /);
  });

  it('tells of what is never hidden, and of a name that is not there', async () => {
    for (const contains of ['/refund', 'page=3', 'password=x'])
      expect(await by({ contains })).toMatch(/^none: /);
  });
});

/** What a capture knows it did not read, it says in the file it saves too. */
describe('an answer that was not read, saved to a HAR file', () => {
  const e = { id: 0, method: 'POST', url: 'https://api.test/pay', status: 200, ms: 10 };
  const headers = { 'Content-Type': JSON_TYPE };
  const d = { requestHeaders: headers, responseHeaders: headers, requestBodySize: 0 };
  const saved = async (detail: NetworkDetail | undefined) =>
    JSON.stringify(await harOf([e], () => Promise.resolve(detail), String));

  it.each<[string, NetworkDetail | undefined]>([
    ['said not to be known', { ...d, unsaid: ['response'] }],
    [
      'said not to be known, with no byte seen',
      { ...d, responseBodySize: 0, unsaid: ['response'] },
    ],
    ['of a capture that kept none, and saw no size', undefined],
  ])('is no empty one: %s', async (_, detail) => {
    expect(await absent(await saved(detail), 'response: error=x')).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole/,
    );
  });

  it('is an empty one where its size is known', async () => {
    const file = await saved({ ...d, responseBodySize: 0 });
    expect(await absent(file, 'response: error=x')).toMatch(/^none: /);
  });
});

/** What is hidden in a body changes its length, and a body cut at the most a capture keeps is told by its length. */
describe('a body kept in part and saved to a HAR file', () => {
  const clean = (t: string) => redactNetwork(DEFAULT_POLICY, t);
  const body = (long: number) => {
    const start = `{"token":"${'t'.repeat(40)}","pad":"`;
    return start + 'x'.repeat(long - start.length);
  };
  const saved = async (detail: Partial<NetworkDetail>) => {
    const e = { id: 0, method: 'POST', url: 'https://api.test/pay', status: 200, ms: 10 };
    const headers = { 'Content-Type': JSON_TYPE };
    const d = { requestHeaders: headers, responseHeaders: headers, ...detail };
    return JSON.stringify(await harOf([e], () => Promise.resolve(d), clean));
  };

  it('is still said to be a part, where its size is that of what came compressed', async () => {
    const file = await saved({
      requestBodySize: 0,
      responseBody: body(LONG_CAP),
      responseBodySize: 90_000,
    });
    expect(await absent(file, 'response: declined')).toMatch(/^CHECK_FAILED: 1 request could not/);
  });

  it('is still said to be a part, where what hides a value is longer than it', async () => {
    const short = `{"pins":[${'{"pin":"1"},'.repeat(5_000)}`;
    const file = await saved({
      requestBody: short,
      requestBodySize: short.length + 10,
      responseBodySize: 0,
    });
    expect(await absent(file, 'request: declined')).toMatch(/^CHECK_FAILED: 1 request could not/);
    const again = await harAgain(shop(file).har, new Set([0]), clean);
    const back = JSON.stringify({ log: { entries: again.entries } });
    expect(await absent(back, 'request: declined')).toMatch(/^CHECK_FAILED: 1 request could not/);
  });
});
