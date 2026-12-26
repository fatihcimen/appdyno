import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer, request, ServerResponse } from 'node:http';
import { createServer as createSocketServer, Socket, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { startProxy, type RunningProxy } from '../../src/proxy/server.js';
import { sessionCa } from '../../src/proxy/tls.js';
import { curl, folder, testLookup } from './proxy-net.js';

const MB = 1024 * 1024;

/** An answer far longer than a socket holds waits for its app at each part of it, and leaves nothing behind it waited with. */
describe('a long answer to a slow app', () => {
  const size = 20 * MB;
  const server = createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.end(Buffer.alloc(size));
  });
  /** What speaks no HTTP, as a connection passed on unread may hold anything: all of it at once to who connects. */
  const bytes = createSocketServer((s) => {
    s.on('error', () => undefined);
    s.write(Buffer.alloc(size));
  });
  const portOf = async (s: typeof bytes) => {
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    return (s.address() as AddressInfo).port;
  };
  let port = 0;
  let bytesPort = 0;
  let proxy: RunningProxy;
  beforeAll(async () => {
    [port, bytesPort] = [await portOf(server), await portOf(bytes)];
    proxy = await startProxy({ dir: folder(), lookup: testLookup, holdMs: 1_000 });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => {
    proxy.close();
    server.close();
    bytes.close();
  });

  /** The most listeners for its close that what `write` is called on ever had. */
  const most = (of: { write: unknown }) => {
    const seen = { listeners: 0, writes: 0 };
    const real = of.write as (...a: unknown[]) => boolean;
    vi.spyOn(of as { write: (...a: unknown[]) => boolean }, 'write').mockImplementation(function (
      this: Socket | ServerResponse,
      ...a
    ) {
      seen.writes++;
      seen.listeners = Math.max(seen.listeners, this.listenerCount('close'));
      return real.apply(this, a);
    });
    return seen;
  };

  it('has as many listeners at its end as at its start, read whole', async () => {
    const seen = most(ServerResponse.prototype);
    const got = await new Promise<number>((resolve, reject) => {
      let n = 0;
      const path = `http://api.test:${port}/film`;
      const r = request({ host: '127.0.0.1', port: proxy.port, path, agent: false });
      r.on('response', (res) => {
        res.on('data', (c: Buffer) => (n += c.length));
        res.on('end', () => resolve(n));
      });
      r.on('error', reject).end();
    });
    expect(got).toBe(size);
    expect(seen.writes).toBeGreaterThan(100);
    expect(seen.listeners).toBeLessThan(10);
  });

  it('has none left where its connection is passed on unread', async () => {
    const tunnel = () =>
      new Promise<Socket>((resolve, reject) => {
        const path = `secure.test:${bytesPort}`;
        const r = request({
          host: '127.0.0.1',
          port: proxy.port,
          method: 'CONNECT',
          path,
          agent: false,
        });
        r.on('connect', (_, socket, head) => {
          if (head.length > 0) socket.unshift(head);
          resolve(socket);
        });
        r.on('error', reject).end();
      });
    // an app that trusts another CA alone takes no certificate of the capture: its host's next connection is passed on
    const other = await sessionCa(mkdtempSync(join(tmpdir(), 'appdyno-ca-')));
    const refused = await curl(
      proxy.port,
      `https://secure.test:${bytesPort}/`,
      readFileSync(other.certFile, 'utf8'),
    );
    expect(refused).toMatch(/^error: /);
    const seen = most(Socket.prototype);
    const socket = await tunnel();
    await new Promise<void>((r) => {
      let got = 0;
      socket.on('data', (c: Buffer) => {
        got += c.length;
        if (got === size) r();
        // slower than what is sent to it, so that each part waits for room
        socket.pause();
        setTimeout(() => socket.resume(), 2);
      });
    });
    socket.destroy();
    expect(seen.writes).toBeGreaterThan(100);
    expect(seen.listeners).toBeLessThan(10);
  });
});
