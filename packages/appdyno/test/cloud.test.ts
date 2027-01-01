import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { goalText } from '@appdyno/hub';
import { DEFAULT_POLICY, opsFor, secretsOf, ServerContext, type Policy } from '@appdyno/ops';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { CLOUD_KEYS, FakeCloud } from '@appdyno/testing/fake-cloud.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFile, CLOUD_ENV, fakeServices, IPHONE, PIXEL } from './fake-services.js';

let fake: FakeCloud;
let contexts: ServerContext[];
beforeEach(async () => {
  fake = await FakeCloud.start();
  contexts = [];
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-cloud-')));
});
afterEach(async () => {
  for (const ctx of contexts) {
    await ctx.end();
    ctx.close();
  }
  await fake.stop();
  vi.unstubAllEnvs();
});

/** One phone on this machine's cable, beside the services. */
const cable: DeviceProvider = {
  list: () => Promise.resolve([{ serial: 'emulator-5554', state: 'device', ready: true }]),
  handles: (serial) => serial === 'emulator-5554',
  open: (serial) => new FakeDevice(serial),
};

const server = (policy: Partial<Policy> = { allowCloud: true }, device?: string) => {
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, secrets: secretsOf(CLOUD_ENV), writeDirs: [tmpdir()], ...policy },
    [cable, fakeServices(fake.url)],
    { claims: { share: false }, tool: 'appdyno mcp', ...(device && { device }) },
  );
  contexts.push(ctx);
  return { ctx, call: opCaller(checkedOps(ctx)) };
};

describe('a device service in the tools', () => {
  it('is used only where a person allowed it, and said so', async () => {
    const { call } = server({});
    for (const refused of [
      await call('use_device', { device: PIXEL }),
      await call('read_screen', { device: PIXEL }),
    ]) {
      expect(refused).toMatchObject({ error: true, data: { code: 'POLICY_DENIED' } });
      expect(refused.text).toContain('--allow-cloud');
    }
    expect(fake.requests).toEqual([]);
  });

  it('is the phone a server was started with, though none is listed before its use', async () => {
    expect(await server(undefined, PIXEL).ctx.defaultSerial()).toBe(PIXEL);
  });

  it('lists what is offered only when asked, and the device in use', async () => {
    const { call } = server();
    expect((await call('list_devices')).text).not.toContain('browserstack');
    expect(fake.requests).toEqual([]);
    const offered = await call('list_devices', { cloud: 'pixel android' });
    expect(offered.text).toContain(PIXEL);
    expect(offered.text).toContain('testmu:Pixel 9-16');
    expect(offered.text).not.toContain('Galaxy');
    expect((await call('list_devices', { cloud: 'nokia' })).text).toContain('none');
    // it is never the device of a call that names none
    await call('manage_app', { action: 'install', path: buildFile('shop.apk'), device: PIXEL });
    expect((await call('list_devices')).text).toContain(PIXEL);
    expect((await call('list_devices', { selected: true })).text).toContain('emulator-5554');
  });

  it("begins no goal of measures there, and takes no other phone's run for one of its own", async () => {
    const { ctx, call } = server();
    const path = buildFile('shop.ipa');
    await call('manage_app', { action: 'install', path, device: IPHONE });
    const ask = { device: IPHONE, app: 'com.example.shop' };
    await expect(goalText(ctx, 'check_slowdown', { ...ask, measure: 'scroll' })).rejects.toThrow(
      "check_slowdown is not for this phone: TestMu gives a phone's touches",
    );
    const steps = await goalText(ctx, 'reproduce_bug', ask);
    expect(steps).toContain('driving the app: supported, not yet run on a phone of TestMu');
    expect(steps).toContain('the flight recorder: not on a phone of TestMu');
    expect(steps).not.toContain('an iPhone');
  });

  it('costs nothing until a build is installed, says what it costs then, and drives the app', async () => {
    const { call, ctx } = server();
    const chosen = await call('use_device', { device: PIXEL, app: 'com.example.shop' });
    expect(chosen.text).toMatch(/Google Pixel 9, Android 16\.0.*no session.*manage_app install/s);
    expect(fake.requests).toEqual([]);
    const early = await call('read_screen');
    expect(early).toMatchObject({ error: true, data: { code: 'DEVICE_GONE' } });

    const installed = await call('manage_app', {
      action: 'install',
      path: buildFile('shop.apk'),
    });
    expect(installed.text).toMatch(
      /sessions\/s1.*bills this session by the minute.*4 minutes without a call/s,
    );
    expect((await call('read_screen')).text).toContain('Sign in');
    const tapped = await call('tap_screen', { selector: { id: 'sign_in' } });
    expect(tapped.error).toBe(false);
    expect((await call('read_screen')).text).toContain('Welcome');

    const picture = await opsFor(ctx).take_screenshot?.handler({});
    expect(picture?.blocks.find((b) => b.type === 'image')).toMatchObject({
      mimeType: 'image/png',
    });

    const given = await call('manage_simulator', { action: 'shutdown', device: PIXEL });
    expect(given.text).toMatch(/given back.*nothing is billed/);
    expect(fake.open).toEqual([]);
  });

  it('ends every billed session at once, before a device here is waited for', async () => {
    const { ctx, call } = server();
    await call('use_device', { device: 'emulator-5554' });
    const slow = { leaves: true, leave: () => new Promise((r) => setTimeout(r, 1_500)) };
    Object.assign((await ctx.session()).device, slow);
    for (const device of [PIXEL, 'browserstack:Samsung Galaxy S25-15.0'])
      await call('manage_app', { action: 'install', path: buildFile('shop.apk'), device });
    expect(fake.open).toHaveLength(2);
    const ends = ctx.end();
    await vi.waitFor(() => expect(fake.open).toEqual([]), { timeout: 1_000 });
    await ends;
  });

  it('turns the screen and leaves nothing to put back once the device was given back', async () => {
    const { call } = server();
    await call('use_device', { device: PIXEL });
    await call('manage_app', { action: 'install', path: buildFile('shop.apk') });
    const turned = await call('set_device', { name: 'orientation', value: 'landscape_left' });
    expect(turned.error).toBe(false);
    await call('manage_simulator', { action: 'shutdown', device: PIXEL });
    await call('use_device', { device: PIXEL });
    const restored = await call('set_device', { name: 'restore' });
    expect(restored).toMatchObject({ error: false });
    expect(restored.text).not.toMatch(/could not/);
  });

  it('refuses what such a phone lacks in the words every device has for it', async () => {
    const { call } = server();
    await call('use_device', { device: PIXEL, app: 'com.example.shop' });
    await call('manage_app', { action: 'install', path: buildFile('shop.apk') });
    for (const [name, args] of [
      ['set_device', { name: 'dark_mode', value: 'on' }],
      ['read_logs', {}],
      ['capture_network', { action: 'start', via: 'proxy' }],
      ['capture_network', { action: 'start', via: 'probe' }],
      ['show_mirror', { action: 'open' }],
      ['record_session', { kind: 'flight', action: 'start' }],
      ['debug_app', { action: 'stacks' }],
    ] as const) {
      const r = await call(name, args);
      expect([name, r.text.split(':')[0]]).toEqual([name, 'UNSUPPORTED']);
      // none sends the reader to another way that is not there either
      expect(r.text).not.toMatch(
        /use proxy|signed runner|appdyno mirror|read_logs|measure_performance/,
      );
    }
  });

  it('never says a key or a user name, whatever the service repeats', async () => {
    const { call } = server();
    await call('use_device', { device: PIXEL });
    fake.trouble.start = `no plan for ${CLOUD_KEYS.user} (${CLOUD_KEYS.key})`;
    const r = await call('manage_app', { action: 'install', path: buildFile('shop.apk') });
    expect(r.error).toBe(true);
    expect(r.text).not.toMatch(new RegExp(`${CLOUD_KEYS.user}|${CLOUD_KEYS.key}`));
    // every name a service's documentation has for its keys is a secret of this tool's
    expect(secretsOf(CLOUD_ENV).sort()).toEqual([CLOUD_KEYS.user, CLOUD_KEYS.key].sort());
  });

  it('gives the device back as the server ends', async () => {
    const { ctx, call } = server();
    await call('use_device', { device: PIXEL });
    await call('manage_app', { action: 'install', path: buildFile('shop.apk') });
    expect(fake.open).toHaveLength(1);
    // no other process has the session to end: it is ended here, not handed off
    expect(ctx.leftBehind()).toEqual([]);
    expect(await ctx.end()).toEqual([]);
    expect(fake.sessions.get('s1')?.ended).toBe('deleted');
  });
});
