import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  captureFolder,
  folderDetail,
  readCaptured,
  startOf,
  unreadLog,
  writeControl,
  type DeviceProvider,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerOf } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, ServerContext, ToolError } from '../../src/index.js';
import { captures } from '../../src/network-capture.js';
import { requestsFrom } from '../../src/network-check.js';
import { origin, viaProxy } from './proxy-net.js';

/**
 * An Android device's probe as the operations see it: it takes appdyno's proxy at its start, reads its folder as the
 * device's does, and at stop takes back first and says a log it could not read after.
 */
function probeOnProxy(fail?: Error, stopFails?: Error) {
  const started: (NetworkHandle | undefined)[] = [];
  const stopped: NetworkHandle[] = [];
  const read = (h: NetworkHandle) => readCaptured(h);
  const network: NetworkSource = {
    probesThroughProxy: true,
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the app in its process' }]),
    start: (_via, app, _bodies, proxy) => {
      started.push(proxy);
      if (fail) return Promise.reject(fail);
      return Promise.resolve({ ...proxy, via: 'probe', app: String(app) });
    },
    read,
    stop: async (h) => {
      stopped.push(h);
      if (stopFails) throw stopFails;
      const answer = await read(h).catch(unreadLog);
      rmSync(String(h.dir), { recursive: true, force: true });
      return answer;
    },
    control: (h, c) => writeControl(String(h.dir), c),
    detail: folderDetail,
  };
  return { network, started, stopped };
}

describe("an Android probe through appdyno's proxy", () => {
  let dir: string;
  let device: FakeDevice;
  let web: Awaited<ReturnType<typeof origin>>;
  const provider = (): DeviceProvider => ({
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  });
  const server = (storage?: { remember: string }) =>
    new ServerContext({ ...DEFAULT_POLICY, secrets: ['s3cr3t'] }, [provider()], {
      app: 'dev.app',
      ...(storage && { storage }),
    });
  beforeEach(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-probe-proxy-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    device = new FakeDevice();
    web = await origin();
  });
  afterEach(() => {
    web.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('goes, with no app named or selected, into the one in front, and never into the home screen', async () => {
    const none = () => new ServerContext({ ...DEFAULT_POLICY }, [provider()], {});
    Object.assign(device, { network: probeOnProxy().network });
    const call = callerOf(none());
    expect((await call('capture_network', { action: 'start', via: 'probe' })).text).toContain(
      'capturing by probe: dev.app was restarted with it\nbodies are not kept: stop, then appdyno capture-network start --bodies, to read them or to use has, path, shape and diff\nforeground: dev.app\n',
    );
    await call('capture_network', { action: 'stop' });
    // a launcher in front is no app to restart with the probe
    class AtHome extends FakeDevice {
      override current() {
        const t = super.current();
        t.windows = t.windows.map((w) => ({ ...w, pkg: 'com.google.android.apps.nexuslauncher' }));
        return t;
      }
    }
    device = Object.assign(new AtHome(), { network: probeOnProxy().network });
    await expect(
      callerOf(none())('capture_network', { action: 'start', via: 'probe' }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'the probe goes into one app, and none is named, selected or in front: give app',
    });
  });

  it('starts the proxy for the probe, gives the device its port and CA, rules what passes, and ends it at stop', async () => {
    const probe = probeOnProxy();
    Object.assign(device, { network: probe.network });
    const ctx = server();
    const call = callerOf(ctx);
    const started = await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    expect(started.text).toMatch(
      /^capturing by probe: dev\.app was restarted with it\nforeground: dev\.app\n/,
    );
    const given = probe.started[0] ?? {};
    expect(given).toMatchObject({ via: 'proxy', port: expect.any(Number) as number });
    expect(readFileSync(String(given.ca), 'utf8')).toMatch(/^-----BEGIN CERTIFICATE-----/);
    expect(captures.read(device.serial)).toMatchObject({ via: 'probe', bodies: true });
    // the device's own proxy is not the probe's to change
    expect(await device.settings.get('proxy')).toBe('none');
    await call('capture_network', {
      action: 'mock',
      rules: ['api.test/gone fail=dns', `api.test to=127.0.0.1:${web.http}`],
    });
    const port = Number(given.port);
    expect(await viaProxy(port, 'http://api.test/login?token=abc123')).toMatchObject({
      status: 200,
    });
    expect(await viaProxy(port, 'http://api.test/gone')).toMatchObject({ status: 502 });
    const list = await call('capture_network', { action: 'read' });
    expect(list.text).toMatch(/GET \/login\?token 200 .*\[sent to 127\.0\.0\.1:\d+\]/);
    expect(list.text).toContain('[failed by a rule]');
    expect(list.text).not.toContain('abc123');
    // strict reads the probe's requests, which are the app's alone
    expect((await call('capture_network', { action: 'mock', strict: true })).text).toMatch(
      /^strict on: /,
    );
    await call('capture_network', { action: 'stop' });
    expect(probe.stopped).toHaveLength(1);
    expect(existsSync(String(given.dir))).toBe(false);
    expect(await viaProxy(port, 'http://api.test/login')).toHaveProperty('error');
    ctx.close();
  });

  it("gives a simulator's probe appdyno's proxy beside it, from a server, numbering its requests past the probe's", async () => {
    const probe = probeOnProxy();
    Object.assign(device, {
      network: {
        ...probe.network,
        probesThroughProxy: false,
        proxyBeside: () => Promise.resolve(true),
      },
    });
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const given = probe.started[0] ?? {};
    expect(given).toMatchObject({ via: 'proxy', port: expect.any(Number) as number });
    await call('capture_network', { action: 'mock', rules: [`api.test to=127.0.0.1:${web.http}`] });
    expect(await viaProxy(Number(given.port), 'http://api.test/nw')).toMatchObject({ status: 200 });
    // one log for the probe and the proxy: the proxy's numbers are past any the probe gives
    expect(readFileSync(String(given.log), 'utf8')).toMatch(/^\{"begin":1000001,/m);
    expect((await call('capture_network', { action: 'read' })).text).toMatch(/GET \/nw 200 /);
    await call('capture_network', { action: 'stop' });
    expect(existsSync(String(given.dir))).toBe(false);
    ctx.close();
  });

  it('fails strict, a check and request steps on a log it cannot read, and stop takes back the probe and the proxy first', async () => {
    const probe = probeOnProxy();
    Object.assign(device, { network: probe.network });
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', strict: true });
    await call('capture_network', { action: 'mock', rules: [`api.test to=127.0.0.1:${web.http}`] });
    const given = probe.started[0] ?? {};
    const port = Number(given.port);
    await viaProxy(port, 'http://api.test/login');
    // a log that cannot be read, as a disk that refuses it: never a list of none that failed
    rmSync(String(given.log));
    mkdirSync(String(given.log));
    const refusal = (p: Promise<unknown>) =>
      p.then(
        () => undefined,
        (e: unknown) => e as ToolError,
      );
    const tapped = await refusal(call('tap_screen', { x: 5, y: 5 }));
    expect(tapped?.code).toBe('CHECK_FAILED');
    expect(tapped?.message).toMatch(/\nnetwork strict: the capture could not be read: EISDIR/);
    const check = await refusal(call('capture_network', { action: 'check', contains: '/login' }));
    expect(check?.message).toMatch(/EISDIR/);
    await expect(requestsFrom(await ctx.session())).rejects.toThrow(
      /cannot tell this run's requests from earlier ones: EISDIR/,
    );
    const stop = await refusal(call('capture_network', { action: 'stop' }));
    expect(stop?.code).toBe('CHECK_FAILED');
    // what ended with it first, then why its list could not be read
    expect(stop?.message).toMatch(
      /^stopped; 1 rule ended with it\nstopped the capture by probe, and took back what it set\nnetwork strict: the capture could not be read: EISDIR/,
    );
    expect(probe.stopped).toHaveLength(1);
    expect(existsSync(String(given.dir))).toBe(false);
    expect(await viaProxy(port, 'http://api.test/login')).toHaveProperty('error');
    expect(captures.read(device.serial)).toBeUndefined();
    ctx.close();
  });

  it("ends the probe's proxy where the device's own stop fails", async () => {
    const probe = probeOnProxy(undefined, new Error('adb: device offline'));
    Object.assign(device, { network: probe.network });
    const ctx = server();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe' });
    const port = Number(probe.started[0]?.port);
    await expect(call('capture_network', { action: 'stop' })).rejects.toThrow(
      'adb: device offline',
    );
    expect(await viaProxy(port, 'http://api.test/')).toHaveProperty('error');
    expect(captures.read(device.serial)).toBeUndefined();
    ctx.close();
  });

  it('is refused from a command line before anything starts, and a device that fails its start ends the proxy', async () => {
    const probe = probeOnProxy();
    Object.assign(device, { network: probe.network });
    const cli = callerOf(server({ remember: join(dir, 'cli.json') }));
    const refused = await cli('capture_network', { action: 'start', via: 'probe' }).then(
      () => undefined,
      (e: unknown) => e as ToolError,
    );
    expect(refused).toBeInstanceOf(ToolError);
    expect(refused?.message).toMatch(/appdyno's proxy, which runs in the server's process/);
    expect(probe.started).toEqual([]);
    expect((await cli('capture_network', { action: 'paths' })).text).toMatch(
      /^probe: no: the probe sends the app's requests to appdyno's proxy, which runs in the server's process/m,
    );
    const broken = probeOnProxy(new Error('not a debuggable build'));
    Object.assign(device, { network: broken.network });
    const ctx = server();
    await expect(
      callerOf(ctx)('capture_network', { action: 'start', via: 'probe' }),
    ).rejects.toThrow('not a debuggable build');
    const given = broken.started[0] ?? {};
    expect(existsSync(String(given.dir))).toBe(false);
    expect(await viaProxy(Number(given.port), 'http://api.test/')).toHaveProperty('error');
    expect(captures.read(device.serial)).toBeUndefined();
    ctx.close();
  });

  it('takes back a probe a server that died left on the device, by its handle alone, as the next session starts', async () => {
    const probe = probeOnProxy();
    Object.assign(device, { network: probe.network });
    // a server killed outright: its process is gone, and so is the proxy it ran
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    const pid = Number(child.pid);
    const started = startOf(pid);
    child.kill('SIGKILL');
    await new Promise((r) => child.once('exit', r));
    const dead = { pid, started, tool: 'a server', since: '2026-11-18T00:00:00Z' };
    const { dir: folder, log } = captureFolder();
    const handle = {
      via: 'probe',
      dir: folder,
      log,
      port: 40123,
      ca: '/gone/ca.pem',
      app: 'dev.app',
    };
    captures.write(device.serial, { via: 'probe', since: 1, handle, owner: dead });
    const ctx = server();
    const used = await callerOf(ctx)('use_device', { device: device.serial });
    expect(used.text).toContain('network capture stopped');
    expect(probe.stopped).toEqual([handle]);
    expect(captures.read(device.serial)).toBeUndefined();
    expect(existsSync(folder)).toBe(false);
    ctx.close();
  });

  it("starts the probe for a rule where no capture runs, and a session's end takes it back", async () => {
    const probe = probeOnProxy();
    Object.assign(device, { network: probe.network });
    const ctx = server();
    const set = await callerOf(ctx)('capture_network', {
      action: 'mock',
      rules: ['api.test status=204'],
    });
    expect(set.text).toMatch(/^started a capture by the probe: dev\.app was restarted with it/);
    const port = Number(probe.started[0]?.port);
    expect(await viaProxy(port, 'http://api.test/')).toMatchObject({ status: 204 });
    await ctx.end();
    expect(probe.stopped).toHaveLength(1);
    expect(captures.read(device.serial)).toBeUndefined();
    expect(await viaProxy(port, 'http://api.test/')).toHaveProperty('error');
    ctx.close();
  });
});
