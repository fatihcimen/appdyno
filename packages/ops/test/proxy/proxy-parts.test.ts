import { X509Certificate } from 'node:crypto';
import type { lookup } from 'node:dns';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { gzipSync } from 'node:zlib';
import { caName, Folder, must } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { fromMac, guardedLookup, isLoopback, onlyFrom } from '../../src/proxy/reach.js';
import { caIn, EARLIER_MS, keptCa, sessionCa, WRONG_HOST } from '../../src/proxy/tls.js';
import { heldUntil } from '../../src/proxy/wire.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'appdyno-proxy-parts-'));

describe('the one device a listener on the network takes', () => {
  it('is known by its address, an IPv4 one as IPv6 writes it mapped too, and no other is', () => {
    const v4 = onlyFrom('192.168.1.30');
    expect(['192.168.1.30', '::ffff:192.168.1.30'].map((a) => v4({ remoteAddress: a }))).toEqual([
      true,
      true,
    ]);
    expect(
      ['192.168.1.31', '::ffff:192.168.1.31', '', undefined].map((a) => v4({ remoteAddress: a })),
    ).toEqual([false, false, false, false]);
    const v6 = onlyFrom('fd00::3');
    expect([v6({ remoteAddress: 'fd00:0::3' }), v6({ remoteAddress: 'fd00::4' })]).toEqual([
      true,
      false,
    ]);
  });
});

describe('a request held until the app gives up', () => {
  it('lets go of its clock as the app closes its side, so that nothing is left to keep the process running', async () => {
    vi.useFakeTimers();
    try {
      const app = new EventEmitter();
      const held = heldUntil(app, 600_000);
      expect(vi.getTimerCount()).toBe(1);
      app.emit('close');
      await held;
      expect(vi.getTimerCount()).toBe(0);
      // one the app never closes ends by its clock
      const kept = heldUntil(new EventEmitter(), 1_000);
      await vi.advanceTimersByTimeAsync(1_000);
      await kept;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a capture's CA", () => {
  it('signs a certificate a client checks against it, for the host asked, its files this user’s alone', async () => {
    const dir = fresh();
    const ca = await sessionCa(dir);
    expect(ca.name).toMatch(/^appdyno session [0-9a-f]{8}$/);
    const root = new X509Certificate(readFileSync(ca.certFile));
    expect(root.ca).toBe(true);
    expect(root.subject).toBe(`CN=${ca.name}`);
    expect(ca.sha256).toBe(root.fingerprint256);
    // a week, and no more; an hour back, as its hosts' are: a device whose clock trails this Mac's refuses the CA too
    expect(Date.parse(root.validTo) - Date.now()).toBeLessThan(7.1 * 86_400_000);
    expect(Date.now() - Date.parse(root.validFrom)).toBeGreaterThan(EARLIER_MS - 2_000);
    // asked for at once, made once
    const [a, b] = [ca.leaf('api.example.test'), ca.leaf('API.example.test')];
    expect(a).toBe(b);
    await a;
    await ca.leaf('192.0.2.7');
    const leaves = readdirSync(join(dir, 'ca')).filter((f) => /^[0-9a-f]{16}\.pem$/.test(f));
    const certs = leaves.map((f) => new X509Certificate(readFileSync(join(dir, 'ca', f))));
    expect(certs.map((c) => c.verify(root.publicKey))).toEqual([true, true]);
    expect(certs.some((c) => c.checkHost('api.example.test'))).toBe(true);
    expect(certs.some((c) => c.checkIP('192.0.2.7'))).toBe(true);
    // an hour back, so that a phone whose clock trails this Mac's takes it, and a week on
    for (const c of certs) {
      expect(Date.now() - Date.parse(c.validFrom)).toBeGreaterThan(EARLIER_MS - 2_000);
      expect(Date.parse(c.validTo) - Date.now()).toBeLessThan(7.1 * 86_400_000);
    }
    for (const f of readdirSync(join(dir, 'ca')))
      expect(statSync(join(dir, 'ca', f)).mode & 0o077, f).toBe(0);
    // what would be more than a host goes nowhere near openssl's configuration
    await expect(ca.leaf('a.test\nsubjectAltName = DNS:*')).rejects.toThrow(/not a host/);
    expect(WRONG_HOST.endsWith('.invalid')).toBe(true);
  });
  it('is kept for a device a person points at the proxy: made once, 90 days, and read again by every capture', async () => {
    const home = join(fresh(), 'network-ca', 'phone');
    const first = await keptCa(home, 'Example Mac');
    // a person looks for it by this name in Certificate Trust Settings, as the profile has it
    expect(first.name).toBe('appdyno – Example Mac');
    const root = new X509Certificate(readFileSync(first.certFile));
    const days = (Date.parse(root.validTo) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThan(90.1);
    const again = await keptCa(home, 'Example Mac');
    expect([again.name, again.sha256, again.certFile]).toEqual([
      first.name,
      first.sha256,
      first.certFile,
    ]);
    // what it signs for a host is checked against the same CA a person trusted once
    await again.leaf('api.example.test');
    const leaf = readdirSync(home).find((f) => /^[0-9a-f]{16}\.pem$/.test(f));
    expect(
      new X509Certificate(readFileSync(join(home, must(leaf, 'a leaf')))).verify(root.publicKey),
    ).toBe(true);
    for (const f of readdirSync(home)) expect(statSync(join(home, f)).mode & 0o077, f).toBe(0);
    // a capture's own is new each time
    expect((await sessionCa(fresh())).sha256).not.toBe((await sessionCa(fresh())).sha256);
  });
  it('keeps one made before under the name it has, and names the next by its number while the phone may hold both', async () => {
    const home = join(fresh(), 'network-ca', 'phone');
    // the CA of an earlier appdyno: trusted on the phone by a person, so it is read on as it is
    const old = await caIn(home, 'appdyno device 1a2b3c4d', '365');
    const read = await keptCa(home, 'Example Mac');
    expect([read.name, read.sha256]).toEqual(['appdyno device 1a2b3c4d', old.sha256]);
    // one that ends within the week is made again, by a name apart from every one before it
    const ending = async (name: string) => {
      rmSync(home, { recursive: true, force: true });
      await caIn(home, name, '3');
      return (await keptCa(home, 'Example Mac')).name;
    };
    expect(await ending('appdyno device 1a2b3c4d')).toBe('appdyno – Example Mac');
    expect(await ending('appdyno – Example Mac')).toBe('appdyno – Example Mac (2)');
    expect(await ending('appdyno – Example Mac (2)')).toBe('appdyno – Example Mac (3)');
    expect(await ending('appdyno – Another Mac')).toBe('appdyno – Example Mac');
  });
  it('takes whatever a person named the Mac, in at most the 64 characters a certificate has for it', async () => {
    const odd = `Örnek’s "Mac" $HOME #1, a/b \\ 'x'`;
    const ca = await sessionCa(fresh(), caName(odd));
    expect(ca.name).toBe(`appdyno – ${odd}`);
    const root = new X509Certificate(readFileSync(ca.certFile));
    expect(root.toLegacyObject().subject.CN).toBe(`appdyno – ${odd}`);
    await ca.leaf('api.example.test');
    const long = caName('ş'.repeat(80), 12);
    expect(Array.from(long)).toHaveLength(64);
    expect(long).toMatch(/^appdyno – ş+… \(12\)$/);
    expect((await sessionCa(fresh(), long)).name).toBe(long);
    // a line end would start a line of openssl's own configuration
    expect(caName('One\nbasicConstraints = x')).toBe('appdyno – One basicConstraints = x');
  });
});

describe("the proxy's folder", () => {
  it('keeps text bodies to their cap, opened where a server compressed them, and stops at 20 MB', () => {
    const dir = fresh();
    mkdirSync(join(dir, 'bodies'));
    const f = new Folder(dir);
    const json = Buffer.from('{"ok":true}');
    const name = f.keep(
      { headers: { A: '1' }, type: 'application/json', body: json, size: json.length },
      { headers: {}, type: 'text/plain', body: gzipSync('opened'), size: 26, encoding: 'gzip' },
    );
    const d = JSON.parse(
      readFileSync(join(dir, 'bodies', `${String(name)}.json`), 'utf8'),
    ) as Record<string, unknown>;
    expect(d).toMatchObject({
      requestBody: '{"ok":true}',
      responseBody: 'opened',
      responseBodySize: 26,
    });
    const picture = f.keep(
      { headers: {}, size: 0 },
      { headers: {}, type: 'image/png', body: Buffer.alloc(10), size: 10 },
    );
    expect(
      JSON.parse(readFileSync(join(dir, 'bodies', `${String(picture)}.json`), 'utf8')),
    ).not.toHaveProperty('responseBody');
    const full = Buffer.alloc(64 * 1024, 'a');
    let note: unknown;
    for (let i = 0; i < 330 && note === undefined; i++) {
      const kept = f.keep(
        { headers: {}, size: 0 },
        { headers: {}, type: 'text/plain', body: full, size: full.length },
      );
      note = (
        JSON.parse(readFileSync(join(dir, 'bodies', `${String(kept)}.json`), 'utf8')) as {
          note?: string;
        }
      ).note;
    }
    expect(note).toBe("over the capture's 20 MB of bodies: not kept");
  });
});

describe('where the proxy sends', () => {
  it("takes a name that leads to this Mac's loopback for none", async () => {
    const answering = (address: string): typeof lookup =>
      ((_: string, __: unknown, done: (e: null, a: string, f: number) => void) =>
        done(null, address, 4)) as unknown as typeof lookup;
    const ask = (address: string) =>
      new Promise<string>((resolve) =>
        guardedLookup(answering(address))('a.test', {}, (e, a) =>
          resolve(e ? e.message : typeof a === 'string' ? a : JSON.stringify(a)),
        ),
      );
    expect(await ask('192.0.2.7')).toBe('192.0.2.7');
    expect(await ask('127.0.0.1')).toBe("a.test leads to this Mac's own address");
    const own = ['localhost', 'x.localhost', '127.1.2.3', '[::1]', '0.0.0.0', '::ffff:7f00:1'];
    expect([...own, '[::ffff:127.0.0.1]'].every(isLoopback)).toBe(true);
    expect(['10.0.2.2', 'localhost.test', '192.168.1.2'].some(isLoopback)).toBe(false);
    // an emulator's name for this Mac, and an address of the network as any other on a phone
    expect([
      fromMac('10.0.2.2', true),
      fromMac('10.0.2.2', false),
      fromMac('a.test', true),
    ]).toEqual([...['127.0.0.1', '10.0.2.2', 'a.test']]);
  });
});
