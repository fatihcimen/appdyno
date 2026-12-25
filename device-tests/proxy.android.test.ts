import { mkdtempSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { checkedOps } from '@appdyno/testing/calls.js';
import { opCaller, type Call } from './helpers.js';
import { screenNow, screenSays, talkServer, urlTyped } from './net-servers.js';
import { Adb, androidProvider, sleep } from './workspace.js';

/**
 * appdyno's own proxy on an emulator (APPDYNO_ANDROID_SERIAL, an emulator alone: a phone's proxy is no test's to
 * change): the fixture's requests through it, read whole, ruled and failed; an HTTPS host the app does not trust
 * read by its host from its second connection; OkHttp's WebSocket and stream of events, their messages read each way;
 * and the device's proxy as it was at the end.
 */
const serial = process.env.APPDYNO_ANDROID_SERIAL ?? '';
const APP = 'dev.appdyno.fixture';
const SECRET = 'gizli-kod-9911';
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-proxy-device-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');

const listen = (s: Server | ReturnType<typeof createServer>) =>
  new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));

describe.skipIf(!serial.startsWith('emulator-'))("appdyno's proxy on an emulator", () => {
  const adb = new Adb();
  const ctx = new ServerContext({ ...DEFAULT_POLICY, secrets: [SECRET] }, [androidProvider(adb)], {
    device: serial,
    app: APP,
  });
  const call = opCaller(checkedOps(ctx));
  const ok: Call = async (name, args = {}) => {
    const r = await call(name, args);
    expect(r.error ? r.text : '').toBe('');
    return r;
  };
  const proxySetting = async () =>
    (await adb.exec(serial, 'settings get global http_proxy')).trim().replace(/^:0$/, 'null');
  /** The fixture's one request, through the platform's own client, and what its screen says of it. */
  const fetched = async (url: string) => {
    await urlTyped(ok, url);
    await ok('tap_screen', { selector: { id: 'fetch' } });
    const end = Date.now() + 30_000;
    while (Date.now() < end) {
      const said = /(fetched \d+ \d+|failed: [^\n"]*)/.exec((await ok('read_screen')).text)?.[1];
      if (said) return said;
      await sleep(500);
    }
    throw new Error(`${url}: the fixture said nothing of it`);
  };
  let web: ReturnType<typeof createServer>;
  let webPort = 0;
  let tls: Server;
  let tlsPort = 0;
  beforeAll(async () => {
    web = createServer((req, res) => {
      res.setHeader('Content-Type', 'text/plain');
      res.end(`from the Mac ${req.url ?? ''}`);
    });
    webPort = await listen(web);
    // a TLS server the app trusts no certificate of: here only its connection counts
    tls = createNetServer((s) => s.on('error', () => undefined).end());
    tlsPort = await listen(tls);
    expect(await proxySetting()).toBe('null');
    await ok('launch_app');
  });
  afterAll(async () => {
    await ctx.end();
    ctx.close();
    web.close();
    tls.close();
  });

  it('reads the app’s HTTP whole, rules it, takes HTTPS by its host where the app does not trust its CA, and puts the proxy back', async () => {
    try {
      const started = await ok('capture_network', { action: 'start', via: 'proxy', bodies: true });
      expect(started.text).toMatch(/^traffic goes through appdyno's proxy at 127\.0\.0\.1:\d+/);
      expect(await proxySetting()).toMatch(/^127\.0\.0\.1:\d+$/);
      await ok('capture_network', {
        action: 'mock',
        rules: ['mocked.test/hello status=201 body=hi', 'gone.test fail=dns'],
      });
      // a made-up host, answered by a rule: nothing leaves the Mac
      expect(await fetched(`http://mocked.test/hello?token=${SECRET}`)).toBe('fetched 201 2');
      // the emulator's name for this Mac reaches its loopback, as with no proxy
      expect(await fetched(`http://10.0.2.2:${webPort}/plain`)).toMatch(/fetched 200 \d+/);
      // Android sends the device's own loopback through the proxy as well: from an emulator, the Mac's, as by adb reverse
      expect(await fetched(`http://localhost:${webPort}/local`)).toMatch(/fetched 200 \d+/);
      expect(await fetched('http://gone.test/x')).toMatch(/^failed: /);
      // the app trusts no certificate of the capture: its first connection fails, the next passes through
      await fetched(`https://10.0.2.2:${tlsPort}/first`);
      await fetched(`https://10.0.2.2:${tlsPort}/second`);
      const read = await ok('capture_network', { action: 'read' });
      expect(read.text).toContain('[mocked]');
      expect(read.text).not.toContain(SECRET);
      expect(read.text).toContain('no such host [failed by a rule]');
      expect(read.text).toMatch(/GET \/plain 200 /);
      expect(read.text).toMatch(/GET \/local 200 /);
      expect(read.text).toContain("the app did not accept appdyno's certificate for it");
      expect(read.text).toContain('[host only: the app takes no certificate of the capture]');
      const one = await ok('capture_network', { action: 'read', contains: 'mocked.test' });
      expect(one.text).toMatch(/GET http:\/\/mocked\.test\/hello\?token=••• 201/);
      await ok('capture_network', { action: 'stop' });
      expect(await proxySetting()).toBe('null');
      expect(await adb.run(['-s', serial, 'reverse', '--list'])).not.toMatch(/tcp:\d+ tcp:\d+/);
    } finally {
      // a failure above leaves no capture behind: the next case would find the proxy claimed
      await call('capture_network', { action: 'stop' });
    }
  }, 240_000);

  it("reads OkHttp's WebSocket and its stream of events through it, their messages each way, open and ended", async () => {
    const talk = await talkServer();
    const base = `http://10.0.2.2:${talk.port}`;
    try {
      await ok('capture_network', { action: 'start', via: 'proxy', bodies: true });
      expect((await screenSays(ok, `${base}/events`, 'events', /events 2: two/)).said).toBe(
        'events 2: two',
      );
      expect((await screenSays(ok, `${base}/talk`, 'socket', /socket got 2: bytes/)).said).toBe(
        'socket got 2: bytes',
      );
      talk.say('from the server');
      await screenNow(ok, /socket got 3: from the server/);
      const open = (await ok('capture_network', { action: 'read' })).text;
      const socket =
        /^(\d+) GET ws:\/\/10\.0\.2\.2:\d+\/talk open \d+ m?s, 3 in, 2 out, last message/m.exec(
          open,
        );
      expect(socket, open).not.toBeNull();
      expect(open).toMatch(/^\d+ GET http:\/\/10\.0\.2\.2:\d+\/events open \d+ m?s, 2 in, 0 out/m);
      const said = (await ok('capture_network', { action: 'read', id: Number(socket?.[1]) })).text;
      for (const m of [
        / out text 5 B: hello$/m,
        / out binary 3 B$/m,
        / in text 5 B: hello$/m,
        / in binary 3 B$/m,
        / in text 15 B: from the server$/m,
      ])
        expect(said).toMatch(m);
      talk.closeSockets();
      talk.endStreams();
      await screenNow(ok, /socket ended after 3/);
      const ended = (await ok('capture_network', { action: 'read', contains: '10.0.2.2' })).text;
      expect(ended).toMatch(/ws:\/\/10\.0\.2\.2:\d+\/talk 101 \d+ ms \d+ B, 3 in, 2 out$/m);
      expect(ended).toMatch(/\/events 200 \d+ ms \d+ B, 3 in, 0 out$/m);
    } finally {
      await call('capture_network', { action: 'stop' });
      talk.close();
    }
  }, 240_000);

  it('leads the device to the proxy again once its connection was lost, and says so at the next read', async () => {
    const hello = 'http://mocked.test/hello';
    try {
      await ok('capture_network', { action: 'start', via: 'proxy' });
      await ok('capture_network', { action: 'mock', rules: ['mocked.test/hello body=hi'] });
      expect(await fetched(`${hello}?n=1`)).toBe('fetched 200 2');
      expect((await ok('capture_network', { action: 'read' })).text).not.toContain('lost its way');
      // what a cable pulled and put back does: adb drops each port it led with the connection
      await adb.run(['-s', serial, 'reconnect']);
      await adb.run(['-s', serial, 'wait-for-device'], 60_000);
      expect(await adb.run(['-s', serial, 'reverse', '--list'])).not.toMatch(/tcp:\d+ tcp:\d+/);
      expect(await fetched(`${hello}?n=2`)).toMatch(/^failed: /);
      const read = (await ok('capture_network', { action: 'read' })).text;
      expect(read).toContain("the device lost its way to appdyno's proxy");
      // what the app asked for meanwhile is in no list, so none is no proof but past a request that came later
      const none = { action: 'check', contains: 'n=2', absent: true, timeoutMs: 1_000 };
      const refused = await call('capture_network', none);
      expect(refused.error).toBeDefined();
      expect(refused.text).toMatch(/lost its way to appdyno's proxy .*: none cannot be told/);
      expect(await fetched(`${hello}?n=3`)).toBe('fetched 200 2');
      const later = (await ok('capture_network', { action: 'read' })).text;
      expect(later).toContain('what the app asked for then is not in the list');
      await ok('capture_network', { ...none, after: 1 });
    } finally {
      await call('capture_network', { action: 'stop' });
    }
    expect(await proxySetting()).toBe('null');
  }, 240_000);

  it("puts the device's proxy back at the session's end, as at stop", async () => {
    await ok('capture_network', { action: 'start', via: 'proxy' });
    expect(await proxySetting()).toMatch(/^127\.0\.0\.1:\d+$/);
    await ctx.end();
    expect(await proxySetting()).toBe('null');
    expect(await adb.run(['-s', serial, 'reverse', '--list'])).not.toMatch(/tcp:\d+ tcp:\d+/);
  }, 120_000);
});
