import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { thisOwner, type DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerOf } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext, ToolError, WINDOW } from '../../src/index.js';
import { byOwnProxy, captures } from '../../src/network-capture.js';
import { PAIR_HINT, pairs } from '../../src/network-pair.js';
import { NO_CAPTURE, openGate, type Gate } from '../../src/proxy/gate.js';
import { Pairing } from '../../src/proxy/pairing.js';
import { PROFILE_TYPE } from '../../src/proxy/profile.js';
import { origin, viaProxy } from './proxy-net.js';

/** The loopback stands for the phone's network: the gate listens there, and every connection comes from 127.0.0.1. */
const HERE = '127.0.0.1';
const NO_SETTING = "an iPhone's proxy is in its Wi-Fi settings";

describe('capture_network on an iPhone the Mac app paired over Wi-Fi', () => {
  let device: FakeDevice;
  let web: Awaited<ReturnType<typeof origin>>;
  let gate: Gate | undefined;
  const set = vi.fn(() => Promise.resolve(undefined));
  const server = () =>
    new ServerContext(
      DEFAULT_POLICY,
      [
        {
          list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
          handles: () => true,
          open: () => device,
        } satisfies DeviceProvider,
      ],
      { app: 'dev.app' },
    );
  const refusal = (p: Promise<unknown>) =>
    p.then(
      () => undefined,
      (e: unknown) => e as ToolError,
    );
  beforeEach(async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-paired-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    device = new FakeDevice();
    device.virtual = false;
    device.settings = {
      get: () => Promise.reject(new DeviceError('UNSUPPORTED', NO_SETTING)),
      set,
    };
    web = await origin();
  });
  afterEach(() => {
    gate?.close();
    gate = undefined;
    web.close();
    vi.unstubAllEnvs();
  });

  it("is refused until the Mac app's card pairs it, with what a person does", async () => {
    const ctx = server();
    const call = callerOf(ctx);
    const no = await refusal(call('capture_network', { action: 'start', via: 'proxy' }));
    expect(no).toBeInstanceOf(ToolError);
    expect({ message: no?.message, hint: no?.hint }).toEqual({
      message: NO_SETTING,
      hint: PAIR_HINT,
    });
    expect((await call('capture_network', { action: 'paths' })).text).toContain(
      `proxy: no: ${NO_SETTING}; ${PAIR_HINT}`,
    );
    // paired once, but no card listens now: its app quit, or the card is off
    pairs.write(device.serial, { port: 1, client: HERE });
    expect((await refusal(call('capture_network', { action: 'start', via: 'proxy' })))?.hint).toBe(
      PAIR_HINT,
    );
    pairs.write(device.serial, {
      port: 1,
      client: HERE,
      address: HERE,
      owner: { pid: 2 ** 22 + 1, started: 'gone', tool: WINDOW, since: '2026-11-23T00:00:00Z' },
    });
    expect((await refusal(call('capture_network', { action: 'start', via: 'proxy' })))?.hint).toBe(
      PAIR_HINT,
    );
    expect(set).not.toHaveBeenCalled();
    ctx.close();
  });

  it('reads, checks, mocks and slows what the paired phone sends through the gate, as on Android', async () => {
    gate = await openGate({
      address: HERE,
      pairing: new Pairing(HERE),
      capture: () => {
        const c = captures.read(device.serial);
        return byOwnProxy(c) ? Number(c?.handle?.port) : undefined;
      },
      profile: 'the card serves its own',
      paired: () => undefined,
    });
    const at = `${HERE}:${String(gate.port)}`;
    pairs.write(device.serial, {
      port: gate.port,
      client: HERE,
      address: HERE,
      owner: thisOwner(WINDOW),
    });
    const ctx = server();
    const call = callerOf(ctx);
    expect((await call('capture_network', { action: 'paths' })).text).toMatch(
      new RegExp(
        `^proxy: With no proxy given, appdyno's own .*, from the iPhone at 127\\.0\\.0\\.1, paired in the Mac app on ${at}$`,
        'm',
      ),
    );
    const started = await call('capture_network', { action: 'start', via: 'proxy' });
    expect(started.text).toMatch(
      new RegExp(
        `^appdyno's proxy takes the iPhone at 127\\.0\\.0\\.1 on ${at}, as the Mac app paired it, where its Wi-Fi proxy is set\\. HTTPS is read whole where the app trusts the CA appdyno keeps for it, appdyno device [0-9a-f]{8}, which its QR installs; else`,
      ),
    );
    // as short as the start on an Android device says it
    expect(started.text.length).toBeLessThan(420);
    expect(set).not.toHaveBeenCalled();
    await call('capture_network', {
      action: 'mock',
      rules: ['api.test/pay fail=dns', `api.test to=127.0.0.1:${String(web.http)}`],
    });
    expect(await viaProxy(gate.port, 'http://api.test/login')).toMatchObject({ status: 200 });
    expect(await viaProxy(gate.port, 'http://api.test/pay')).toMatchObject({ status: 502 });
    const read = await call('capture_network', { action: 'read' });
    expect(read.text).toContain(
      'failed: answered 502 by the proxy: no such host [failed by a rule]',
    );
    expect(read.text).toMatch(/GET \/login 200 /);
    expect(
      (await call('capture_network', { action: 'check', contains: '/login', timeoutMs: 2_000 }))
        .text,
    ).toMatch(/^found: .*\/login 200/);
    expect((await call('capture_network', { action: 'throttle', throttle: 'slow' })).text).toMatch(
      /slow/,
    );
    // the CA, asked for through the proxy at the gate's address: the profile, from the capture's proxy itself
    const ca = await viaProxy(gate.port, `http://${at}/appdyno-ca.crt?k=used`);
    expect(ca).toMatchObject({ status: 200, headers: { 'content-type': PROFILE_TYPE } });
    expect((ca as { body: string }).body).toContain('<string>com.apple.security.root</string>');
    // and nothing else is sent to the gate from it
    expect(await viaProxy(gate.port, `http://${at}/x`)).toMatchObject({ status: 502 });
    await call('capture_network', { action: 'stop' });
    // the capture over, the gate says so to the phone
    expect(await viaProxy(gate.port, 'http://api.test/login')).toMatchObject({
      status: 503,
      body: NO_CAPTURE,
    });
    ctx.close();
  });
});
