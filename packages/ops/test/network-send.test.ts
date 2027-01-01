import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  must,
  captureFolder,
  folderDetail,
  probeEntries,
  sleep,
  writeControl,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { opsFor } from '../src/index.js';
import { editsOf } from '../src/network-edit.js';
import { flowHelpers } from './flow/harness.js';
import { origin } from './proxy/proxy-net.js';

/** A capture's folder, as a simulator's probe keeps one, with a request in it the test wrote, its detail kept. */
class FolderProbe implements NetworkSource {
  handle: NetworkHandle = {};
  /** A simulator's, whose loopback is this Mac's. */
  sharesMacNetwork = true;
  paths = () => Promise.resolve([{ via: 'probe' as const, sees: 'requests' }]);
  start = (_: string, app: string | undefined) => {
    const { dir, log } = captureFolder();
    writeControl(dir, { bodies: true, rules: [] });
    appendFileSync(log, '');
    this.handle = { via: 'probe', dir, log, app: app ?? '' };
    return Promise.resolve(this.handle);
  };
  read = (h: NetworkHandle) =>
    Promise.resolve({ entries: probeEntries(readFileSync(String(h.log), 'utf8')) });
  stop = (h: NetworkHandle) => {
    rmSync(String(h.dir), { recursive: true, force: true });
    return Promise.resolve({ entries: [] });
  };
  control = (h: NetworkHandle, c: Parameters<typeof writeControl>[1]) =>
    writeControl(String(h.dir), c);
  detail = folderDetail;
}

const TOKEN = 'Bearer real-token-5c2e';

describe('a request sent from this Mac', () => {
  const at = { dir: '', device: new FakeDevice(), probe: new FolderProbe() };
  const { context, refusal } = flowHelpers(
    () => at.device,
    () => at.dir,
  );
  const got: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[] = [];
  let web: ReturnType<typeof createServer>;
  let port = 0;
  beforeEach(async () => {
    at.dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-send-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(at.dir, 'state'));
    vi.spyOn(process, 'cwd').mockReturnValue(at.dir);
    at.device = new FakeDevice();
    at.probe = new FolderProbe();
    Object.assign(at.device, { network: at.probe });
    got.length = 0;
    web = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        got.push({
          method: req.method ?? '',
          url: req.url ?? '',
          headers: req.headers,
          body: Buffer.concat(parts).toString(),
        });
        res.setHeader('Content-Type', 'application/json');
        if (req.url?.startsWith('/cookies')) res.setHeader('Set-Cookie', ['a=1; Path=/', 'b=2']);
        res.end(req.url?.startsWith('/who') ? JSON.stringify({ who: req.url }) : '{"ok":true}');
      });
    });
    await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
    port = (web.address() as AddressInfo).port;
  });
  afterEach(() => {
    web.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(at.dir, { recursive: true, force: true });
  });

  /** A request the app made, as the probe lists it, with its headers and body kept as they were sent. */
  const captured = (
    method: string,
    body?: string,
    url = `http://localhost:${port}/v1/cart?token=abc`,
    more: Record<string, string> = {},
  ) => {
    const h = at.probe.handle;
    writeFileSync(
      join(String(h.dir), 'bodies', '7-1.json'),
      JSON.stringify({
        requestHeaders: {
          Authorization: TOKEN,
          'Content-Type': 'application/json',
          Host: 'x',
          ...more,
        },
        responseHeaders: {},
        ...(body !== undefined && { requestBody: body, requestBodySize: body.length }),
      }),
    );
    appendFileSync(
      String(h.log),
      `${JSON.stringify({ at: Date.now(), method, url, status: 200, ms: 4, bytes: 2, detail: '7-1' })}\n`,
    );
  };

  it('goes from this Mac with what was kept, credentials too, edited, and stands as a row of its own', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    const sent = await call('capture_network', {
      action: 'send',
      id: 0,
      edit: ['path=/v2/cart?page=2', 'X-Try: 2'],
    });
    expect(got).toEqual([
      expect.objectContaining({
        method: 'GET',
        url: '/v2/cart?page=2',
        headers: expect.objectContaining({ authorization: TOKEN, 'x-try': '2' }) as unknown,
      }),
    ]);
    expect(sent.text).toMatch(
      /^sent again from this Mac, not the device: 1 GET http:\/\/localhost:\d+\/v2\/cart\?page=2 200 \d+ ms 11 B \[sent again from this Mac, of request 0\]/,
    );
    expect(sent.text).toContain("it carries no Cookie header: one the device's cookie store adds");
    expect(sent.text).not.toContain('real-token');
    const whole = await call('capture_network', { action: 'read', id: 1 });
    expect(whole.text).toContain('{"ok":true}');
    expect(whole.text).not.toContain('real-token');
  });

  it('goes without the names that are no headers, as HTTP/2 writes its first line', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET', undefined, undefined, { ':authority': 'a.test', ':path': '/x', 'X-Try': '2' });
    const sent = await call('capture_network', { action: 'send', id: 0 });
    expect(sent.text).toMatch(/^sent again from this Mac/);
    expect(got.map((g) => g.headers['x-try'])).toEqual(['2']);
    expect(Object.keys(got[0]?.headers ?? {}).filter((name) => name.startsWith(':'))).toEqual([]);
  });

  it('says of each of several sent at once its own row and its own answer', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    // a device is read in its own time, in which the others' rows come
    const { read } = at.probe;
    at.probe.read = (h) => sleep(50).then(() => read(h));
    // and all of them in one millisecond
    vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const names = ['a', 'b', 'c', 'd'];
    const sent = await Promise.all(
      names.map((n) =>
        call('capture_network', { action: 'send', id: 0, edit: [`path=/who?n=${n}`] }),
      ),
    );
    for (const [i, n] of names.entries()) {
      expect(sent[i]?.text).toContain(`/who?n=${n} 200`);
      const [row] = sent[i]?.data.entries ?? [];
      const whole = await call('capture_network', { action: 'read', id: must(row?.id, 'its id') });
      expect(whole.text).toContain(`{"who":"/who?n=${n}"}`);
    }
  });

  it('says a row of its own of each of the same one sent several times at once', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    const { read } = at.probe;
    at.probe.read = (h) => sleep(50).then(() => read(h));
    // nothing tells them apart: one address, one time of the end and one duration
    vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const sent = await Promise.all(
      [1, 2, 3, 4].map(() => call('capture_network', { action: 'send', id: 0 })),
    );
    const ids = sent.map((one) => one.data.entries?.[0]?.id);
    expect(new Set(ids).size, ids.join()).toBe(4);
  });

  it('keeps each cookie an answer set apart from the next, as the rest of a capture has them', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    const sent = await call('capture_network', { action: 'send', id: 0, edit: ['path=/cookies'] });
    const id = must(sent.data.entries?.[0]?.id, 'its id');
    const kept = await at.probe.detail(at.probe.handle, id);
    expect(kept?.responseHeaders['set-cookie']).toBe('a=1; Path=/, b=2');
  });

  it('asks the person first for a method that may change what its server holds, and goes with a yes', async () => {
    const call = callerOf(context([], { asks: 'person' }));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('POST', '{"items":[1]}');
    const asked = await refusal(call('capture_network', { action: 'send', id: 0 }));
    expect(asked.code).toBe('PERMISSION_REQUIRED');
    expect(asked.message).toBe(
      'capture_network send asks the person first, and this client cannot ask: nothing was done',
    );
    expect(got).toEqual([]);
    // a person's own server, its address allowed ahead on the server's command line: no one is asked
    const ctx = context([], { asks: 'person' });
    // by its address as it goes, its token too, which the question shows hidden
    Object.assign(ctx.policy, { urls: /^http:\/\/localhost:\d+\/v1\/cart\?token=abc$/ });
    const sent = await callerOf(ctx)('capture_network', { action: 'send', id: 0 });
    expect(sent.text).toMatch(/^sent again from this Mac, not the device: 1 POST /);
    expect(got).toEqual([expect.objectContaining({ method: 'POST', body: '{"items":[1]}' })]);
  });

  it('answers in its time where the answer streams and never ends, and ends the connection', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    let ended = false;
    const pinged = new Promise<void>((first) => {
      web.removeAllListeners('request');
      web.on('request', (_, res: ServerResponse) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        let pings = 0;
        const ping = setInterval(() => {
          res.write(': ping\n\n');
          // by then this Mac has the answer's head, and some of its body
          if (++pings === 20) first();
        }, 5);
        res.on('close', () => {
          clearInterval(ping);
          ended = true;
        });
      });
    });
    captured('GET');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const asked = call('capture_network', { action: 'send', id: 0 });
    await pinged;
    vi.advanceTimersByTime(30_000);
    const said = await asked;
    vi.useRealTimers();
    expect(said.text).toContain('its answer had not ended in 30 s: what came by then is kept');
    expect(said.data.entries).toMatchObject([{ status: 200, how: 'resent' }]);
    await expect.poll(() => ended).toBe(true);
  });

  it('sends no body that was kept as other bytes than it was sent as, and a given one with no word of it', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET', 'x\u001f\ufffdjunk', undefined, { 'Content-Encoding': 'gzip' });
    const refused = await refusal(call('capture_network', { action: 'send', id: 0 }));
    expect(refused.message).toMatch(
      /^request 0's body was sent as gzip \(\d+ B\), and is not kept as it was: give it with body=$/,
    );
    expect(got).toEqual([]);
    await call('capture_network', { action: 'send', id: 0, edit: ['body={"a":1}'] });
    expect(got).toMatchObject([{ body: '{"a":1}' }]);
    expect(got[0]?.headers['content-encoding']).toBeUndefined();
  });

  it.each([
    ['a value of its body', ['items[0]=•••']],
    ['its body', ['body={"token":"•••"}']],
    ['its query', ['query=token=•••']],
    ['a header', ['Authorization: •••']],
    ['a new address', [`url=http://localhost/v1/cart?token=•••`]],
  ])('sends no value as an answer hides it, in %s', async (_, edit) => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET', '{"items":[1]}');
    const id = edit[0]?.startsWith('url=') ? {} : { id: 0 };
    const words = edit.map((w) => w.replace('localhost/', `localhost:${port}/`));
    const refused = await refusal(call('capture_network', { action: 'send', ...id, edit: words }));
    expect(refused).toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(refused.message).toMatch(/^••• stands for a value that an answer hides/);
    expect(got).toEqual([]);
  });

  it('refuses where it cannot send what was sent, or would reach the device itself from here', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    // an Android device's own loopback is no address of this Mac's
    at.probe.sharesMacNetwork = false;
    expect((await refusal(call('capture_network', { action: 'send', id: 0 }))).message).toBe(
      "localhost is the device's own address, which a request sent from this Mac does not reach",
    );
    at.probe.sharesMacNetwork = true;
    expect(
      (await refusal(call('capture_network', { action: 'send', id: 0, edit: ['fail=reset'] })))
        .message,
    ).toBe("fail= and status= are a held request's: send makes a request anew");
    expect((await refusal(call('capture_network', { action: 'send', id: 5 }))).code).toBe(
      'NOT_FOUND',
    );
    const { capture_network: network } = opsFor(context());
    expect(network?.readsOnly?.({ action: 'send' })).toBe(true);
  });

  it("reaches a server of this Mac that an emulator's app calls at 10.0.2.2, by that address in all it says", async () => {
    const ctx = context();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    at.probe.sharesMacNetwork = false;
    captured('GET', undefined, `http://10.0.2.2:${port}/v1/cart`);
    const again = await call('capture_network', { action: 'send', id: 0 });
    expect(again.text).toMatch(
      new RegExp(
        `^sent again from this Mac, not the device: 1 GET http://10\\.0\\.2\\.2:${port}/v1/cart 200 `,
      ),
    );
    const url = `url=http://10.0.2.2:${port}/v1/new`;
    await call('capture_network', { action: 'send', edit: [url] });
    expect(got.map((r) => [r.url, r.headers.host])).toEqual([
      ['/v1/cart', `10.0.2.2:${port}`],
      ['/v1/new', `10.0.2.2:${port}`],
    ]);
  });

  it('with no id, makes a new request of its words alone, to a host the app reached, and stands as a row of its own', async () => {
    const call = callerOf(context([], { asks: 'person' }));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    const url = `http://localhost:${port}/v2/new?q=1`;
    const sent = await call('capture_network', {
      action: 'send',
      edit: [`url=${url}`, 'X-Try: 1'],
    });
    // the headers given, and none the app's request had
    expect(got).toEqual([expect.objectContaining({ method: 'GET', url: '/v2/new?q=1', body: '' })]);
    expect(got[0]?.headers['x-try']).toBe('1');
    expect(got[0]?.headers.authorization).toBeUndefined();
    expect(sent.text).toMatch(
      /^sent from this Mac, not the device: 1 GET http:\/\/localhost:\d+\/v2\/new\?q=1 200 \d+ ms 11 B \[sent from this Mac\]$/,
    );
    expect(sent.data.entries).toEqual([expect.objectContaining({ id: 1, how: 'resent' })]);
    expect((await call('capture_network', { action: 'read', id: 1 })).text).toContain(
      '{"ok":true}',
    );
    // a body makes it a POST, which may change what its server holds: the person is asked first
    const post = [`url=${url}`, 'body={"a":1}', 'a=2', 'Content-Type: application/json'];
    const asked = await refusal(call('capture_network', { action: 'send', edit: post }));
    expect(asked.code).toBe('PERMISSION_REQUIRED');
    expect(got).toHaveLength(1);
    const ctx = context();
    Object.assign(ctx.policy, { urls: /^http:\/\/localhost:\d+\/v2\// });
    await callerOf(ctx)('capture_network', { action: 'send', edit: post });
    expect(got[1]).toMatchObject({ method: 'POST', url: '/v2/new?q=1', body: '{"a":2}' });
    expect(got[1]?.headers['content-type']).toBe('application/json');
  });

  it('refuses a new request with no capture, with no url=, and to a host the app has not reached, but where the person allowed it', async () => {
    const call = callerOf(context());
    const to = (url: string, ...more: string[]) =>
      refusal(call('capture_network', { action: 'send', edit: [`url=${url}`, ...more] }));
    expect((await to(`http://localhost:${port}/x`)).message).toBe(
      "a new request is sent while a capture by the probe or appdyno's proxy runs, as what came back is a row of it, and neither captures here",
    );
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('GET');
    for (const edit of [undefined, ['method=GET', 'X-Try: 1']]) {
      const none = await refusal(call('capture_network', { action: 'send', edit }));
      expect(none.code).toBe('INVALID_ARGUMENT');
      expect(none.message).toBe(
        'send needs id, a request of the capture, or url= in edit, for a new one',
      );
    }
    expect((await to('ftp://localhost/x')).message).toBe(
      'url is an address by http:// or https://: ftp://localhost/x',
    );
    expect((await to(`http://localhost:${port}/x`, 'fail=reset')).message).toBe(
      "fail= and status= are a held request's: send makes a request anew",
    );
    // the same name on another port is another server: on a simulator, any service of this Mac's own
    const other = await to(`http://localhost:${port + 1}/x`);
    expect(other.code).toBe('POLICY_DENIED');
    expect(other.message).toBe(
      `http://localhost:${port + 1} is no address this capture has seen (it has seen http://localhost:${port}), nor one this server allows`,
    );
    expect(other.hint).toContain('by --allow-urls with a pattern its address matches');
    // and so is another scheme: https:// to a host seen by http://, or http:// to one seen by https://, at port 80
    expect((await to(`https://localhost:${port}/x`)).message).toMatch(
      /^https:\/\/localhost:\d+ is no address this capture has seen/,
    );
    appendFileSync(
      String(at.probe.handle.log),
      `${JSON.stringify({ at: Date.now(), method: 'GET', url: 'https://api.test/v1/cart', status: 200, ms: 1, bytes: 0 })}\n`,
    );
    expect((await to('http://api.test/v1/cart')).message).toBe(
      `http://api.test is no address this capture has seen (it has seen http://localhost:${port}, https://api.test), nor one this server allows`,
    );
    // a row this Mac sent is none of the app's
    appendFileSync(
      String(at.probe.handle.log),
      `${JSON.stringify({ at: Date.now(), method: 'GET', url: `http://127.0.0.1:${port}/z`, status: 200, ms: 1, bytes: 0, how: 'resent' })}\n`,
    );
    expect((await to(`http://127.0.0.1:${port}/x`)).code).toBe('POLICY_DENIED');
    expect(got).toEqual([]);
    const ctx = context();
    Object.assign(ctx.policy, { urls: /^https:\/\/elsewhere\.test\// });
    expect(
      (
        await refusal(
          callerOf(ctx)('capture_network', {
            action: 'send',
            edit: [`url=http://127.0.0.1:${port}/x`],
          }),
        )
      ).code,
    ).toBe('POLICY_DENIED');
    Object.assign(ctx.policy, { urls: /^http:\/\/127\.0\.0\.1:\d+\// });
    await callerOf(ctx)('capture_network', {
      action: 'send',
      edit: [`url=http://127.0.0.1:${port}/x`],
    });
    expect(got).toEqual([expect.objectContaining({ method: 'GET', url: '/x' })]);
    // an Android device's own loopback, which the app reached there, is no address of this Mac's
    at.probe.sharesMacNetwork = false;
    expect((await to(`http://localhost:${port}/x`)).message).toBe(
      "localhost is the device's own address, which a request sent from this Mac does not reach",
    );
  });

  it('keeps url= a value of a JSON body where a request is sent again by its id, as a held one is let go', async () => {
    expect(editsOf(context().policy, ['url=https://cdn.test/a.png']).fields).toEqual([
      { path: ['url'], value: 'https://cdn.test/a.png' },
    ]);
    const ctx = context();
    Object.assign(ctx.policy, { urls: /^http:\/\/localhost:\d+\// });
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('POST', '{"url":"a","n":1}');
    await call('capture_network', { action: 'send', id: 0, edit: ['url=b'] });
    expect(got).toEqual([
      expect.objectContaining({ url: '/v1/cart?token=abc', body: '{"url":"b","n":1}' }),
    ]);
  });

  it("checks every server's certificate against this Mac's CAs, whatever the environment says", async () => {
    const web = await origin();
    const trusted = getCACertificates('default');
    try {
      const call = callerOf(context());
      await call('capture_network', { action: 'start', via: 'probe', bodies: true });
      const url = `https://127.0.0.1:${String(web.https)}/json`;
      captured('GET', undefined, url);
      vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
      const refused = await call('capture_network', { action: 'send', edit: [`url=${url}`] });
      expect(refused.text).toMatch(
        / 1 GET https:\/\/127\.0\.0\.1:\d+\/json \d+ ms 0 B failed: self[- ]signed certificate/,
      );
      setDefaultCACertificates([
        ...trusted,
        ...must(web.ca.match(/-----BEGIN[^]+?-----END CERTIFICATE-----/g), 'its CAs'),
      ]);
      const sent = await call('capture_network', { action: 'send', edit: [`url=${url}`] });
      expect(sent.text).toMatch(/ 2 GET https:\/\/127\.0\.0\.1:\d+\/json 200 /);
    } finally {
      setDefaultCACertificates(trusted);
      web.close();
    }
  });
});
