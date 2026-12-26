import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import {
  Folder,
  folderDetail,
  readCaptured,
  type NetworkEntry,
  type NetworkHandle,
  type Side,
} from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { checkedIn } from '../src/network-check.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';
import type { ToolError } from '../src/tool.js';

const clean = (text: string) => redactNetwork(DEFAULT_POLICY, text);
const JSON_TYPE = 'application/json';

/** A capture's folder as the proxy writes one, and a check of it that waits for no more. */
function capture() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-unread-'));
  mkdirSync(join(dir, 'bodies'));
  writeFileSync(join(dir, 'log.jsonl'), '');
  const h: NetworkHandle = { via: 'proxy', dir, log: join(dir, 'log.jsonl') };
  const folder = new Folder(dir);
  let n = 0;
  const took = (
    request: Partial<Side>,
    response: Partial<Side> & { encoding?: string },
    lines: (n: number) => void = () => undefined,
  ) => {
    n++;
    const url = `https://api.test/pay/${n}`;
    folder.line({ begin: n, at: 1_000, method: 'POST', url });
    lines(n);
    const side = (s: Partial<Side>) => ({ headers: {}, size: s.body?.length ?? 0, ...s });
    const detail = folder.keep(side(request), side(response));
    folder.line({ at: 1_100, method: 'POST', url, status: 200, bytes: 9, n, detail });
  };
  /** The lines of a request that is a stream, and of each event that came on it. */
  const stream =
    (...events: string[]) =>
    (n: number) => {
      folder.line({ stream: n, at: 1_000 });
      for (const data of events) {
        const text = Buffer.from(data);
        folder.said(n, { dir: 'in', type: 'event', bytes: text.length + 6, text }, true);
      }
    };
  /** What the check answers, or why it is refused. */
  const check = (has: string, many: { absent?: boolean; count?: number }) =>
    checkedIn(
      { read: () => readCaptured(h), detail: (id) => folderDetail(h, id), source: 'proxy' },
      { has, timeoutMs: 1 },
      many,
      { clean, shownOf: (e: NetworkEntry) => e },
    ).then(
      (r) => r.data.done,
      (e: unknown) => `${(e as ToolError).code}: ${(e as ToolError).message}`,
    );
  return { folder, took, stream, check };
}

/** A check that must find none passes on nothing it could not look in. */
describe('a check of absent', () => {
  const error = Buffer.from('{"error":"card_declined"}');
  const packed = (by: string, body: Buffer) => ({
    headers: { 'Content-Type': JSON_TYPE, 'Content-Encoding': by },
    type: JSON_TYPE,
    encoding: by,
    body,
  });

  it.each([
    ['zstd', zstdCompressSync(error)],
    ['gzip, gzip', gzipSync(gzipSync(error))],
  ])('cannot tell of an answer that came as %s', async (by, body) => {
    const { took, check } = capture();
    took({}, packed(by, body));
    expect(await check('response: error=card_declined', { absent: true })).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*was not kept, or is no text/,
    );
  });

  it('cannot tell of an answer, or of what was sent, that a trace shows none of', async () => {
    const { took, check } = capture();
    const unread = { headers: { 'Content-Type': JSON_TYPE }, type: JSON_TYPE, part: true };
    took(unread, unread);
    for (const side of ['request', 'response'])
      expect(await check(`${side}: error=x`, { absent: true })).toMatch(
        new RegExp(`could not be looked in whole.*its ${side} body was not kept`),
      );
  });

  it('looks in one whose encoding names no packing, as its bytes are the text', async () => {
    const { took, check } = capture();
    took({}, packed('utf-8', error));
    expect(await check('response: error=card_declined', { count: 1 })).toMatch(/^found 1/);
    expect(await check('response: error=expired', { absent: true })).toMatch(/^none: /);
  });
});

/** A header that names a credential is looked for as it is shown, and what it hides is no proof of none. */
describe('a check of a header that is hidden', () => {
  const { took, check } = capture();
  took({ headers: { Authorization: 'Bearer abc123', 'X-Trace-Id': 'tr-1' } }, {});

  it.each(['Authorization=Bearer abc123', 'authorization: Bearer', 'Authorization=Basic x'])(
    'cannot tell of %s, whether or not it is what was sent',
    async (asked) => {
      const why = /could not be looked in whole.*its Authorization header is hidden/;
      expect(await check(`header: ${asked}`, { absent: true })).toMatch(why);
    },
  );

  it('tells of one that is not, and of a name that is not there', async () => {
    expect(await check('header: X-Trace-Id=tr-2', { absent: true })).toMatch(/^none: /);
    expect(await check('header: Cookie=a', { absent: true })).toMatch(/^none: /);
    expect(await check('header: X-Trace-Id=tr-1', { count: 1 })).toMatch(/^found 1/);
  });
});

/** A saved file has `•••` where a value was hidden: what stood there is not known, and is no proof of none. */
describe('a check of a body that has a value hidden', () => {
  const at = (text: string) => ({
    headers: { 'Content-Type': JSON_TYPE },
    type: JSON_TYPE,
    body: Buffer.from(text),
  });
  const { took, check } = capture();
  took(at('{"user":"Ada","token":"•••","to":["•••"]}'), at('token=•••&n=1'));
  const why = /could not be looked in whole.*its (request|response) body has a value hidden/;

  it.each(['token=abc', 'token.value=abc', 'to[0]=a@b.test', '4111111111111111', '"token":"abc"'])(
    'cannot tell of %s in JSON',
    async (asked) => {
      expect(await check(asked, { absent: true })).toMatch(why);
    },
  );

  it('cannot tell of a field in a form', async () => {
    expect(await check('response: token=abc', { absent: true })).toMatch(why);
  });

  it('tells of a value that is not hidden, and of a place that is not there', async () => {
    expect(await check('user=Grace', { absent: true })).toMatch(/^none: /);
    expect(await check('to[1]=a@b.test', { absent: true })).toMatch(/^none: /);
    expect(await check('user=Ada', { count: 1 })).toMatch(/^found 1/);
  });
});

/** Protobuf is read as rows of what its bytes print to, each as long as a text is kept. */
describe('a check of a protobuf body', () => {
  const PROTO = 'application/x-protobuf';
  /** A message whose first field is `text`, by its tag and its length. */
  const field = (text: string) => {
    const size: number[] = [];
    for (let n = text.length; ; n >>>= 7) {
      size.push(n > 127 ? (n & 127) | 128 : n);
      if (n <= 127) return Buffer.concat([Buffer.from([10, ...size]), Buffer.from(text)]);
    }
  };
  const answer = (body: Buffer, encoding?: string) => ({
    headers: { 'Content-Type': PROTO, ...(encoding && { 'Content-Encoding': encoding }) },
    type: PROTO,
    body,
    ...(encoding && { encoding }),
  });
  const long = (n: number) => Buffer.concat([field('ok'), field('x'.repeat(n)), field('declined')]);

  it('cannot tell of one that came compressed and opens to more than is kept', async () => {
    const { took, check } = capture();
    took({}, answer(gzipSync(long(70_000)), 'gzip'));
    expect(await check('response: declined', { absent: true })).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*its response body was kept in part/,
    );
    expect(await check('response: ok', { count: 1 })).toMatch(/^found 1/);
  });

  it('cannot tell of one whose rows are longer than is shown', async () => {
    const { took, check } = capture();
    took({}, answer(long(65_515)));
    expect(await check('response: declined', { absent: true })).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*its response body was kept in part/,
    );
  });

  it('tells of one kept whole', async () => {
    const { took, check } = capture();
    took({}, answer(gzipSync(long(900)), 'gzip'));
    expect(await check('response: declined', { count: 1 })).toMatch(/^found 1/);
    expect(await check('response: expired', { absent: true })).toMatch(/^none: /);
  });
});

/** A number is what its digits say, and not what a program can hold of them. */
describe('a check of a value by its path', () => {
  it('finds a number too long to be held exactly, by its digits', async () => {
    const { took, check } = capture();
    const body = Buffer.from('{"order":{"id":1234567890123456789,"total":10.0,"n":7}}');
    took({ type: JSON_TYPE, body }, {});
    for (const has of ['order.id=1234567890123456789', 'order.total=10.0', 'order.n=7']) {
      expect(await check(has, { count: 1 }), has).toMatch(/^found 1/);
      expect(await check(has, { absent: true }), has).toMatch(/^CHECK_FAILED: 1 request .* came/);
    }
    expect(await check('order.id=1234567890123456788', { absent: true })).toMatch(/^none: /);
    expect(await check('order.id=5', { count: 1 })).toContain('has {"id":1234567890123456789}');
  });
});

/** What asks for a stream of events is one from its start, though its server may answer otherwise. */
describe('a check of what asked for a stream of events', () => {
  const STREAM = 'text/event-stream';
  const asks = {
    headers: { Accept: `${JSON_TYPE}, ${STREAM}`, 'Content-Type': JSON_TYPE },
    type: JSON_TYPE,
    body: Buffer.from('{"user":"Ada"}'),
  };
  const answer = (type: string, body: string) => ({
    headers: { 'Content-Type': type },
    type,
    body: Buffer.from(body),
  });

  it('looks in the answer that came in place of a stream', async () => {
    const { took, check, stream } = capture();
    took(asks, answer(JSON_TYPE, '{"error":"card_declined"}'), stream());
    const has = 'response: error=card_declined';
    expect(await check(has, { count: 1 })).toMatch(/^found 1/);
    expect(await check(has, { absent: true })).toMatch(/^CHECK_FAILED: 1 request .* came, where/);
    expect(await check('response: error=expired', { absent: true })).toMatch(/^none: /);
  });

  it('looks in what the request was sent with', async () => {
    const { took, check, stream } = capture();
    took(asks, answer(STREAM, 'data: {"n":1}\n\n'), stream('{"n":1}'));
    expect(await check('user=Ada', { count: 1 })).toMatch(/^found 1/);
    expect(await check('user=Ada', { absent: true })).toMatch(/^CHECK_FAILED: 1 request .* came/);
    expect(await check('response: n=1', { count: 1 })).toMatch(/^found 1/);
    expect(await check('response: n=2', { absent: true })).toMatch(/^none: /);
  });

  it('cannot tell of an event kept in part', async () => {
    const { took, check, stream } = capture();
    const long = JSON.stringify({ pad: 'x'.repeat(70_000), error: 'card_declined' });
    took(asks, answer(STREAM, ''), stream('{"n":1}', long));
    expect(await check('response: card_declined', { absent: true })).toMatch(
      /^CHECK_FAILED: 1 request could not be looked in whole.*1 of its 2 messages were kept in part/,
    );
  });

  it('cannot tell of a request body before its stream has ended', async () => {
    const { folder, check, stream } = capture();
    folder.line({ begin: 1, at: 1_000, method: 'POST', url: 'https://api.test/chat' });
    stream('{"n":1}')(1);
    expect(await check('user=Ada', { absent: true })).toMatch(/^CHECK_FAILED: 1 request could not/);
    expect(await check('response: n=2', { absent: true })).toMatch(/^none: /);
  });
});
