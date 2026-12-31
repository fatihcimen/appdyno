import { mkdtempSync, realpathSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PROFILE_TYPE,
  startOf,
  thisOwner,
  type DeviceCertificates,
  type Owner,
  type WifiNow,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { linkedClient } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captures,
  conditions,
  DEFAULT_POLICY,
  phonePairing,
  ServerContext,
  type PhoneCard,
  type Policy,
} from '../../src/index.js';
import { onNetworkOf } from '../../src/network-lan.js';
import { PAIR_HINT, pairs } from '../../src/network-pair.js';
import { origin, viaProxy } from './proxy-net.js';

/** The loopback's IPv6 address stands for this Mac's on the phone's network, and for the phone's there. */
const HERE = '::1';
const lan = vi.hoisted(() => ({ address: '::1' as string | undefined }));
vi.mock('../../src/network-lan.js', async (actual) => ({
  ...(await actual<typeof import('../../src/network-lan.js')>()),
  onNetworkOf: () => lan.address,
  lanAddresses: () => Promise.resolve(['::1']),
}));

const NO_SETTING = "an iPhone's proxy is in its Wi-Fi settings";
/** A process that has ended: no pid this high runs, as macOS gives out no more than 99,999. */
const GONE: Owner = { pid: 2 ** 22 + 1, started: 'gone', tool: 'appdyno mcp', since: '' };
const UNKNOWN_PAGE = new DeviceError('UNSUPPORTED', 'Settings shows no network: its page has VPN');

const text = (r: unknown) =>
  (r as { content: { text?: string }[] }).content.map((c) => c.text).join('\n');

/** An iPhone whose Wi-Fi proxy and CAs a runner sets in its Settings, and what was done there, in turn. */
function phone(o: { serial?: string; proxy?: string; page?: Error } = {}) {
  const device = new FakeDevice(o.serial ?? `phone-${Math.random().toString(36).slice(2, 8)}`);
  device.virtual = false;
  const now: WifiNow = { network: 'Ev', address: HERE, mask: '', proxy: o.proxy ?? 'off' };
  const held = new Map<string, boolean>();
  const done: string[] = [];
  const at = { network: 'Ev', page: o.page };
  const walk = <T>(what: string, run: () => T) =>
    at.page ? Promise.reject(at.page) : Promise.resolve((done.push(what), run()));
  const certificates: DeviceCertificates = {
    inSettings: true,
    cannot: () => Promise.resolve(undefined),
    steps: (file, url) => `open ${url ?? file} on it`,
    installed: (sha) => Promise.resolve(held.has(sha)),
    trusts: (sha) => Promise.resolve(held.get(sha) === true),
    add: (_, sha) => walk('add', () => (held.set(sha, true), 'trusted in Settings')),
    remove: (sha) => Promise.resolve((done.push('remove'), void held.delete(sha))),
  };
  device.settings = {
    get: (name, app) => {
      if (name !== 'wifi_proxy') return Promise.reject(new DeviceError('UNSUPPORTED', NO_SETTING));
      if (app !== at.network)
        return Promise.reject(new DeviceError('UNSUPPORTED', `not on ${String(app)}`));
      return Promise.resolve(now.proxy);
    },
    set: (name, value, app) => {
      if (app !== at.network)
        return Promise.reject(new DeviceError('UNSUPPORTED', `not on ${String(app)}`));
      return walk(
        `${name} ${value.replace(/\d+$/, 'PORT')}`,
        () => ((now.proxy = value), undefined),
      );
    },
    inSettingsApp: (name) => name === 'wifi_proxy',
    wifi: () => walk('look', () => ({ ...now })),
    certificates,
  };
  return { device, now, held, done, at };
}
type Phone = ReturnType<typeof phone>;

async function server(
  p: Phone,
  { answer = 'accept', policy }: { answer?: 'accept' | 'decline'; policy?: Partial<Policy> } = {},
) {
  const ctx = new ServerContext({ ...DEFAULT_POLICY, asks: 'person', ...policy }, [
    {
      list: () => Promise.resolve([{ serial: p.device.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => p.device,
    },
  ]);
  const asked: string[] = [];
  const client = await linkedClient(ctx, undefined, (q) => (asked.push(q), answer));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    return { text: text(r), ...(r.structuredContent as { code?: string; hint?: string }) };
  };
  const net = (action: string, args = {}) => call('capture_network', { action, ...args });
  const start = () => net('start', { via: 'proxy' });
  return { ctx, call, net, start, asked };
}

const portOf = (p: Phone) => Number(/\]:(\d+)$/.exec(p.now.proxy)?.[1]);
const caAt = (port: number) =>
  new Promise<string | undefined>((resolve) => {
    const r = request({ host: HERE, port, path: '/appdyno-ca.crt', agent: false }, (res) => {
      res.resume();
      resolve(res.headers['content-type']);
    });
    r.on('error', () => resolve(undefined));
    r.end();
  });

describe('capture_network on an iPhone no card has paired', () => {
  beforeEach(() => {
    lan.address = HERE;
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-connect-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sets the phone's Wi-Fi proxy once a person said yes, its CA by the same yes, and takes both back at stop", async () => {
    const web = await origin();
    const p = phone({ proxy: '192.0.2.7:8080' });
    const s = await server(p);
    expect((await s.net('paths')).text).toMatch(
      /^proxy: With no proxy given, appdyno's own .*; start sets this phone's Wi-Fi proxy in its Settings once a person says yes, and stop puts it back$/m,
    );
    expect(p.done).toEqual([]);
    const started = await s.start();
    const at = p.now.proxy;
    expect(at).toMatch(/^\[::1\]:\d+$/);
    expect(started.text).toMatch(
      /^this phone's Wi-Fi proxy on Ev is \[::1\]:\d+, 192\.0\.2\.7:8080 before, put back at stop\. HTTPS is read whole where the app trusts the CA appdyno keeps for it, appdyno – .+, which set_device certificate appdyno puts on the phone by the same yes; else /,
    );
    expect(started.text.length).toBeLessThan(460);
    expect(s.asked).toHaveLength(1);
    expect(s.asked[0]).toMatch(
      /^Send all of its traffic through this Mac, and install the certificate appdyno – .+ on Fake Phone \(phone-\w+\)\? While they are there, what every app on it sends can be read and changed on this Mac, HTTPS too; both are taken off when the capture stops or the session ends\.$/,
    );
    // the CA is given as the phone installs it, and what the phone sends is read
    expect(await caAt(portOf(p))).toBe(PROFILE_TYPE);
    await s.net('mock', { rules: [`api.test to=127.0.0.1:${String(web.http)}`] });
    expect(await viaProxy(portOf(p), 'http://api.test/login')).toMatchObject({ status: 200 });
    expect((await s.net('read')).text).toContain('/login 200');
    const cert = await s.call('set_device', { name: 'certificate', value: 'appdyno' });
    expect(cert.text).toMatch(
      /is trusted; trusted in Settings; taken off as the capture stops, or this session ends$/,
    );
    expect(s.asked).toHaveLength(1);
    expect([...p.held.values()]).toEqual([true]);

    p.done.length = 0;
    // the phone's own setting first, while its requests still go on: a walk in Settings takes some seconds
    let listened: string | undefined;
    const set = p.device.settings.set.bind(p.device.settings);
    const port = portOf(p);
    p.device.settings.set = async (...args) => {
      listened = await caAt(port);
      return set(...args);
    };
    await s.net('stop');
    expect(listened).toBe(PROFILE_TYPE);
    expect(p.done).toEqual(['wifi_proxy 192.0.2.7:PORT', 'remove']);
    expect([p.now.proxy, p.held.size]).toEqual(['192.0.2.7:8080', 0]);
    expect(conditions.read(p.device.serial)).toBeUndefined();
    expect(captures.read(p.device.serial)).toBeUndefined();
    // the yes was for that capture: the next asks anew
    await s.start();
    expect(s.asked).toHaveLength(2);
    await s.net('stop');
    web.close();
  });

  it('changes nothing, nor looks in Settings, without a yes or where this server may not', async () => {
    const no = phone();
    const refused = await (await server(no, { answer: 'decline' })).start();
    expect(refused.code).toBe('PERMISSION_REQUIRED');
    expect(refused.hint).toContain(PAIR_HINT);
    expect([no.done, no.now.proxy]).toEqual([[], 'off']);
    for (const policy of [{ locked: true }, { allowHome: false }, { apps: ['dev.app'] }]) {
      const p = phone();
      const s = await server(p, { policy });
      const r = await s.start();
      expect(r.code).toBe('POLICY_DENIED');
      expect(r.hint).toContain(PAIR_HINT);
      expect((await s.net('paths')).text).toContain('proxy: no: ');
      expect([s.asked, p.done, p.now.proxy]).toEqual([[], [], 'off']);
      expect(captures.read(p.device.serial)).toBeUndefined();
    }
  });

  it('refuses a phone on another network than any of this Mac, with nothing set', async () => {
    lan.address = undefined;
    const p = phone();
    const r = await (await server(p)).start();
    expect(r.code).toBe('UNSUPPORTED');
    expect(r.text).toContain(
      'the phone is on the Wi-Fi Ev at ::1, and this Mac has no address there',
    );
    expect(p.done).toEqual(['look']);
  });

  it('tells the Mac app’s card who connects the phone and how far it is, until it is over', async () => {
    const p = phone();
    const s = await server(p);
    const cards: PhoneCard[] = [];
    const card = phonePairing(p.device.serial, (c) => cards.push(c));
    await card.show();
    expect(cards.at(-1)).toEqual({ on: false, addresses: [HERE] });
    const shows = (want: Partial<PhoneCard>) =>
      vi.waitFor(() => expect(cards.at(-1)).toMatchObject(want), { timeout: 5_000 });
    await s.start();
    await shows({ on: false, by: 'test', proxied: true });
    expect(cards.at(-1)).not.toHaveProperty('trusted');
    await s.call('set_device', { name: 'certificate', value: 'appdyno' });
    await shows({ by: 'test', proxied: true, installed: true, trusted: true });
    await s.net('stop');
    await vi.waitFor(() => expect(cards.at(-1)).toEqual({ on: false, addresses: [HERE] }), {
      timeout: 5_000,
    });
    await card.end();
  });

  it('gives the server, the port and an address that pairs, where Settings shows another page than the one known', async () => {
    const p = phone({ page: UNKNOWN_PAGE });
    const s = await server(p);
    const r = await s.start();
    expect(r.code).toBe('UNSUPPORTED');
    expect(r.text).toContain(UNKNOWN_PAGE.message);
    const [, url = '', port] =
      /open_link (http:\/\/\[::1\]:\d+\/appdyno-ca\.crt\?k=\S+) .* Server ::1, Port (\d+), Save/.exec(
        r.hint ?? '',
      ) ?? [];
    expect(url).not.toBe('');
    expect(s.asked).toHaveLength(1);
    expect(captures.read(p.device.serial)).toBeUndefined();
    // the phone opens it: it is paired, and the capture starts by itself, once
    const type = await fetch(url).then((x) => x.headers.get('content-type'));
    expect(type).toBe(PROFILE_TYPE);
    await vi.waitFor(() => expect(captures.read(p.device.serial)?.via).toBe('proxy'), {
      timeout: 10_000,
    });
    expect((await s.start()).code).toBe('DEVICE_CLAIMED');
    expect(pairs.read(p.device.serial)?.port).toBe(Number(port));
    const over = await s.net('stop');
    expect(over.text).toContain('its Wi-Fi proxy is as your own hands set it');
    // the profile that address gave comes off all the same, and nothing listens there
    expect(p.done).toEqual(['remove']);
    await expect(fetch(url)).rejects.toThrow();
  });

  it('puts back what a server that died left, unless a person changed it since', async () => {
    for (const [reads, back] of [
      [`${HERE}:51234`, 'off'],
      ['192.0.2.7:8080', '192.0.2.7:8080'],
    ] as const) {
      const p = phone({ proxy: reads });
      p.held.set('AA', true);
      const serial = p.device.serial;
      conditions.write(serial, {
        wifi_proxy: { was: 'off', app: 'Ev', owner: GONE, set: `${HERE}:51234` },
        certificate: { was: 'none', now: 'AA CN=appdyno', ca: 'appdyno', owner: GONE },
      });
      captures.write(serial, {
        via: 'proxy',
        since: Date.now(),
        handle: { via: 'proxy', dir: '/nowhere', log: '/nowhere/log.jsonl', port: 51234 },
        proxy: '127.0.0.1:51234',
        owner: GONE,
      });
      const s = await server(p);
      const said = await s.net('paths');
      expect(said.text).toContain('restored what an ended session left changed: ');
      expect([p.now.proxy, p.held.size]).toEqual([back, 0]);
      expect(conditions.read(serial)).toBeUndefined();
      expect(captures.read(serial)).toBeUndefined();
    }
  });

  it('is put back by a stop in another process too, as the phone has no network until it is', async () => {
    const p = phone({ proxy: `${HERE}:51234` });
    const serial = p.device.serial;
    // this test's parent runs, and is another process
    const other = {
      ...thisOwner('appdyno mcp'),
      pid: process.ppid,
      started: startOf(process.ppid),
      startedUtc: startOf(process.ppid, 'UTC'),
    };
    conditions.write(serial, {
      wifi_proxy: { was: 'off', app: 'Ev', owner: other, set: `${HERE}:51234` },
    });
    captures.write(serial, {
      via: 'proxy',
      since: Date.now(),
      handle: { via: 'proxy', dir: '/nowhere', log: '/nowhere/log.jsonl', port: 51234 },
      proxy: '127.0.0.1:51234',
      owner: other,
    });
    const s = await server(p);
    await s.net('stop');
    expect(p.now.proxy).toBe('off');
    expect(conditions.read(serial)).toBeUndefined();
  });
});

describe("this Mac's address on a phone's network", () => {
  it('is the one the phone’s mask puts beside it, whatever the Mac’s other networks are', async () => {
    const { onNetworkOf: real } = await vi.importActual<typeof import('../../src/network-lan.js')>(
      '../../src/network-lan.js',
    );
    expect(real).not.toBe(onNetworkOf);
    const a = (address: string, internal = false, netmask = '255.255.255.0') => ({
      ...{ address, netmask, internal, family: 'IPv4' as const, mac: '', cidr: null },
    });
    const mac = {
      lo0: [a('127.0.0.1', true, '255.0.0.0')],
      utun3: [a('192.0.2.9', false, '255.255.255.255')],
      en7: [a('198.51.100.4')],
      en0: [a('192.0.3.57')],
    };
    expect(real('192.0.2.61', '255.255.252.0', mac)).toBe('192.0.3.57');
    expect(real('198.51.100.8', '255.255.255.0', mac)).toBe('198.51.100.4');
    expect(real('192.0.2.61', '255.255.255.0', mac)).toBeUndefined();
    expect(real('192.0.2.61', 'none', mac)).toBeUndefined();
  });
});
