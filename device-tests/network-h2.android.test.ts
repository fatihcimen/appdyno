import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createSecureServer, type IncomingHttpHeaders } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { promisify } from 'node:util';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { probeEntries } from '@appdyno/core';
import { out, probeSession, serial, server } from './net-probe-android.js';
import { screenNow, screenSays, talkServer } from './net-servers.js';
import { sleep } from './workspace.js';

const run = promisify(execFile);

/**
 * A server on this Mac that speaks HTTP/2 alone over TLS, with a certificate of its own for this Mac's loopback, which
 * the proxy in this process is told to trust: JSON that says what it was spoken to by, 200 kB on `/big`, and to a gRPC
 * call one message with its status in trailers after it.
 */
async function h2Server() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-h2-device-'));
  const [key, cert] = [join(dir, 'own.key'), join(dir, 'own.pem')];
  // prettier-ignore
  await run('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-days', '1']);
  const seen: string[] = [];
  /** The headers of each gRPC call it was asked. */
  const grpc: IncomingHttpHeaders[] = [];
  const own = { key: readFileSync(key), cert: readFileSync(cert) };
  const web = createSecureServer(own, (req, res) => {
    seen.push(`${req.method} ${req.url}`);
    if (req.url.startsWith('/big')) return void res.end(Buffer.alloc(200_000, 7));
    if (req.headers['content-type']?.startsWith('application/grpc')) {
      grpc.push(req.headers);
      res.writeHead(200, { 'content-type': 'application/grpc' });
      res.addTrailers({ 'grpc-status': '0', 'grpc-message': 'fine' });
      // one message as gRPC frames it: not compressed, its length, its bytes
      return void res.end(Buffer.concat([Buffer.from([0, 0, 0, 0, 3]), Buffer.from('two')]));
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ from: 'two', spoke: req.httpVersion }));
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  const trusted = getCACertificates('default');
  setDefaultCACertificates([...trusted, readFileSync(cert, 'utf8')]);
  return {
    port: (web.address() as AddressInfo).port,
    seen,
    grpc,
    close: () => {
      setDefaultCACertificates(trusted);
      web.close();
    },
  };
}

/**
 * HTTP/2 through appdyno's proxy on Android (APPDYNO_ANDROID_SERIAL: an emulator or a phone), by the probe in the
 * debuggable fixture: OkHttp asks for HTTP/2 as its TLS opens and is read by it, each request said so in the
 * capture's log; a rule's answer, wait and failure, and the throttle, on its streams; and its stream of events and
 * its WebSocket, which it opens on a connection of HTTP/1.1. Those go on to servers on this Mac that speak HTTP/1.1.
 * On an emulator, whose 10.0.2.2 is this Mac, a server that speaks HTTP/2 is reached by it too, and a rule's hold,
 * change, stall and cut are tried on the way there and back; and a gRPC call the fixture makes by OkHttp, where its
 * build has a gRPC button (id `grpc`, which says `grpc <status> <message bytes>` from the answer's trailers and body),
 * passes whole, its trailers among it.
 */
describe.skipIf(!serial)('HTTP/2 through the probe on Android', () => {
  const s = probeSession();
  let a: Awaited<ReturnType<typeof server>>;
  let talk: Awaited<ReturnType<typeof talkServer>>;
  let two: Awaited<ReturnType<typeof h2Server>>;
  /** The capture's own log, where each request says what the app spoke for it: the list's text does not. */
  const logged = () => {
    const [name] = s.kept();
    return probeEntries(
      readFileSync(join(s.dir, 'state', 'network', String(name), 'log.jsonl'), 'utf8'),
    );
  };
  const spoke = (path: string) => logged().findLast((e) => e.url?.includes(path))?.proto;

  beforeAll(async () => {
    [a, talk, two] = await Promise.all([server('a'), talkServer(), h2Server()]);
    s.routes = [`a.test to=localhost:${a.port}`, `talk.test to=localhost:${talk.port}`];
    s.open();
    await s.ok('launch_app');
    await s.ok('capture_network', { action: 'start', via: 'probe', bodies: true });
    await s.rules();
    return async () => {
      await s.call('capture_network', { action: 'stop' });
      await s.ctx.end();
      s.ctx.close();
      a.close();
      talk.close();
      two.close();
    };
  }, 180_000);

  // rules and a throttle a failed case left would fail every case after it
  afterEach(async ({ task }) => {
    if (task.result?.state !== 'fail') return;
    await s.call('capture_network', { action: 'throttle', throttle: 'full' });
    await s.call('capture_network', { action: 'mock', rules: s.routes });
  });

  it("reads OkHttp's HTTPS by HTTP/2, whole, and says of each request what the app spoke", async () => {
    expect((await s.send('https://a.test/two', 'okhttp')).said).toMatch(/^fetched 200 \d+/);
    expect(spoke('/two')).toBe('h2');
    const one = await s.one('/two');
    out(one);
    expect(one).toContain('"from":"a"');
    // a plain request has no TLS to ask for it in
    expect((await s.send('http://a.test/plain', 'okhttp')).said).toMatch(/^fetched 200 \d+/);
    expect(spoke('/plain')).toBe('h1');
    // the platform's own client, whichever of the two it asks for
    expect((await s.send('https://a.test/platform')).said).toMatch(/^fetched 200 \d+/);
    out(`HttpURLConnection over TLS: ${String(spoke('/platform'))}`);
    expect(['h1', 'h2']).toContain(spoke('/platform'));
    // 200 kB whole over one stream
    expect((await s.send('https://a.test/big', 'okhttp')).said).toBe('fetched 200 200000');
    expect(spoke('/big')).toBe('h2');
  }, 240_000);

  it('answers, delays and fails its streams by the rules, and the next request still goes', async () => {
    await s.rules(
      'a.test/mocked status=503 body="{\\"error\\":\\"down\\"}"',
      `a.test/late delayMs=1500 to=localhost:${a.port}`,
      'a.test/reset fail=reset',
      'a.test/offline fail=offline',
    );
    const before = a.seen.length;
    expect((await s.send('https://a.test/mocked', 'okhttp')).said).toBe('fetched 503 16');
    expect(a.seen.length).toBe(before);
    expect(spoke('/mocked')).toBe('h2');
    expect((await s.send('https://a.test/late', 'okhttp')).ms).toBeGreaterThanOrEqual(1500);
    for (const fail of ['reset', 'offline']) {
      const said = await s.send(`https://a.test/${fail}`, 'okhttp');
      out(`fail=${fail} on HTTP/2: ${said.said}`);
      expect(said.said).toMatch(/^failed: /);
      expect(spoke(`/${fail}`)).toBe('h2');
      // its stream alone failed: the app's next request is answered
      expect((await s.send('https://a.test/after', 'okhttp')).status).toBe(200);
    }
    const read = await s.ok('capture_network', { action: 'read', contains: 'a.test' });
    out(read.text);
    expect(read.text).toMatch(/\/mocked 503 .*\[mocked\]/);
    expect(read.text).toMatch(/\/reset \d+ ms 0 B failed: .* \[failed by a rule\]/);
    expect(Number(/\/late 200 (\d+) ms/.exec(read.text)?.[1])).toBeGreaterThanOrEqual(1500);
    await s.rules();
  }, 360_000);

  // a phone has no 10.0.2.2 of this Mac's
  it.skipIf(!serial.startsWith('emulator-'))(
    'goes on by HTTP/2 to a server that speaks it, held, changed, stalled and cut on the way',
    async () => {
      const at = `https://10.0.2.2:${two.port}`;
      await s.rules(
        '10.0.2.2/held* hold',
        '10.0.2.2/changed set="from=changed"',
        '10.0.2.2/stall fail=stall',
        '10.0.2.2/big fail=cut',
      );
      expect((await s.send(`${at}/both`, 'okhttp')).said).toMatch(/^fetched 200 \d+/);
      expect(spoke('/both')).toBe('h2');
      // the server says what the proxy spoke to it
      expect(await s.one('/both')).toContain('"spoke":"2.0"');
      expect((await s.send(`${at}/changed`, 'okhttp')).status).toBe(200);
      expect(await s.one('/changed')).toContain('"from":"changed"');
      for (const fail of ['stall', 'big']) {
        const said = await s.send(`${at}/${fail}`, 'okhttp');
        out(`${fail} on HTTP/2: ${said.said} after ${said.ms} ms`);
        expect(said.said).toMatch(/^failed: /);
        expect((await s.send(`${at}/after`, 'okhttp')).status).toBe(200);
      }
      await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
      const held = { selector: { id: 'url_input' }, text: `${at}/held/1`, replace: true };
      await s.ok('type_text', held);
      await s.ok('tap_screen', { selector: { id: 'okhttp' } });
      let id: number | undefined;
      for (let i = 0; i < 80 && id === undefined; i++) {
        id = (await s.ok('capture_network', { action: 'read' })).data.held?.[0]?.id;
        if (id === undefined) await sleep(250);
      }
      expect(id).toBeDefined();
      expect(spoke('/held/1')).toBe('h2');
      await s.ok('capture_network', { action: 'release', id, edit: ['path=/held-edited/1'] });
      await screenNow(s.ok, /fetched 200 \d+/);
      expect(two.seen.at(-1)).toBe('GET /held-edited/1');
      await s.rules();
    },
    360_000,
  );

  it.skipIf(!serial.startsWith('emulator-'))(
    'passes a gRPC call of the app through whole: its message, and its status in the trailers',
    async () => {
      await s.ok('open_link', { url: 'appdyno-fixture://open/network' });
      // the fixture always has the button: one missing is a failure, not a build without it
      await s.ok('check_element', { selector: { id: 'grpc' }, timeoutMs: 5_000 });
      const call = `https://10.0.2.2:${two.port}/echo.Echo/Say`;
      const said = await screenSays(s.ok, call, 'grpc', /grpc -?\d+ \d+|failed: [^\n"]*/);
      out(`gRPC through the proxy: ${said.said}`);
      // status 0 from the trailers, and the message's 3 bytes
      expect(said.said).toBe('grpc 0 3');
      expect(spoke('/echo.Echo/Say')).toBe('h2');
      expect(two.grpc.at(-1)).toMatchObject({
        'content-type': expect.stringMatching(/^application\/grpc/) as string,
        te: 'trailers',
      });
      const read = await s.ok('capture_network', { action: 'read', contains: '/echo.Echo/Say' });
      out(read.text);
      expect(read.text).toMatch(/POST .*\/echo\.Echo\/Say 200 /);
    },
    120_000,
  );

  it('slows its streams by the throttle, and loses them one by one', async () => {
    // 200 kB at 100 kB a second
    await s.ok('capture_network', { action: 'throttle', throttle: 'down=100000' });
    const paced = await s.send('https://a.test/big', 'okhttp');
    out(`HTTP/2 at 100 kB/s: ${paced.ms} ms`);
    expect(paced.said).toBe('fetched 200 200000');
    expect(paced.ms).toBeGreaterThanOrEqual(1800);
    await s.ok('capture_network', { action: 'throttle', throttle: 'loss=100' });
    expect((await s.send('https://a.test/lost', 'okhttp')).said).toMatch(/^failed: /);
    expect(spoke('/lost')).toBe('h2');
    await s.ok('capture_network', { action: 'throttle', throttle: 'full' });
    expect((await s.send('https://a.test/found', 'okhttp')).status).toBe(200);
  }, 240_000);

  it("reads OkHttp's stream of events over HTTP/2, and its WebSocket on the HTTP/1.1 connection it opens for one", async () => {
    expect(
      (await screenSays(s.ok, 'https://talk.test/events', 'events', /events 2: two/)).said,
    ).toBe('events 2: two');
    expect(spoke('/events')).toBe('h2');
    expect(
      (await screenSays(s.ok, 'https://talk.test/talk', 'socket', /socket got 2: bytes/)).said,
    ).toBe('socket got 2: bytes');
    expect(spoke('talk.test/talk')).toBe('h1');
    const open = (await s.ok('capture_network', { action: 'read', contains: 'talk.test' })).text;
    out(open);
    expect(open).toMatch(/\/events open \d+ m?s, 2 in, 0 out/m);
    expect(open).toMatch(/\/talk open \d+ m?s, 2 in, 2 out/m);
    talk.closeSockets();
    talk.endStreams();
    await screenNow(s.ok, /socket ended after 2/);
  }, 240_000);
});
