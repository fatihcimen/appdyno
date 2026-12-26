import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { join } from 'node:path';
import { folderDetail, probeEntries, sleep } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningProxy } from '../../src/proxy/server.js';
import { EventReader, type StreamEvent } from '../../src/proxy/sse.js';
import { FrameReader, type SocketMessage } from '../../src/proxy/ws-frames.js';
import { folder, frame, log, origin, proxyFor, upgradesAsked, viaProxy } from './proxy-net.js';

/** What a reader said of `bytes`, given to it in pieces of `size`. */
function framesOf(bytes: Buffer, size = bytes.length) {
  const said: SocketMessage[] = [];
  const r = new FrameReader((m) => said.push(m));
  for (let i = 0; i < bytes.length; i += size) r.push(bytes.subarray(i, i + size));
  return { said, closed: r.closed };
}

describe("a WebSocket's frames read as they pass", () => {
  const talk = Buffer.concat([
    frame(1, 'hello', { mask: true }),
    frame(1, 'one ', { fin: false, mask: true }),
    frame(9, 'ping', { mask: true }),
    frame(0, 'message', { mask: true }),
    frame(2, Buffer.alloc(300, 7), { mask: true }),
    frame(2, Buffer.alloc(70_000, 9)),
    frame(8, Buffer.from([0x03, 0xf3, 0x62, 0x79, 0x65])),
  ]);

  it('says each message once whole, unmasked, its parts joined, a long one kept to 64 kB, and the close code', () => {
    for (const size of [talk.length, 1, 3, 13]) {
      const { said, closed } = framesOf(talk, size);
      expect(
        said.map((m) => [m.type, m.bytes, m.payload.length, m.payload.subarray(0, 11).toString()]),
        `in pieces of ${size}`,
      ).toEqual([
        ['text', 5, 5, 'hello'],
        ['text', 11, 11, 'one message'],
        ['binary', 300, 300, '\x07'.repeat(11)],
        ['binary', 70_000, 64 * 1024, '\t'.repeat(11)],
      ]);
      expect(closed).toBe(1011);
    }
  });

  it('stops reading at what is no frame, and never throws on any bytes', () => {
    // a message begun inside another: out of step from there
    const broken = Buffer.concat([frame(1, 'a', { fin: false }), frame(1, 'b'), frame(1, 'c')]);
    const left = (bytes: Buffer, size?: number) =>
      framesOf(bytes, size).said.map((m) => [m.type, m.bytes, m.payload.length]);
    // what follows is said once as what was not read, so that no look in the messages takes them for all there were
    expect(left(broken)).toEqual([['binary', 6, 0]]);
    expect(left(broken, 3)).toEqual([['binary', 3, 0]]);
    expect(left(Buffer.concat([frame(1, 'ok'), broken]))).toEqual([
      ['text', 2, 2],
      ['binary', 6, 0],
    ]);
    expect(framesOf(Buffer.from('HTTP/1.1 400 Bad Request\r\n\r\n')).said).toEqual([]);
    for (let i = 0; i < 2_000; i++) {
      const noise = randomBytes(1 + (i % 64));
      expect(() => framesOf(noise, 1 + (i % 5))).not.toThrow();
    }
  });
});

describe('a stream of events read as it passes', () => {
  const eventsOf = (chunks: string[]) => {
    const said: StreamEvent[] = [];
    const r = new EventReader((e) => said.push(e));
    for (const c of chunks) r.push(Buffer.from(c));
    return said;
  };

  it('says each event once, split anywhere, by its name and its data lines, whatever line ends it has', () => {
    const text =
      'event: tick\nid: 4\ndata: one\n\n: a comment\n\ndata: two\ndata:lines\r\n\r\nretry: 9\n\ndata\n\n';
    const want = [
      { event: 'tick', data: 'one', bytes: 27 },
      { data: 'two\nlines', bytes: 20 },
      { data: '', bytes: 4 },
    ];
    expect(eventsOf([text])).toEqual(want);
    expect(eventsOf(text.match(/[\s\S]/g) ?? [])).toEqual(want);
    // a character split between two chunks
    const eight = Buffer.from('data: ğ\n\n');
    const said: StreamEvent[] = [];
    const r = new EventReader((e) => said.push(e));
    r.push(eight.subarray(0, 7));
    r.push(eight.subarray(7));
    expect(said).toEqual([{ data: 'ğ', bytes: 8 }]);
  });

  it('says one too long to wait for by its start, and the next one whole', () => {
    const part = 'x'.repeat(100_000);
    const said = eventsOf([
      'event: big\ndata: ',
      ...Array.from({ length: 15 }, () => part),
      '\n\ndata: two\n\n',
    ]);
    expect(said.map(({ event, data }) => [event, data.length])).toEqual([
      ['big', 1_100_000],
      [undefined, 3],
    ]);
  });
});

describe("appdyno's proxy, of a socket's and a stream's messages", () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let dir: string;
  let proxy: RunningProxy;
  beforeAll(async () => {
    web = await origin();
    dir = folder();
    proxy = await proxyFor(dir, { ca: web.ca });
  });
  afterAll(() => {
    proxy.close();
    web.close();
  });
  const handle = () => ({ dir, log: join(dir, 'log.jsonl') });
  const last = () => probeEntries(log(dir)).at(-1);

  it('lists a WebSocket from its upgrade to its close, its messages counted each way and their texts kept', async () => {
    const s = connect(proxy.port, '127.0.0.1');
    const got: Buffer[] = [];
    s.on('data', (d: Buffer) => got.push(d));
    const closed = new Promise((r) => s.on('close', r));
    s.write(
      [
        `GET http://ws.test:${web.http}/talk HTTP/1.1`,
        `Host: ws.test:${web.http}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', // gitleaks:allow
        'Sec-WebSocket-Version: 13',
        'Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits',
        '',
        '',
      ].join('\r\n'),
    );
    for (let i = 0; i < 100 && !Buffer.concat(got).includes('parts'); i++) await sleep(10);
    expect(last()).toMatchObject({
      url: `ws://ws.test:${web.http}/talk`,
      kind: 'ws',
      inFlight: true,
      messages: { in: 3, out: 0 },
    });
    s.write(
      Buffer.concat([
        frame(1, 'hi there', { mask: true }),
        frame(2, Buffer.alloc(70_000), { mask: true }),
      ]),
    );
    s.end(frame(8, Buffer.from([0x03, 0xe8]), { mask: true }));
    await closed;
    for (let i = 0; i < 100 && last()?.inFlight; i++) await sleep(10);
    expect(last()).toMatchObject({ status: 101, kind: 'ws', messages: { in: 3, out: 2 } });
    expect(last()?.error).toBeUndefined();
    // its compression was not asked for, so its frames were plain
    expect(upgradesAsked.at(-1)?.['sec-websocket-extensions']).toBeUndefined();
    const d = await folderDetail(handle(), 0);
    expect(d?.messages?.map((m) => [m.dir, m.type, m.bytes, m.text])).toEqual(
      expect.arrayContaining([
        ['in', 'text', 5, 'hello'],
        ['in', 'binary', 3, undefined],
        ['in', 'text', 5, 'parts'],
        ['out', 'text', 8, 'hi there'],
        ['out', 'binary', 70_000, undefined],
      ]),
    );
    expect(d?.responseHeaders).toBeDefined();
  });

  it("reads a WebSocket over TLS through its tunnel, for a client that trusts the capture's CA", async () => {
    const before = probeEntries(log(dir)).length;
    const ca = readFileSync(proxy.ca.certFile, 'utf8');
    const s = await new Promise<TLSSocket>((resolve, reject) => {
      const c = request({
        host: '127.0.0.1',
        port: proxy.port,
        method: 'CONNECT',
        path: `wss.test:${web.https}`,
        agent: false,
      });
      c.on('connect', (_, raw: Socket) =>
        resolve(tlsConnect({ socket: raw, servername: 'wss.test', ca })),
      );
      c.on('error', reject);
      c.end();
    });
    const got: Buffer[] = [];
    s.on('data', (d: Buffer) => got.push(d));
    const closed = new Promise((r) => s.on('close', r));
    s.write(
      [
        'GET /talk HTTP/1.1',
        `Host: wss.test:${web.https}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        '',
        '',
      ].join('\r\n'),
    );
    for (let i = 0; i < 100 && !Buffer.concat(got).includes('parts'); i++) await sleep(10);
    s.end(frame(1, 'over tls', { mask: true }));
    await closed;
    for (let i = 0; i < 100 && last()?.inFlight; i++) await sleep(10);
    expect(probeEntries(log(dir)).slice(before)).toMatchObject([
      {
        url: `wss://wss.test:${web.https}/talk`,
        kind: 'ws',
        status: 101,
        messages: { in: 3, out: 1 },
      },
    ]);
  });

  it('reads plain HTTP inside a tunnel, as Network.framework sends it through a proxy', async () => {
    const got = await new Promise<string>((resolve) => {
      const s = connect(proxy.port, '127.0.0.1');
      let said = '';
      s.on('data', (d: Buffer) => {
        said += d.toString();
        if (said.includes('Connection Established') && !said.includes('GET'))
          s.write(
            `GET /plain HTTP/1.1\r\nHost: plain.test:${web.http}\r\nConnection: close\r\n\r\n`,
          );
      });
      s.on('close', () => resolve(said));
      s.on('error', () => resolve(said));
      s.write(`CONNECT plain.test:${web.http} HTTP/1.1\r\nHost: plain.test:${web.http}\r\n\r\n`);
    });
    expect(got).toMatch(/HTTP\/1\.1 200 OK[\s\S]*"path":"\/plain"/);
    expect(probeEntries(log(dir)).at(-1)).toMatchObject({
      url: `http://plain.test:${web.http}/plain`,
      status: 200,
    });
  });

  it('lists a stream as one from its headers on, before its first event comes', async () => {
    const got = viaProxy(proxy.port, `http://sse.test:${web.http}/events-late`);
    const last = () => probeEntries(log(dir)).at(-1);
    for (let i = 0; i < 100 && last()?.url?.endsWith('/events-late') !== true; i++) await sleep(5);
    for (let i = 0; i < 100 && !last()?.kind; i++) await sleep(5);
    // open, and no event yet: an action that began it does not wait for its end
    expect(last()).toMatchObject({ kind: 'sse', inFlight: true, messages: { in: 0, out: 0 } });
    expect(await got).toMatchObject({ status: 200, body: 'data: late\n\n' });
    expect(last()).toMatchObject({ kind: 'sse', status: 200, messages: { in: 1, out: 0 } });
  });

  it('lists a request that asks for a stream as one from its start, before its server says so', async () => {
    const got = viaProxy(proxy.port, `http://sse.test:${web.http}/events-quiet`, {
      headers: { Accept: 'text/event-stream' },
    });
    const last = () => probeEntries(log(dir)).at(-1);
    for (let i = 0; i < 100 && last()?.url?.endsWith('/events-quiet') !== true; i++) await sleep(5);
    expect(last()).toMatchObject({ kind: 'sse', inFlight: true });
    expect(await got).toMatchObject({ status: 200, body: 'data: late\n\n' });
  });

  it("splits a stream's events as they pass, whole to the app", async () => {
    const answer = await viaProxy(proxy.port, `http://sse.test:${web.http}/events`);
    expect(answer).toMatchObject({
      status: 200,
      body: 'event: tick\ndata: one\n\ndata: two\ndata: lines\n\n: a comment\n\ndata: three\r\n\r\n',
    });
    const entries = probeEntries(log(dir));
    const id = entries.length - 1;
    expect(entries[id]).toMatchObject({ kind: 'sse', status: 200, messages: { in: 3, out: 0 } });
    expect(
      (await folderDetail(handle(), id))?.messages?.map((m) => [m.type, m.event, m.text]),
    ).toEqual([
      ['event', 'tick', 'one'],
      ['event', undefined, 'two\nlines'],
      ['event', undefined, 'three'],
    ]);
  });
});
