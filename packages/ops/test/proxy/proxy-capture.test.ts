import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { caName, caProfile, macName, must, PROFILE_TYPE, type DeviceProvider } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerOf } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DeviceError } from '@appdyno/protocol';
import { DEFAULT_POLICY, ServerContext, ToolError } from '../../src/index.js';
import { captures } from '../../src/network-capture.js';
import { requestsFrom } from '../../src/network-check.js';
import { origin, viaProxy } from './proxy-net.js';
import { closeOwnProxy, keptCaHome, startOwnProxy } from '../../src/network-own.js';
import { PAIR_HINT } from '../../src/network-pair.js';

describe("capture_network by appdyno's proxy", () => {
  let dir: string;
  let device: FakeDevice;
  let proxySetting: string;
  let web: Awaited<ReturnType<typeof origin>>;
  const provider = (): DeviceProvider => ({
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  });
  const server = (storage?: { remember: string }, proxyAddress?: string, proxyClient = '::1') =>
    new ServerContext(
      {
        ...DEFAULT_POLICY,
        secrets: ['s3cr3t'],
        ...(proxyAddress && { proxyAddress, proxyClient }),
      },
      [provider()],
      {
        app: 'dev.app',
        ...(storage && { storage }),
      },
    );
  const refused = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(ToolError);
    return (e as ToolError).message;
  };
  beforeEach(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-own-proxy-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    device = new FakeDevice();
    proxySetting = 'none';
    device.settings = {
      get: (name) => Promise.resolve(name === 'proxy' ? proxySetting : 'none'),
      set: (name, value) => {
        if (name === 'proxy') proxySetting = value;
        return Promise.resolve(undefined);
      },
    };
    web = await origin();
  });
  afterEach(() => {
    web.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("names a phone's CA for this Mac, which its person reads in Settings, one of its own for each capture", async () => {
    device.virtual = false;
    const call = callerOf(server());
    const cas = [];
    for (let i = 0; i < 2; i++) {
      const { text } = await call('capture_network', { action: 'start', via: 'proxy' });
      expect(text).toContain(`the capture's CA, ${caName(await macName())} (`);
      cas.push(readFileSync(String(captures.read(device.serial)?.handle?.ca), 'utf8'));
      await call('capture_network', { action: 'stop' });
    }
    expect(cas[0]).not.toBe(cas[1]);
  });

  it('points the device at it, reads and rules what passes, hides credentials, and puts all back', async () => {
    const ctx = server();
    const call = callerOf(ctx);
    const started = await call('capture_network', { action: 'start', via: 'proxy', bodies: true });
    expect(started.text).toMatch(
      /^traffic goes through appdyno's proxy at 127\.0\.0\.1:\d+, none before, put back at stop\. HTTPS is read whole where the app trusts the capture's CA, appdyno session [0-9a-f]{8} \(/,
    );
    // what has an app trust that CA is named where it is said
    expect(started.text).toContain(
      '), which set_device certificate appdyno puts on the device, or says how; else',
    );
    // an app that ran before keeps what it opened outside the proxy until it starts again
    expect(started.text).toMatch(/\. Restart dev\.app: its open connections skip the proxy$/);
    expect(proxySetting).toMatch(/^127\.0\.0\.1:\d+$/);
    const port = Number(proxySetting.split(':')[1]);
    const folder = String(captures.read(device.serial)?.handle?.dir);
    await call('capture_network', {
      action: 'mock',
      rules: [`api.test/pay fail=dns`, `api.test to=127.0.0.1:${web.http}`],
    });
    expect(
      await viaProxy(port, 'http://api.test/login?token=abc123', {
        method: 'POST',
        headers: { Authorization: 'Bearer abcdefgh12345678', 'Content-Type': 'application/json' },
        body: '{"password":"s3cr3t"}',
      }),
    ).toMatchObject({ status: 200 });
    expect(await viaProxy(port, 'http://api.test/pay')).toMatchObject({ status: 502 });
    const list = await call('capture_network', { action: 'read' });
    expect(list.text).toContain(
      'failed: answered 502 by the proxy: no such host [failed by a rule]',
    );
    expect(list.text).toMatch(/POST \/login\?token 200 .*\[sent to 127\.0\.0\.1:\d+\]/);
    expect(list.text).not.toContain('abc123');
    const one = await call('capture_network', { action: 'read', id: 0 });
    expect(one.text).toContain('  Authorization: •••');
    expect(one.text).not.toContain('s3cr3t');
    expect(one.text).not.toContain('abc123');
    const stopped = await call('capture_network', { action: 'stop' });
    // what ended with it first, then how much it saw, which its reads listed
    expect(stopped.text).toMatch(/^stopped; 2 rules ended with it\n2 requests from proxy since /);
    expect(stopped.data).not.toHaveProperty('entries');
    expect(proxySetting).toBe('none');
    expect(existsSync(folder)).toBe(false);
    expect(await viaProxy(port, 'http://api.test/login')).toHaveProperty('error');
    ctx.close();
  });

  it("starts a flow's request steps past the newest request it holds, as the probe's does", async () => {
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'proxy' });
    await call('capture_network', { action: 'mock', rules: [`api.test to=127.0.0.1:${web.http}`] });
    const port = Number(proxySetting.split(':')[1]);
    await viaProxy(port, 'http://api.test/login');
    await viaProxy(port, 'http://api.test/me');
    expect((await requestsFrom(await ctx.session()))()).toBe(1);
    await call('capture_network', { action: 'stop' });
    ctx.close();
  });

  it('refuses a read, a check and a run of request steps on a log it cannot read, and stop still puts all back', async () => {
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'proxy' });
    await call('capture_network', { action: 'mock', rules: [`api.test to=127.0.0.1:${web.http}`] });
    const port = Number(proxySetting.split(':')[1]);
    await viaProxy(port, 'http://api.test/login');
    const { dir: folder, log } = must(captures.read(device.serial)?.handle, 'the handle');
    // a log that cannot be read, as a disk that refuses it: never a list of none
    rmSync(String(log));
    mkdirSync(String(log));
    for (const asked of [{ action: 'read' }, { action: 'check', contains: '/login' }])
      expect(await refused(call('capture_network', asked))).toMatch(/EISDIR/);
    await expect(requestsFrom(await ctx.session())).rejects.toThrow(
      /cannot tell this run's requests from earlier ones: EISDIR/,
    );
    // a save asked of it saves nothing, and the capture ends all the same
    const stopped = await call('capture_network', { action: 'stop', save: 'unread' });
    expect(stopped.text).toMatch(
      /^stopped; 1 rule ended with it\n0 of 0 from proxy since .*\nthe capture could not be read: EISDIR/,
    );
    expect(stopped.text).not.toContain('saved');
    expect(existsSync(join(dir, 'appdyno-network', 'unread.har'))).toBe(false);
    expect(proxySetting).toBe('none');
    expect(existsSync(String(folder))).toBe(false);
    expect(await viaProxy(port, 'http://api.test/login')).toHaveProperty('error');
    expect(captures.read(device.serial)).toBeUndefined();
    ctx.close();
  });

  it('lists a request still under way at stop as in flight: the proxy ends once its log is read', async () => {
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'proxy' });
    await call('capture_network', {
      action: 'mock',
      rules: ['api.test/slow fail=timeout'],
    });
    const port = Number(proxySetting.split(':')[1]);
    const slow = viaProxy(port, 'http://api.test/slow');
    await vi.waitFor(async () =>
      expect((await call('capture_network', { action: 'read' })).text).toContain('in flight: 1'),
    );
    const stopped = await call('capture_network', { action: 'stop' });
    expect(stopped.text).toMatch(/\nin flight: 1 \(GET http:\/\/api\.test\/slow /);
    expect(stopped.text).not.toContain('closed the connection');
    await slow;
    ctx.close();
  });

  it('is refused where it cannot run or a device cannot be pointed at it', async () => {
    // a command line's process ends with its command, and a proxy in it would leave the device on nothing
    const cli = callerOf(server({ remember: join(dir, 'cli.json') }));
    expect(await refused(cli('capture_network', { action: 'start', via: 'proxy' }))).toMatch(
      /runs in the server's process, and a command line's ends with its command/,
    );
    expect(proxySetting).toBe('none');
    expect((await cli('capture_network', { action: 'paths' })).text).not.toContain("appdyno's own");
    const ctx = server();
    // strict reads the app's requests, and the proxy takes every app's
    expect(
      await refused(
        callerOf(ctx)('capture_network', { action: 'start', via: 'proxy', strict: true }),
      ),
    ).toMatch(/^strict goes by the probe: appdyno's proxy takes every app's requests/);
    expect((await callerOf(ctx)('capture_network', { action: 'paths' })).text).toMatch(
      /^proxy: .*Now: none\. With no proxy given, appdyno's own/m,
    );
    // appdyno's own is the proxy left out, never one named so
    await expect(
      callerOf(ctx)('capture_network', { action: 'start', via: 'proxy', proxy: 'appdyno' }),
    ).rejects.toMatchObject({
      message: 'proxy: host:port, not appdyno',
      hint: "leave proxy out for appdyno's own",
    });
    // a device that could not be asked is no device without a proxy
    const settings = device.settings;
    device.settings = { ...settings, get: () => Promise.reject(new Error('adb: device offline')) };
    await expect(
      callerOf(ctx)('capture_network', { action: 'start', via: 'proxy' }),
    ).rejects.toThrow('adb: device offline');
    device.settings = settings;
    device.settings.cannotSet = () => Promise.resolve("a simulator follows the Mac's proxy");
    expect(await refused(callerOf(ctx)('capture_network', { action: 'start', via: 'proxy' }))).toBe(
      "a simulator follows the Mac's proxy; the probe sees a simulator's app: via probe",
    );
    ctx.close();
  });

  it("listens for a device a person points at it only on the address the server's flag names", async () => {
    // an iPhone: its proxy is in its Wi-Fi settings, which this tool does not change
    device.settings.get = () =>
      Promise.reject(new DeviceError('UNSUPPORTED', "an iPhone's proxy is in its Wi-Fi settings"));
    const without = server();
    const no = await callerOf(without)('capture_network', { action: 'start', via: 'proxy' }).then(
      () => undefined,
      (e: unknown) => e as ToolError,
    );
    expect(no?.message).toBe("an iPhone's proxy is in its Wi-Fi settings");
    expect(no?.hint).toBe(PAIR_HINT);
    // paths says the same way, not the refusal alone
    expect((await callerOf(without)('capture_network', { action: 'paths' })).text).toBe(
      `proxy: no: an iPhone's proxy is in its Wi-Fi settings; ${String(no?.hint)}`,
    );
    without.close();
    // reached on that address, as a phone on this Mac's network would reach it
    const asked = (port: string | undefined) =>
      new Promise<number | undefined>((resolve) => {
        const r = request({
          host: '::1',
          port: Number(port),
          path: 'http://phone.test/',
          headers: { Host: 'phone.test' },
        });
        r.on('response', (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        r.on('error', () => resolve(undefined));
        r.end();
      });
    // by the one device a person named there, and by no other that can reach it
    for (const [client, status] of [
      ['::1', 204],
      ['::2', undefined],
    ] as const) {
      const ctx = server(undefined, '::1', client);
      const call = callerOf(ctx);
      const started = await call('capture_network', { action: 'start', via: 'proxy' });
      const port = /\[::1\]:(\d+): set this device's Wi-Fi proxy to it, which appdyno cannot/.exec(
        started.text,
      )?.[1];
      expect(port).toBeDefined();
      await call('capture_network', { action: 'mock', rules: ['phone.test status=204'] });
      expect(await asked(port), client).toBe(status);
      await call('capture_network', { action: 'stop' });
      ctx.close();
    }
  });

  it('keeps one port and one CA for a device a person points at it, and gives the CA at its address to open there', async () => {
    const asked: (string | undefined)[] = [];
    device.settings = {
      ...device.settings,
      get: () =>
        Promise.reject(
          new DeviceError('UNSUPPORTED', "an iPhone's proxy is in its Wi-Fi settings"),
        ),
      certificates: {
        cannot: (_file: string, url?: string) => {
          asked.push(url);
          return Promise.resolve(`a person trusts it from ${String(url)}`);
        },
        trusts: () => Promise.resolve(false),
        add: () => Promise.resolve(undefined),
        remove: () => Promise.resolve(),
      },
    };
    const ctx = server(undefined, '::1', '::1');
    const call = callerOf(ctx);
    const portOf = (t: string) => /\[::1\]:(\d+): set this device's Wi-Fi proxy to it/.exec(t)?.[1];
    // a request for the CA by its path, as Safari asks a host, or through the proxy, as it asks with the proxy set
    const fetched = (port: string | undefined, path: string) =>
      new Promise<{ status?: number; type?: string; body: string }>((resolve) => {
        const r = request({ host: '::1', port: Number(port), path, agent: false });
        r.on('response', (res) => {
          let body = '';
          res.on('data', (b: Buffer) => (body += String(b)));
          res.on('end', () =>
            resolve({ status: res.statusCode, type: res.headers['content-type'], body }),
          );
        });
        r.on('error', () => resolve({ body: '' }));
        r.end();
      });
    const first = await call('capture_network', { action: 'start', via: 'proxy' });
    const port = portOf(first.text);
    const url = `http://[::1]:${String(port)}/appdyno-ca.crt`;
    expect(first.text).toContain(`the CA appdyno keeps for this device, appdyno – `);
    expect(first.text).toContain(`which a person installs once from ${url} `);
    const held = must(captures.read(device.serial)?.handle, 'the handle');
    expect(String(held.ca).startsWith(keptCaHome(device.serial))).toBe(true);
    // as an iPhone installs it, named for this Mac
    const profile = caProfile(readFileSync(String(held.ca), 'utf8'), await macName());
    for (const path of ['/appdyno-ca.crt', url])
      expect(await fetched(port, path), path).toEqual({
        status: 200,
        type: PROFILE_TYPE,
        body: profile,
      });
    // the steps a person takes there, by that address
    expect(await refused(call('set_device', { name: 'certificate', value: 'appdyno' }))).toBe(
      `a person trusts it from ${url}`,
    );
    expect(asked).toEqual([url]);
    await call('capture_network', { action: 'stop' });
    // the next capture at once: the same port, which the last one has just let go of, and the same CA
    const second = await call('capture_network', { action: 'start', via: 'proxy' });
    expect(portOf(second.text)).toBe(port);
    expect(captures.read(device.serial)?.handle?.caName).toBe(held.caName);
    expect((await fetched(port, '/appdyno-ca.crt')).body).toBe(profile);
    await call('capture_network', { action: 'stop' });
    ctx.close();
  });

  it('keeps the port of each device a person points at it, whichever captured last', async () => {
    const start = (kept: string) =>
      startOwnProxy({ bodies: false, address: '::1', emulator: false, kept });
    const stopped = (h: Awaited<ReturnType<typeof start>>) => {
      closeOwnProxy(h);
      rmSync(String(h.dir), { recursive: true, force: true });
    };
    const [one, other] = [await start('phone-1'), await start('phone-2')];
    try {
      expect(other.port).not.toBe(one.port);
      stopped(one);
      // what the person typed into the first phone's Wi-Fi settings, asked for after the second one's capture
      const again = await start('phone-1');
      expect(again.port).toBe(one.port);
      stopped(again);
    } finally {
      stopped(one);
      stopped(other);
    }
  });
});
