import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { caName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { captures, pairedNow } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { nextSerial, setup } from './window-setup.js';

// this Mac's network, as the card reads it: the loopback stands for it, so that nothing here listens beyond this Mac
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  networkInterfaces: () => ({
    en0: [
      {
        address: '127.0.0.1',
        netmask: '255.0.0.0',
        family: 'IPv4',
        mac: '00:00:00:00:00:00',
        internal: false,
        cidr: '127.0.0.1/8',
      },
    ],
  }),
}));

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-phone-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

type Card = {
  on: boolean;
  addresses: string[];
  address?: string;
  port?: number;
  url?: string;
  paired?: string;
};

/** The Network pane of a window on an iPhone, or on an emulator where `android`. */
function pane(android = false) {
  const device = new FakeDevice(nextSerial());
  // an iPhone is a device whose proxy this tool has no switch for
  if (!android) {
    device.virtual = false;
    device.settings = {
      get: () =>
        Promise.reject(
          new DeviceError('UNSUPPORTED', "an iPhone's proxy is in its Wi-Fi settings"),
        ),
      set: () => Promise.resolve(undefined),
    };
  }
  Object.assign(device, {
    network: {
      paths: () => Promise.resolve([{ via: 'trace', sees: 'by a trace' }]),
      start: (via: string) => Promise.resolve({ via }),
    },
  });
  const t = setup(device);
  const said: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const network = windowNetwork(
    device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    sends.call,
    { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder },
  );
  const told = (has: string) => said.filter((m) => m.op === 'network' && has in m).at(-1) ?? {};
  const card = () => told('phone').phone as Card | undefined;
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  return { device, network, said, told, card, control };
}

/** A GET from this Mac, as the phone's camera opens the QR's address. */
const fetched = (url: string) =>
  new Promise<number | undefined>((resolve) => {
    const r = request(url, { agent: false }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    r.on('error', () => resolve(undefined));
    r.end();
  });

const listens = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = connect({ host: '127.0.0.1', port });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });

/** A first turn on makes the device's CA in a new folder by two openssl runs: over a second on a busy runner. */
const MADE_MS = 15_000;

describe("the Network pane's iPhone over Wi-Fi card", () => {
  it('stays off until a person turns it on, pairs the phone that opens its QR, and offers its proxy then', async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.card()).toEqual({ on: false, addresses: ['127.0.0.1'] });
    expect(p.told('ways').ways).toEqual(['trace']);
    expect(p.told('ways').needs).toContain('requests show here over Wi-Fi');
    expect(pairedNow(p.device.serial)).toBeUndefined();
    p.control({ name: 'networkPhone', act: 'on' });
    await expect.poll(() => p.card()?.on, { timeout: MADE_MS }).toBe(true);
    const on = p.card() as Card & { profile: string; ca: string };
    expect(on.address).toBe('127.0.0.1');
    expect(on.profile).toMatch(/^appdyno – /);
    // the same, but for a Mac whose name is longer than a certificate has room for
    expect(on.ca).toBe(caName(on.profile.replace('appdyno – ', '')));
    expect(on.url).toMatch(
      new RegExp(`^http://127\\.0\\.0\\.1:${String(on.port)}/appdyno-ca\\.crt\\?k=[\\w-]{22}$`),
    );
    expect(await listens(Number(on.port))).toBe(true);
    // a code not its own pairs nothing
    expect(await fetched(String(on.url).replace(/k=.*/, 'k=wrong'))).toBe(403);
    expect(pairedNow(p.device.serial)).toBeUndefined();
    expect(await fetched(String(on.url))).toBe(200);
    await expect.poll(() => p.card()?.paired).toBe('127.0.0.1');
    expect(p.card()?.url).toBeUndefined();
    expect(pairedNow(p.device.serial)).toEqual({
      client: '127.0.0.1',
      address: '127.0.0.1',
      port: on.port,
    });
    // a phone set to this Mac's proxy has no network while none runs: a capture begins as it is paired, bodies kept
    await expect.poll(() => captures.read(p.device.serial)?.via).toBe('proxy');
    expect(captures.read(p.device.serial)?.bodies).toBe(true);
    await expect.poll(() => p.told('capturing').capturing).toBe('proxy');
    p.control({ name: 'networkStop' });
    await expect.poll(() => captures.read(p.device.serial)).toBeUndefined();
    // appdyno's own proxy is its first way now, and one a person stopped stays stopped
    await expect.poll(() => p.told('ways').ways).toEqual(['proxy', 'trace']);
    expect(p.told('ways').needs).toBeUndefined();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(captures.read(p.device.serial)).toBeUndefined();
    // let go: a new QR, and the proxy no longer one of its ways
    p.control({ name: 'networkPhone', act: 'unpair' });
    await expect.poll(() => p.card()?.paired).toBeUndefined();
    expect(p.card()?.url).toMatch(/k=[\w-]{22}$/);
    await expect.poll(() => p.told('ways').ways).toEqual(['trace']);
    // off: nothing listens, and the port stays for the phone's next time
    p.control({ name: 'networkPhone', act: 'off' });
    await expect.poll(() => p.card()?.on).toBe(false);
    expect(p.card()?.port).toBe(on.port);
    expect(await listens(Number(on.port))).toBe(false);
    p.control({ name: 'networkPhone', act: 'on' });
    await expect.poll(() => p.card()?.on).toBe(true);
    expect(p.card()?.port).toBe(on.port);
    // the window goes, and the card with it
    await p.network.end();
    expect(await listens(Number(on.port))).toBe(false);
    expect(pairedNow(p.device.serial)).toBeUndefined();
  });

  it('pairs for as long as it is on: turned on again, the port is the same and the phone scans anew', async () => {
    const first = pane();
    first.control({ name: 'networkPhone', act: 'on' });
    await expect.poll(() => first.card()?.url, { timeout: MADE_MS }).toBeDefined();
    const { port, url } = first.card() ?? {};
    expect(await fetched(String(url))).toBe(200);
    await expect.poll(() => first.card()?.paired).toBe('127.0.0.1');
    // a new QR while paired, for a phone whose address changed
    first.control({ name: 'networkPhone', act: 'fresh' });
    await expect.poll(() => first.card()?.url).toMatch(/k=[\w-]{22}$/);
    first.control({ name: 'networkPhone', act: 'off' });
    await expect.poll(() => first.card()?.on).toBe(false);
    first.control({ name: 'networkPhone', act: 'on' });
    await expect.poll(() => first.card()?.on).toBe(true);
    expect(first.card()).toMatchObject({ port });
    expect(first.card()?.paired).toBeUndefined();
    expect(first.card()?.url).not.toBe(url);
    expect(await fetched(String(url).replace(/\?.*/, ''))).toBe(403);
    await first.network.end();
  });

  it('begins no capture over one that runs, and keeps no bodies where a person wants none kept', async () => {
    const p = pane();
    p.control({ name: 'networkPhone', act: 'on', bodies: false });
    await expect.poll(() => p.card()?.url, { timeout: MADE_MS }).toBeDefined();
    p.control({ name: 'networkStart', via: 'trace' });
    await expect.poll(() => captures.read(p.device.serial)?.via).toBe('trace');
    expect(await fetched(String(p.card()?.url))).toBe(200);
    await expect.poll(() => p.card()?.paired).toBe('127.0.0.1');
    await new Promise((r) => setTimeout(r, 100));
    expect(captures.read(p.device.serial)?.via).toBe('trace');
    p.control({ name: 'networkStop' });
    await expect.poll(() => captures.read(p.device.serial)).toBeUndefined();
    p.control({ name: 'networkPhone', act: 'unpair' });
    await expect.poll(() => p.card()?.url).toMatch(/k=[\w-]{22}$/);
    expect(await fetched(String(p.card()?.url))).toBe(200);
    await expect.poll(() => captures.read(p.device.serial)?.via).toBe('proxy');
    expect(captures.read(p.device.serial)?.bodies).not.toBe(true);
    await p.network.end();
    expect(captures.read(p.device.serial)).toBeUndefined();
  });

  it('is no card of an Android device', async () => {
    const p = pane(true);
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.told('ways').ways).toBeDefined();
    p.control({ name: 'networkPhone', act: 'on' });
    await new Promise((r) => setTimeout(r, 100));
    expect(p.card()).toBeUndefined();
    await p.network.end();
  });
});
