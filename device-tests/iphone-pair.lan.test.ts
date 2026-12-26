import { mkdtempSync, realpathSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import {
  DEFAULT_POLICY,
  pairedNow,
  phonePairing,
  ServerContext,
  type PhoneCard,
} from '@appdyno/ops';
import { callerOf } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterAll, describe, expect, it } from 'vitest';
import { lanAddresses } from '../packages/ops/src/network-pair.js';

/**
 * The iPhone over Wi-Fi card on this Mac's own address on its network, with this Mac standing in for the phone: its
 * requests to that address come from that address, as a phone's come from its own. The card listens there for the test
 * alone; nothing is set on any phone. APPDYNO_PAIR_LAN=1 runs it, where this Mac has an address on a network.
 */
const named = process.env.APPDYNO_PAIR_LAN === '1';
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-pair-lan-')));
process.env.APPDYNO_STATE_DIR = join(dir, 'state');
const lan = named ? (await lanAddresses())[0] : undefined;

type Said = { status?: number; type?: string; body: string };
const asked = (host: string, port: number, path: string) =>
  new Promise<Said>((resolve) => {
    const r = request({ host, port, path, agent: false });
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
const listens = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const s = connect({ host, port });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });

describe.runIf(lan)(
  "an iPhone over Wi-Fi, this Mac's own LAN address standing in for the phone",
  () => {
    const phone = new FakeDevice('00008000-000A1B2C3D4E5F60');
    phone.virtual = false;
    phone.settings = {
      get: () =>
        Promise.reject(
          new DeviceError('UNSUPPORTED', "an iPhone's proxy is in its Wi-Fi settings"),
        ),
      set: () => Promise.reject(new Error('nothing is set on a phone')),
    };
    const provider: DeviceProvider = {
      list: () => Promise.resolve([{ serial: phone.serial, state: 'device', ready: true }]),
      handles: () => true,
      open: () => phone,
    };
    const ctx = new ServerContext(DEFAULT_POLICY, [provider], { app: 'dev.app' });
    const call = callerOf(ctx);
    const told: PhoneCard[] = [];
    const card = phonePairing(phone.serial, (c) => told.push(c));
    const last = () => told.at(-1);
    afterAll(async () => {
      await card.end();
      ctx.close();
    });

    it('pairs by its QR, takes the phone through its proxy as an agent captures, and stops listening when off', async () => {
      await card.on();
      const on = last();
      expect(on).toMatchObject({ on: true, address: lan });
      const port = Number(on?.port);
      expect(await listens(String(lan), port)).toBe(true);
      // the QR's code is the key: none, or a wrong one, gives nothing and pairs nothing
      expect((await asked(String(lan), port, '/appdyno-ca.crt')).status).toBe(403);
      expect((await asked(String(lan), port, '/appdyno-ca.crt?k=wrong')).status).toBe(403);
      expect((await asked(String(lan), port, 'http://shop.test/')).status).toBeUndefined();
      expect(pairedNow(phone.serial)).toBeUndefined();
      const url = new URL(String(on?.url));
      const profile = await asked(String(lan), port, `${url.pathname}${url.search}`);
      expect(profile).toMatchObject({ status: 200, type: 'application/x-apple-aspen-config' });
      expect(profile.body).toContain('<string>com.apple.security.root</string>');
      expect(profile.body).not.toContain('PRIVATE KEY');
      await expect.poll(() => last()?.paired).toBe(lan);
      expect(pairedNow(phone.serial)).toEqual({ client: lan, address: lan, port });
      // the same code is good no more for another, and the paired one needs none
      expect((await asked(String(lan), port, '/appdyno-ca.crt')).status).toBe(200);
      // an agent's capture, in its own server: what the phone sends through the card's address is ruled and read
      const started = await call('capture_network', {
        action: 'start',
        via: 'proxy',
        bodies: true,
      });
      expect(started.text).toContain(
        `appdyno's proxy takes the iPhone at ${String(lan)} on ${String(lan)}:${String(port)}`,
      );
      await call('capture_network', { action: 'mock', rules: ['lan.test status=204'] });
      expect((await asked(String(lan), port, 'http://lan.test/hello')).status).toBe(204);
      expect((await call('capture_network', { action: 'read' })).text).toMatch(
        /GET .*\/hello 204 .*\[mocked\]|\/hello 204/,
      );
      // a server on this Mac's network, as a phone's app reaches one: its request sent again from this Mac
      const served: string[] = [];
      const server = createServer((req, res) => {
        served.push(String(req.url));
        res.end('served');
      });
      await new Promise<void>((r) => server.listen(0, lan, r));
      const at = (server.address() as { port: number }).port;
      try {
        const url = `http://${String(lan)}:${String(at)}/item`;
        expect((await asked(String(lan), port, url)).body).toBe('served');
        const listed = (await call('capture_network', { action: 'read', contains: '/item' })).data
          .entries as { id: number }[];
        const again = await call('capture_network', { action: 'send', id: listed[0]?.id });
        expect(again.text).toMatch(/^sent again from this Mac, not the device: /);
        expect(served).toEqual(['/item', '/item']);
      } finally {
        server.close();
      }
      await call('capture_network', { action: 'stop' });
      expect((await asked(String(lan), port, 'http://lan.test/hello')).status).toBe(503);
      await card.off();
      expect(last()).toMatchObject({ on: false, port });
      expect(await listens(String(lan), port)).toBe(false);
      expect(pairedNow(phone.serial)).toBeUndefined();
    });
  },
);
