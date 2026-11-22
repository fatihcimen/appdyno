import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  captureFolder,
  folderDetail,
  probeEntries,
  writeControl,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { opsFor } from '../src/index.js';
import { flowHelpers } from './flow/harness.js';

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

describe('a request sent again from this Mac', () => {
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
        res.end('{"ok":true}');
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
  const captured = (method: string, body?: string) => {
    const h = at.probe.handle;
    writeFileSync(
      join(String(h.dir), 'bodies', '7-1.json'),
      JSON.stringify({
        requestHeaders: { Authorization: TOKEN, 'Content-Type': 'application/json', Host: 'x' },
        responseHeaders: {},
        ...(body !== undefined && { requestBody: body, requestBodySize: body.length }),
      }),
    );
    appendFileSync(
      String(h.log),
      `${JSON.stringify({ at: Date.now(), method, url: `http://localhost:${port}/v1/cart?token=abc`, status: 200, ms: 4, bytes: 2, detail: '7-1' })}\n`,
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

  it('asks the person first for a method that may change what its server holds, and goes with a yes', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    captured('POST', '{"items":[1]}');
    const asked = await refusal(call('capture_network', { action: 'send', id: 0 }));
    expect(asked.code).toBe('PERMISSION_REQUIRED');
    expect(asked.message).toBe(
      'capture_network send asks the person first, and this client cannot ask: nothing was done',
    );
    expect(got).toEqual([]);
    // a person's own server, its address allowed ahead on the server's command line: no one is asked
    const ctx = context();
    // by its address as it goes, its token too, which the question shows hidden
    Object.assign(ctx.policy, { urls: /^http:\/\/localhost:\d+\/v1\/cart\?token=abc$/ });
    const sent = await callerOf(ctx)('capture_network', { action: 'send', id: 0 });
    expect(sent.text).toMatch(/^sent again from this Mac, not the device: 1 POST /);
    expect(got).toEqual([expect.objectContaining({ method: 'POST', body: '{"items":[1]}' })]);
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
});
