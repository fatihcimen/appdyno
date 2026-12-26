import { mkdtempSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, probeEntries, sleep } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startProxy, type RunningProxy } from '../../src/proxy/server.js';
import { sessionCa } from '../../src/proxy/tls.js';
import { curl, folder, log, testLookup } from './proxy-net.js';

const MB = 1024 * 1024;

/** A server that says all it has and closes at once: what it said last reaches the app too, however slowly that reads. */
describe('a connection its server closes', () => {
  let size = 0;
  let breaks = false;
  const talks = createServer((s) => {
    s.on('error', () => undefined);
    if (!breaks) return void s.end(Buffer.alloc(size));
    s.write(Buffer.alloc(size));
    setTimeout(() => s.resetAndDestroy(), 100);
  });
  const upgrades = createServer((s) => {
    s.on('error', () => undefined);
    s.once('data', () =>
      s.end(
        Buffer.concat([
          Buffer.from(
            'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
          ),
          Buffer.alloc(size),
        ]),
      ),
    );
  });
  const portOf = async (s: typeof talks) => {
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    return (s.address() as AddressInfo).port;
  };
  let dir: string;
  let port = 0;
  let upgradesPort = 0;
  let proxy: RunningProxy;
  beforeAll(async () => {
    [port, upgradesPort] = [await portOf(talks), await portOf(upgrades)];
    dir = folder();
    proxy = await startProxy({ dir, lookup: testLookup, holdMs: 1_000 });
    // an app that trusts another CA alone takes no certificate of the capture: its host's next connection is passed on
    const other = await sessionCa(mkdtempSync(join(tmpdir(), 'appdyno-ca-')));
    const url = `https://secure.test:${port}/`;
    await curl(proxy.port, url, readFileSync(other.certFile, 'utf8'));
  });
  afterAll(() => {
    proxy.close();
    talks.close();
    upgrades.close();
  });

  /** How many bytes an app reads of a connection until its end, one that waits a while before each part of it. */
  const read = async (socket: Socket, head: Buffer, waits: number) => {
    let got = head.length;
    socket.on('error', () => undefined);
    socket.on('data', (c: Buffer) => {
      got += c.length;
      if (waits === 0) return;
      socket.pause();
      setTimeout(() => socket.resume(), waits);
    });
    await new Promise((r) => socket.once('close', r));
    return got;
  };
  const passedOn = (waits: number) =>
    new Promise<number>((resolve, reject) => {
      const path = `secure.test:${port}`;
      const r = request({
        host: '127.0.0.1',
        port: proxy.port,
        method: 'CONNECT',
        path,
        agent: false,
      });
      r.on('connect', (_, socket, head) => resolve(read(socket, head, waits)));
      r.on('error', reject).end();
    });
  const upgraded = (waits: number) =>
    new Promise<number>((resolve, reject) => {
      const r = request({
        host: '127.0.0.1',
        port: proxy.port,
        path: `http://api.test:${upgradesPort}/live`,
        headers: { Connection: 'Upgrade', Upgrade: 'websocket' },
        agent: false,
      });
      r.on('upgrade', (_, socket, head) => resolve(read(socket, head, waits)));
      r.on('error', reject).end();
    });

  it.each([
    ['a short one', 300, 0],
    ['a long one', 3 * MB, 0],
    ['a long one, read slowly', 3 * MB, 5],
  ])('gives the app all of what is passed on unread: %s', async (_, bytes, waits) => {
    size = bytes;
    expect(await passedOn(waits)).toBe(bytes);
    for (let i = 0; i < 50 && probeEntries(log(dir)).some((e) => e.inFlight); i++) await sleep(20);
    expect(must(probeEntries(log(dir)).at(-1), 'an entry')).toMatchObject({ bytes, how: 'passed' });
  });

  it('gives the app no word of its own in one that its server resets', async () => {
    [size, breaks] = [300, true];
    expect(await passedOn(0)).toBe(300);
    breaks = false;
    for (let i = 0; i < 50 && probeEntries(log(dir)).some((e) => e.inFlight); i++) await sleep(20);
    expect(must(probeEntries(log(dir)).at(-1), 'an entry')).toMatchObject({
      bytes: 300,
      error: 'read ECONNRESET',
    });
  });

  it.each([
    ['a short one', 300, 0],
    ['a long one, read slowly', 3 * MB, 5],
  ])('gives the app all of an upgraded connection: %s', async (_, bytes, waits) => {
    size = bytes;
    expect(await upgraded(waits)).toBe(bytes);
  });
});
