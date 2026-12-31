import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DartHttp, inCall, must, type NetworkSource } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerContext } from '../src/context.js';
import { captures } from '../src/network-capture.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { textOf } from '../src/tool.js';
import { servedVm, HTTP_ANSWERS } from '@appdyno/testing/dart-vm.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';

type Profile = { result: { timestamp: number; requests: { id: string; startTime: number }[] } };
const late = { ms: 0 };
/** How the operations asked the way for requests' details: one at a time, and many at once. */
const asked = { one: 0, many: 0 };
const PROFILE = HTTP_ANSWERS.getHttpProfile as Profile;
const NONE = HTTP_ANSWERS['getHttpProfile-none'] as Profile;

/**
 * The recorded app's service, which keeps what it profiled whatever it is told; its clock at the start set back to just
 * before its first request, which it was recorded after.
 */
async function recordedApp() {
  const first = PROFILE.result.requests[0]?.startTime ?? 0;
  const ids = PROFILE.result.requests.map((r) => r.id);
  const s = await servedVm((method, params) => {
    if (method === 'ext.dart.io.httpEnableTimelineLogging')
      return HTTP_ANSWERS['httpEnableTimelineLogging-set'];
    if (method === 'ext.dart.io.getHttpProfile')
      return params.has('updatedSince')
        ? { ...NONE, result: { ...NONE.result, timestamp: first - 1 } }
        : PROFILE;
    if (method === 'ext.dart.io.getHttpProfileRequest')
      return HTTP_ANSWERS[`getHttpProfileRequest-${String(ids.indexOf(params.get('id') ?? ''))}`];
    return HTTP_ANSWERS[method];
  });
  const dart = new DartHttp((_app, f) => f(s.vm));
  // a device whose own way is the app's profile alone, as an Android device's is beside its others
  const network: NetworkSource = {
    paths: () => Promise.resolve([dart.path()]),
    start: (_via, app, bodies) => dart.start(app, bodies),
    read: (h) => dart.read(h),
    stop: (h) => dart.stop(h),
    detail: (h, id) => (asked.one++, dart.detail(h, id)),
    // a save's, at once: one taking `late` ms, as a long session's would
    detailMany: (h, ids) => (
      asked.many++,
      new Promise((done) => setTimeout(done, late.ms)).then(() => dart.detailMany(h, ids))
    ),
  };
  return { network, close: s.close };
}

describe("capture_network of a Flutter app's own requests", () => {
  let dir: string;
  let device: FakeDevice;
  let close: () => Promise<void>;
  const call = (args: Record<string, unknown>) => {
    const op = must(
      checkedOps(
        new ServerContext(
          { ...DEFAULT_POLICY, secrets: ['hunter2'], writeDirs: [dir] },
          [
            {
              list: () =>
                Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
              handles: () => true,
              open: () => device,
            },
          ],
          { app: 'dev.shop' },
        ),
      ).capture_network,
      'capture_network',
    );
    return op.handler(op.input.parse(args)).then((r) => textOf(r.blocks));
  };

  beforeEach(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-dart-op-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    const app = await recordedApp();
    close = app.close;
    Object.assign(device, { network: app.network });
  });
  afterEach(() => close());

  it('lists them by id with their bodies kept, one whole with its credentials hidden, as any capture', async () => {
    expect(await call({ action: 'paths' })).toMatch(
      /^dart \(best here, as [^)]+\): a Flutter debug or profile build's dart:io requests/,
    );
    expect(await call({ action: 'start', via: 'dart', bodies: true })).toBe(
      "capturing by dart\nan action's answer does not name its requests this way: read with after lists them",
    );
    expect(captures.read(device.serial)).toMatchObject({ via: 'dart', bodies: true });
    const read = await call({ action: 'read' });
    expect(read.split('\n').slice(1)).toEqual([
      'bodies: read with id gives one request whole',
      '! 2 GET http://10.0.2.2:8765/hello?n=1 5 ms failed: SocketException: Connection refused (OS Error: Connection refused, errno = 111), address = 10.0.2.2, port = 50158',
      '10.0.2.2:8765:',
      '  0 GET /hello?n 200 533 ms',
      '  1 POST /echo 200 9 ms',
    ]);
    const one = await call({ action: 'read', id: 1 });
    expect(one).toContain('{"name":"","password":"•••"}');
    expect(one).toContain("by the app's client: Connection established +0 ms");
    const got = await call({ action: 'read', id: 0 });
    expect(got).not.toContain('fixture-secret-token');
    // what it read while it ran is not said again: how many, and where they went
    expect(await call({ action: 'stop' })).toMatch(
      /^stopped: 3 requests from dart since \S+; last id 2; 1 problem\nits list and bodies went with it: stop with save keeps them in a HAR, which read with har lists$/,
    );
    expect(captures.read(device.serial)).toBeUndefined();
  });

  it('says that it compares no bodies where it keeps none', async () => {
    await call({ action: 'start', via: 'dart', bodies: false });
    const said = await call({ action: 'read', id: 1, diff: 0 });
    expect(said).toContain('the bodies are not compared, as this capture keeps none');
    expect(said).not.toContain('or bodies');
  });

  it('keeps no bodies where that is asked, as the probe: its list and one request whole have their headers, a save no body', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    await call({ action: 'start', via: 'dart', bodies: false });
    expect(captures.read(device.serial)).not.toHaveProperty('bodies');
    const read = await call({ action: 'read' });
    expect(read).toContain(
      "bodies: not kept: start with bodies keeps them; read with id gives one request's headers",
    );
    expect(read).toContain('  1 POST /echo 200 9 ms');
    const one = await call({ action: 'read', id: 1 });
    expect(one).toContain('content-type: application/json; charset=utf-8');
    expect(one).not.toContain('password');
    const stopped = await call({ action: 'stop', save: 'headers' });
    const har = readFileSync(must(/in (\S+\.har)/.exec(stopped)?.[1], 'the HAR'), 'utf8');
    expect(har).not.toContain('password');
    expect(har).toContain('application/json; charset=utf-8');
  });

  it('waits for a request it is asked for, and saves them as HAR at the stop, credentials hidden', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    await call({ action: 'start', via: 'dart', bodies: true });
    expect(await call({ action: 'check', contains: 'echo' })).toMatch(
      /^found: 1 POST http:\/\/10\.0\.2\.2:8765\/echo 200 9 ms, .*before this check; after: 1 waits for a newer one$/,
    );
    // one by what its body holds: what has ended is read at once, not a request at a time
    asked.one = asked.many = 0;
    expect(await call({ action: 'check', has: 'request: password' })).toMatch(
      /^found: 1 POST http:\/\/10\.0\.2\.2:8765\/echo 200 9 ms, .*before this check; after: 1 waits for a newer one$/,
    );
    expect(asked).toEqual({ one: 0, many: 1 });
    const stopped = await call({ action: 'stop', save: 'flutter' });
    const file = must(/in (\S+\.har)/.exec(stopped)?.[1], 'the HAR');
    const har = readFileSync(file, 'utf8');
    expect(har).toContain('{\\"name\\":\\"\\",\\"password\\":\\"•••\\"}');
    expect(har).not.toContain('fixture-secret-token');
    expect(stopped).toMatch(
      /^saved 3 requests as HAR 1\.2 in \S+\.har.*; read with har lists them$/m,
    );
  });

  it("answers a save within a client's call while its requests are read, and the same stop made again saves them", async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    await call({ action: 'start', via: 'dart' });
    // a client's call of 200 ms, as one of 45 s with a save of many: the read takes 600
    late.ms = 600;
    try {
      const asClient = <T>(ms: number, work: () => Promise<T>) =>
        inCall({ deadline: Date.now() + ms }, work);
      const first = await asClient(200, () => call({ action: 'stop', save: 'long' })).catch(
        (e: unknown) => e,
      );
      expect(first).toMatchObject({
        code: 'TIMEOUT',
        message: expect.stringMatching(
          /^the 3 requests of the dart capture on .* are still being read for the HAR/,
        ) as unknown,
        hint: expect.stringMatching(/^the same call made again saves them/) as unknown,
      });
      expect(captures.read(device.serial)?.via).toBe('dart');
      expect(await asClient(5_000, () => call({ action: 'stop', save: 'long' }))).toMatch(
        /saved 3 requests as HAR/,
      );
      expect(captures.read(device.serial)).toBeUndefined();
    } finally {
      late.ms = 0;
    }
  });

  it('passes no check of an answer whose length the profile leaves out, as it is not read', async () => {
    type Side = { contentLength: number; headers: Record<string, string[]> };
    type Listed = { method: string; request: Side; response: Side };
    const one = (PROFILE.result.requests as unknown as Listed[])[1];
    if (!one) throw new Error('a second request');
    const was = structuredClone(one);
    const type = { 'content-type': ['application/octet-stream'] };
    Object.assign(one, {
      method: 'GET',
      request: { ...one.request, contentLength: 0, headers: {} },
      response: { ...one.response, contentLength: -1, headers: type },
    });
    try {
      await call({ action: 'start', via: 'dart', bodies: true });
      const asks = { contains: '/echo', after: 0, has: 'response: gone', absent: true };
      await expect(call({ action: 'check', ...asks, timeoutMs: 0 })).rejects.toThrow(
        /could not be looked in whole, and may have response: gone: .*: its response body was not kept/,
      );
    } finally {
      Object.assign(one, was);
    }
  });

  it('takes no rule and no throttle: those go by the probe or the proxy', async () => {
    await call({ action: 'start', via: 'dart' });
    await expect(call({ action: 'mock', rules: ['10.0.2.2/echo status=503'] })).rejects.toThrow(
      "a rule goes by the probe or appdyno's proxy, and dart is capturing",
    );
  });
});
