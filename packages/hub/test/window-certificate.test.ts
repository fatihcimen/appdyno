import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceCertificates, DeviceEvents } from '@appdyno/core';
import { captures, conditions } from '@appdyno/ops';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { NONE_HELD, TAKEN_BACK, TRUSTED, TRUSTED_ALREADY } from '../src/window-certificate.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

/** A person's own files, outside any folder of the server's. */
const home = mkdtempSync(join(tmpdir(), 'appdyno-ca-home-'));
const at = (f: string) => join(home, f);
let sha256 = '';

beforeAll(() => {
  // prettier-ignore
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '2', '-subj', '/CN=Proxy CA/O=Example', '-addext', 'basicConstraints=critical,CA:TRUE'], { stdio: 'ignore' });
  writeFileSync(
    at('with-key.pem'),
    `${readFileSync(at('ca.pem'), 'utf8')}${readFileSync(at('ca.key'), 'utf8')}`,
  );
  sha256 = new X509Certificate(readFileSync(at('ca.pem'))).fingerprint256;
});

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-ca-state-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

/** The Device pane's sends on a device whose trust store is a set, where a person's steps stand where `byHand` says. */
function pane(byHand?: string | ((file: string) => string)) {
  const device = new FakeDevice();
  const trusted = new Set<string>();
  const added: string[] = [];
  const certificates: DeviceCertificates = {
    cannot: (file) => Promise.resolve(typeof byHand === 'function' ? byHand(file) : byHand),
    trusts: (sha) => Promise.resolve(trusted.has(sha)),
    add: (file, sha) => {
      added.push(file);
      trusted.add(sha);
      return Promise.resolve(undefined);
    },
    remove: (sha) => {
      trusted.delete(sha);
      return Promise.resolve();
    },
  };
  device.settings = {
    get: () => Promise.resolve('off'),
    set: () => Promise.resolve(undefined),
    certificates,
  };
  device.events = { cannot: () => undefined } as unknown as DeviceEvents;
  const t = setup(device);
  const told: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, device, () => ({
    tell: (m: Record<string, unknown>) => void told.push(m),
  }));
  const control = (name: string, args: Record<string, unknown> = {}) =>
    sends.onWindow({ op: 'control', name, args } as Parameters<typeof sends.onWindow>[0]);
  const last = () => told.filter((m) => m.name === 'device').at(-1) ?? {};
  return { t, device, trusted, added, told, control, last };
}

describe('Trust a Certificate in the Device pane', () => {
  it("reads a person's file before anything is done, and refuses one with a key", async () => {
    const p = pane();
    p.control('deviceCaRead', { file: at('ca.pem') });
    await expect
      .poll(() => p.last().ca)
      .toMatchObject({
        file: at('ca.pem'),
        who: 'CN=Proxy CA, O=Example',
        sha256,
        valid: expect.stringMatching(/^\d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d$/) as unknown,
      });
    expect(p.last().ca).not.toHaveProperty('steps');
    p.control('deviceCaRead', { file: at('with-key.pem') });
    await expect
      .poll(() => p.last())
      .toMatchObject({ ok: false, text: expect.stringMatching(/holds a private key/) as unknown });
    expect(p.trusted.size).toBe(0);
  });

  it('trusts the one shown, read from a copy the window keeps, with the click as the yes, and takes it back', async () => {
    const p = pane();
    p.control('deviceCaTrust', { file: at('ca.pem'), sha256 });
    await expect
      .poll(() => p.last())
      .toMatchObject({
        ok: true,
        text: TRUSTED,
        certificate: { held: { sha256, who: 'CN=Proxy CA, O=Example' } },
      });
    // the op read the window's copy, of the certificate alone, which is gone once it has
    expect(p.trusted.has(sha256)).toBe(true);
    expect(readdirSync(join(state, 'certificates'))).toEqual([]);
    expect(conditions.read(p.device.serial)?.certificate?.now).toMatch(new RegExp(`^${sha256} `));
    p.control('deviceList');
    await expect
      .poll(() => p.last().certificate)
      .toEqual({ held: { sha256, who: 'CN=Proxy CA, O=Example' } });
    p.control('deviceCaBack');
    await expect
      .poll(() => p.last())
      .toMatchObject({ ok: true, text: TAKEN_BACK, certificate: {} });
    expect(p.trusted.size).toBe(0);
    p.control('deviceCaBack');
    await expect.poll(() => p.last()).toMatchObject({ ok: true, text: NONE_HELD });
  });

  it('trusts nothing but what was shown: another file under the same name is refused', async () => {
    const p = pane();
    // another certificate's: its first byte changed, as a certificate made for the run may begin with 00 itself
    const other = sha256.replace(/^../, (b) => (b === '00' ? 'FF' : '00'));
    expect(other).not.toBe(sha256);
    p.control('deviceCaTrust', { file: at('ca.pem'), sha256: other });
    await expect
      .poll(() => p.last())
      .toMatchObject({
        ok: false,
        text: expect.stringMatching(/is not the certificate that was read/) as unknown,
      });
    expect(p.added).toEqual([]);
    expect(
      existsSync(join(state, 'certificates')) ? readdirSync(join(state, 'certificates')) : [],
    ).toEqual([]);
  });

  it("leaves a person's own: trusted already, nothing written down to take back", async () => {
    const p = pane();
    p.trusted.add(sha256);
    p.control('deviceCaTrust', { file: at('ca.pem'), sha256 });
    await expect
      .poll(() => p.last())
      .toMatchObject({ ok: true, text: TRUSTED_ALREADY, certificate: {} });
  });

  it("gives a phone's steps with the person's own path, and trusts nothing", async () => {
    const p = pane("an iPhone trusts a CA only by a person's hands: open it");
    p.control('deviceCaRead', { file: at('ca.pem') });
    await expect
      .poll(() => p.last().ca)
      .toMatchObject({
        file: at('ca.pem'),
        sha256,
        steps: expect.stringMatching(/^an iPhone/) as unknown,
      });
    expect(p.added).toEqual([]);
  });

  it("gives a phone the capture's CA as a copy of the certificate alone, the steps naming it", async () => {
    const p = pane((file) => `open ${file} on it`);
    captures.write(p.device.serial, {
      via: 'proxy',
      since: Date.now(),
      handle: { via: 'proxy', dir: home, port: 1, ca: at('ca.pem') },
    });
    p.control('deviceCaRead', { file: 'appdyno' });
    await expect.poll(() => p.last().ca).toMatchObject({ file: 'appdyno', sha256 });
    const { path, steps } = p.last().ca as { path: string; steps: string };
    // beside the capture's CA is its key: the steps never send a person there
    expect(path.startsWith(join(state, 'certificates'))).toBe(true);
    expect(steps).toBe(`open ${path} on it`);
    expect(readFileSync(path, 'utf8')).not.toContain('PRIVATE KEY');
    expect(new X509Certificate(readFileSync(path)).fingerprint256).toBe(sha256);
    expect(p.added).toEqual([]);
    captures.remove(p.device.serial);
  });

  it("offers the CA of the capture appdyno's proxy runs, and trusts it by the op's own word for it", async () => {
    const p = pane();
    p.control('deviceList');
    await expect.poll(() => p.last().certificate).toEqual({});
    captures.write(p.device.serial, {
      via: 'proxy',
      since: Date.now(),
      handle: { via: 'proxy', dir: home, port: 1, ca: at('ca.pem') },
    });
    p.control('deviceList');
    await expect.poll(() => p.last().certificate).toEqual({ capture: true });
    p.control('deviceCaRead', { file: 'appdyno' });
    await expect.poll(() => p.last().ca).toMatchObject({ file: 'appdyno', sha256 });
    p.control('deviceCaTrust', { file: 'appdyno', sha256 });
    await expect.poll(() => p.last()).toMatchObject({ ok: true, text: TRUSTED });
    captures.remove(p.device.serial);
  });

  it("offers the CA of the proxy beside a simulator's probe, for its app's web views", async () => {
    const p = pane();
    captures.write(p.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { via: 'probe', dir: home, port: 1, ca: at('ca.pem') },
    });
    p.control('deviceList');
    await expect.poll(() => p.last().certificate).toEqual({ capture: true });
    p.control('deviceCaRead', { file: 'appdyno' });
    await expect.poll(() => p.last().ca).toMatchObject({ file: 'appdyno', sha256 });
    captures.remove(p.device.serial);
  });
});
