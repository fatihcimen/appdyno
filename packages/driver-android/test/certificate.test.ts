import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Adb } from '../src/adb.js';
import { AndroidCertificates } from '../src/certificate.js';

const dir = mkdtempSync(join(tmpdir(), 'android-certificate-'));
/** Two CAs of one name, so of one hash: the person's own, and the one a test puts on. */
const cas: { file: string; sha256: string }[] = [];

beforeAll(() => {
  for (const n of ['own', 'ours']) {
    const file = join(dir, `${n}.pem`);
    // prettier-ignore
    execFileSync('/usr/bin/openssl', ['req', '-x509', '-new', '-sha256', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, `${n}.key`), '-out', file, '-days', '1', '-subj', '/CN=one name', '-addext', 'basicConstraints=critical,CA:TRUE'], { stdio: 'ignore' });
    cas.push({ file, sha256: new X509Certificate(readFileSync(file)).fingerprint256 });
  }
});

/** An emulator's user store as files by name, and each command a test's device was sent, answered as its shell does. */
function device(serial: string, root = true) {
  const store = new Map<string, string>();
  const sent: string[] = [];
  const exec = (_: string, command: string) => {
    sent.push(command);
    if (command.startsWith('su 0 id'))
      return Promise.resolve(root ? '0\n' : '/system/bin/sh: su: inaccessible or not found\n');
    const written = /echo ([A-Za-z0-9+/=]+) \| base64 -d > \S+\/(\w+\.\d+)/.exec(command);
    if (written?.[1] && written[2]) store.set(written[2], written[1]);
    for (const [, name = ''] of command.matchAll(/cacerts-added\/(\w+\.\d+)(?= |;)/g))
      if (command.includes('rm -f')) store.delete(name);
    const listed = command.includes('for f in')
      ? [...store]
          .map(([name, b64]) => `${name} ${Buffer.from(b64, 'base64').toString('base64')}\n`)
          .join('')
      : '';
    return Promise.resolve(`${listed}appdyno-done\n`);
  };
  return { store, sent, certs: new AndroidCertificates({ exec } as unknown as Adb, serial) };
}

describe("an emulator's user store", () => {
  it("puts a CA in by root under its hash's first free name, tells running apps, and takes back that file alone", async () => {
    const [own, ours] = cas;
    if (!own || !ours) throw new Error('no CAs');
    const d = device('emulator-5642');
    await d.certs.add(own.file);
    const [first] = [...d.store.keys()];
    expect(first).toMatch(/^[0-9a-f]{8}\.0$/);
    expect(await d.certs.cannot(ours.file)).toBeUndefined();
    expect(await d.certs.add(ours.file)).toMatch(
      /^in the user store as [0-9a-f]{8}\.1\. An app trusts a CA of the user store only where its network security config takes user CAs/,
    );
    expect(await d.certs.trusts(ours.sha256)).toBe(true);
    await d.certs.remove(ours.sha256);
    expect([...d.store.keys()]).toEqual([first]);
    expect(await d.certs.trusts(ours.sha256)).toBe(false);
    expect(await d.certs.trusts(own.sha256)).toBe(true);
    // every change is followed by the system's own word to the apps that run, as Settings' is
    const changes = d.sent.filter((c) => c.includes('base64 -d') || c.includes('rm -f'));
    expect(
      changes.every((c) =>
        c.includes('am broadcast -a android.security.action.TRUST_STORE_CHANGED'),
      ),
    ).toBe(true);
    expect(d.sent.filter((c) => c.startsWith('su 0 id'))).toHaveLength(1);
  });

  it('is never asked of a phone, whose su would ask its owner: the person is told what to do', async () => {
    const d = device('EXAMPLE0SERIAL00');
    const steps = await d.certs.cannot('/w/ca.pem');
    expect(steps).toContain('adb -s EXAMPLE0SERIAL00 push /w/ca.pem /sdcard/Download/');
    expect(steps).toContain('appdyno sets no screen lock, where a phone asks for one');
    await expect(d.certs.add('/w/ca.pem')).rejects.toThrow(
      /Android takes this CA from a person here/,
    );
    expect(d.sent).toEqual([]);
  });

  it('asks for root again after a device that was gone a moment, as one just booted may be', async () => {
    let calls = 0;
    const exec = (_: string, command: string) =>
      calls++ === 0
        ? Promise.reject(new Error('adb: device offline'))
        : Promise.resolve(command.startsWith('su 0 id') ? '0\n' : 'appdyno-done\n');
    const certs = new AndroidCertificates({ exec } as unknown as Adb, 'emulator-5650');
    await expect(certs.cannot('/w/ca.pem')).rejects.toThrow(/offline/);
    expect(await certs.cannot('/w/ca.pem')).toBeUndefined();
  });

  it('tells a person the same on an emulator with no root, as a Play image is', async () => {
    const d = device('emulator-5644', false);
    expect(await d.certs.cannot('/w/ca.pem')).toContain('Install a certificate, CA certificate');
    expect(d.store.size).toBe(0);
  });
});
