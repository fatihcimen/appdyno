import { join } from 'node:path';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { probeSetup } from './flow/fake-probe.js';
import { callerOf } from './flow/harness.js';
import { content, entry, fileOf, JSON_TYPE, named, PAY, typed, type Fields } from './har-entry.js';
import { shop } from './shop-har.js';

const check = async (entries: unknown[], asked: Fields) =>
  (await shop(fileOf(entries)).network({ action: 'check', timeoutMs: 0, ...asked })).text;
const read = async (entries: unknown[], asked: Fields) =>
  (await shop(fileOf(entries)).network({ action: 'read', ...asked })).text;
/** How a check that did not pass begins, and one that found its request. */
const FAILED = /^CHECK_FAILED/;
const FOUND = /^found/;

describe('a check that none is there, of a file that has it or cannot tell', () => {
  it.each<[string, Fields]>([
    ['no size', {}],
    ['a size of -1', { size: -1 }],
    ['a size of 0', { size: 0 }],
  ])('fails on a body in base64 of a type that is no text, with %s', async (_, size) => {
    const text = Buffer.from('{"error":"sold_out"}').toString('base64');
    const mimeType = 'application/octet-stream';
    const body = {
      headers: typed(mimeType),
      content: { mimeType, encoding: 'base64', text, ...size },
    };
    const asked = { absent: true, has: 'response: error=sold_out' };
    expect(await check([entry({}, body)], asked)).toMatch(FAILED);
  });

  it('fails on an event of a stream that holds it', async () => {
    const stream = entry({}, content('data: {"error":"sold_out"}\n\n', 'text/event-stream'));
    expect(await check([stream], { absent: true, has: 'response: error=sold_out' })).toMatch(
      FAILED,
    );
  });

  it.each([")]}'\n", ")]}',\n\n", 'while(1);', 'for (;;);'])(
    'fails where a server wrote %j before its JSON, by which no value of it can be told',
    async (guard) => {
      const guarded = entry({}, content(`${guard}{"error":"sold_out"}`));
      expect(await check([guarded], { absent: true, has: 'response: error=sold_out' })).toMatch(
        FAILED,
      );
    },
  );

  it.each([
    ['http://pay.test:443', 'CONNECT'],
    ['http://pay.test:443/', 'CONNECT'],
    ['pay.test:443', 'connect'],
  ])('fails where the host was read by its name alone, as %s by %s', async (url, method) => {
    const tunnel = entry({ method, url }, { content: { size: 0 } });
    expect(await check([tunnel], { absent: true, contains: 'https://pay.test/v1' })).toMatch(
      FAILED,
    );
  });

  it.each([
    ['an international host', 'https://xn--bcher-kva.test/v1/pay', 'https://bücher.test/v1/pay'],
    ['a letter of the path', 'https://api.test/%C3%B6deme', 'https://api.test/ödeme'],
    ['the letters of an escape', 'https://api.test/%c3%b6deme', 'https://api.test/%C3%B6deme'],
    ['a name before the host', 'https://ada:pw@api.test/v1/pay', PAY],
    ['a dot after the host', 'https://api.test./v1/pay', PAY],
    ['an address with no path', 'https://api.test', 'https://api.test/'],
    ['a query with no path', 'https://api.test?x=1', 'https://api.test/?x=1'],
    ['the port of plain http', 'http://api.test/v1/pay', 'api.test:80/v1/pay'],
  ])('fails on the same address written otherwise: %s', async (_, url, contains) => {
    expect(await check([entry({ url })], { absent: true, contains })).toMatch(FAILED);
  });

  it('fails on a header given twice, by its second value', async () => {
    const headers = [
      { name: 'X-Flag', value: 'one' },
      { name: 'X-Flag', value: 'two' },
    ];
    const asked = { absent: true, has: 'header: X-Flag=two' };
    expect(await check([entry({ headers })], asked)).toMatch(FAILED);
  });

  it('fails where the text asked for stands in a header that is hidden', async () => {
    const headers = named({ Authorization: 'Bearer abcdef123456' });
    const asked = { absent: true, has: 'header: abcdef123456' };
    expect(await check([entry({ headers })], asked)).toMatch(FAILED);
  });

  it('fails on the same socket whichever of its two entries is first, one saying how much it left out', async () => {
    const socket = (more: Fields) =>
      entry(
        { url: 'wss://live.test/s' },
        { status: 101, content: { size: 0 } },
        {
          _id: 1,
          _webSocketMessages: [{ type: 'receive', time: 1, opcode: 1, data: 'hi' }],
          ...more,
        },
      );
    const asked = { absent: true, has: 'response: sold_out' };
    const both = [socket({}), socket({ _messageCount: { in: 301, out: 0 } })];
    expect(await check(both.toReversed(), asked)).toMatch(FAILED);
    expect(await check(both, asked)).toMatch(FAILED);
  });

  it.each<[string, string, BufferEncoding]>([
    ['text/plain; charset=iso-8859-9', 'Ödeme', 'latin1'],
    ['application/json; charset=utf-16le', '{"error":"Ödeme"}', 'utf16le'],
  ])('fails on a text in base64 of its own charset, %s', async (mimeType, text, coded) => {
    const bytes = Buffer.from(text, coded);
    const coding = { encoding: 'base64', size: bytes.length, text: bytes.toString('base64') };
    const body = { headers: typed(mimeType), content: { mimeType, ...coding } };
    const asked = { absent: true, has: 'response: Ödeme' };
    expect(await check([entry({}, body)], asked)).toMatch(FAILED);
  });

  it("fails where the file has no list of the answer's headers, beside the request's", async () => {
    const asked = { absent: true, has: 'header: X-Trace=1' };
    expect(await check([entry({}, { headers: undefined })], asked)).toMatch(FAILED);
  });
  it('fails on an answer of no size that came as 512 bytes, which the file left out', async () => {
    const left = entry({}, { content: { size: 0, mimeType: JSON_TYPE }, bodySize: 512 });
    expect(await check([left], { absent: true, has: 'response: sold_out' })).toMatch(FAILED);
  });
});

describe('a check that finds what is not there', () => {
  it('finds no id of 19 digits by its neighbour', async () => {
    const answered = entry({}, content('{"id":9007199254740993}'));
    expect(await check([answered], { has: 'response: id=9007199254740992' })).toMatch(FAILED);
  });

  it('finds no plain http request by port 443', async () => {
    const plain = entry({ url: 'http://api.test/v1/pay' });
    expect(await check([plain], { contains: 'api.test:443/v1/pay' })).toMatch(FAILED);
  });
});

describe('a check of a file that has all of it', () => {
  it('tells of a path at a host whose requests were read, however its tunnel is written', async () => {
    const cart = entry({ url: 'https://api.test/v1/cart' });
    for (const url of ['api.test:443', 'http://api.test:443']) {
      const tunnel = entry({ method: 'CONNECT', url }, { content: { size: 0 } });
      const asked = { absent: true, contains: '/v1/pay' };
      expect(await check([tunnel, cart], asked), url).toMatch(/^none/);
    }
  });

  it('finds a text where JSON writes a letter or a slash of it by an escape', async () => {
    const escaped = entry({}, content('{"m":"\\u00d6deme","u":"https:\\/\\/a.test\\/x"}'));
    expect(await check([escaped], { has: 'response: Ödeme' })).toMatch(FOUND);
    expect(await check([escaped], { has: 'response: https://a.test/x' })).toMatch(FOUND);
  });

  it('tells of a header by its name, or by its name and a colon, beside one that is hidden', async () => {
    const headers = named({ Authorization: 'Bearer abcdef123456' });
    for (const words of ['X-Debug', 'traceparent:', 'X-Debug=1'])
      expect(await check([entry({ headers })], { absent: true, has: `header: ${words}` })).toMatch(
        /^none/,
      );
  });
});

describe('a file that says a thing by null', () => {
  it.each<[string, unknown]>([
    ['a request with no body', entry({ postData: null })],
    ['an answer with no status', entry({}, { status: null }, { _error: 'timed out' })],
  ])('is read whole: %s', async (_, one) => {
    expect(await read([one], { id: 0 })).toMatch(/^0 GET /);
  });
});

describe('a file saved again', () => {
  /** What the check says of a file, and of the one a save of it wrote. */
  const twice = async (entries: unknown[], asked: Fields) => {
    const s = shop(fileOf(entries));
    const said = async (har: string) =>
      (await s.network({ action: 'check', timeoutMs: 0, ...asked, har })).text;
    const again = join(s.dir, 'again.har');
    const first = await said(s.har);
    await s.network({ action: 'read', save: again });
    return [first, await said(again)];
  };

  it('keeps a message of a socket that has no opcode', async () => {
    const socket = entry(
      { url: 'wss://live.test/s' },
      { status: 101, content: { size: 0 } },
      { _webSocketMessages: [{ type: 'receive', time: 1, data: '{"error":"sold_out"}' }] },
    );
    const [first, second] = await twice([socket], { has: 'response: error=sold_out' });
    expect(first).toMatch(FOUND);
    expect(second).toMatch(FOUND);
  });

  it('keeps that a body sent compressed is there as the text it opened to', async () => {
    const sent = entry({
      method: 'POST',
      bodySize: 13,
      headers: named({ 'Content-Encoding': 'gzip' }),
      postData: { mimeType: JSON_TYPE, text: '{"error":"y"}', _opened: true },
    });
    const [first, second] = await twice([sent], { absent: true, has: 'request: error=x' });
    expect(first).toMatch(/^none/);
    expect(second).toMatch(/^none/);
  });
});

describe('what a live capture says, and the file saved of it', () => {
  const at = probeSetup();
  const AT = '2026-01-01T00:00:01.000Z';
  const live: NetworkEntry = { at: AT, method: 'POST', url: PAY, status: 200, ms: 5 };
  /** The check of a capture that has one request, and of a HAR saved of it. */
  const both = async (one: NetworkEntry, detail: NetworkDetail, asked: Fields) => {
    const call = callerOf(at.helpers.context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    at.probe.entries = [one];
    at.probe.details = { 0: detail };
    const said = (more: Fields) =>
      call('capture_network', { action: 'check', timeoutMs: 0, ...asked, ...more }).then(
        (r) => r.text,
        (e: unknown) => (e as Error).message,
      );
    const har = join(at.dir, 'live.har');
    const first = await said({});
    await call('capture_network', { action: 'read', save: har, overwrite: true });
    return [first, await said({ har })];
  };

  it('are one of an event of a stream', async () => {
    const lines = 'data: {"error":"sold_out"}\n\n';
    const [first, second] = await both(
      { ...live, kind: 'sse', messages: { in: 1, out: 0 } },
      {
        requestHeaders: {},
        responseHeaders: { 'Content-Type': 'text/event-stream' },
        responseBody: lines,
        responseBodySize: lines.length,
        messages: [{ at: AT, dir: 'in', type: 'event', bytes: 28, text: '{"error":"sold_out"}' }],
      },
      { absent: true, has: 'response: error=sold_out' },
    );
    const came = /^1 request has response: error=sold_out came, where none may/;
    expect(first).toMatch(came);
    expect(second).toMatch(came);
  });

  it('find what the app sent in protobuf by request: alone', async () => {
    const type = { 'Content-Type': 'application/proto' };
    const [first] = await both(
      live,
      {
        requestHeaders: type,
        responseHeaders: type,
        requestBodySize: 9,
        responseBodySize: 9,
        messages: [
          { at: AT, dir: 'out', type: 'binary', bytes: 9, text: '1: "sold_out"' },
          { at: AT, dir: 'in', type: 'binary', bytes: 9, text: '1: "tea"' },
        ],
      },
      { has: 'response: sold_out' },
    );
    expect(first).toMatch(/^no request has response: sold_out/);
  });
});
