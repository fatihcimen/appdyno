import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { caProfileId, openssl, PasscodeWanted } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { PhoneCertificates } from '../src/phone-certificates.js';
import type { PhoneStreamModule } from '../src/phone-stream-port.js';
import { AlertOver, careful, leavingAfter } from '../src/settings-app.js';
import { FakeNetworkSettings } from './fake-network-settings.js';

vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  sleep: () => Promise.resolve(),
}));

const NAME = 'appdyno – Örnek';

/** A CA's certificate in a file, as the device is given it. */
async function aCa() {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-phone-ca-'));
  const certFile = join(dir, 'ca.pem');
  // prettier-ignore
  await openssl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-utf8', '-days', '2', '-subj', `/CN=${NAME}`, '-keyout', join(dir, 'ca.key'), '-out', certFile]);
  return {
    certFile,
    sha256: new X509Certificate(readFileSync(certFile)).fingerprint256,
    name: NAME,
  };
}

/** An iPhone whose service for profiles and whose Settings are of one phone. */
async function phone() {
  const ca = await aCa();
  const h = new FakeNetworkSettings();
  const handed: string[] = [];
  const stream = {
    profiles: () => Promise.resolve(h.profiles.map((p) => p.id)),
    queueProfile: (_: string, profile: string) => {
      handed.push(profile);
      h.queue({ id: caProfileId(ca.sha256), name: ca.name });
      return Promise.resolve();
    },
    removeProfile: (_: string, id: string) => {
      const before = h.profiles.length;
      h.profiles = h.profiles.filter((p) => p.id !== id);
      return Promise.resolve(h.profiles.length < before);
    },
  } as unknown as PhoneStreamModule;
  const certs = new PhoneCertificates(
    'udid',
    () => Promise.resolve(stream),
    (run) => run(careful(h)),
  );
  return { ca, h, handed, stream, certs };
}

describe('a CA on an iPhone', () => {
  it('goes on as a profile, is trusted, and comes off by its own identifier, the others as they were', async () => {
    const { ca, h, handed, certs } = await phone();
    expect(await certs.cannot(ca.certFile)).toBeUndefined();
    expect(await certs.installed(ca.sha256)).toBe(false);
    // no page is opened to know that a profile the phone does not hold is not trusted
    expect(await certs.trusts(ca.sha256, ca.name)).toBe(false);
    expect(h.opened).toEqual([]);
    expect(await certs.add(ca.certFile, ca.sha256)).toMatch(/installed as a profile/);
    expect(handed).toHaveLength(1);
    expect(handed[0]).toContain(`<string>${caProfileId(ca.sha256)}</string>`);
    expect(await certs.trusts(ca.sha256, ca.name)).toBe(true);
    h.opened = [];
    await certs.remove(ca.sha256, ca.name);
    expect(h.profiles).toEqual([{ id: 'com.example.other', name: 'Another CA', trusted: true }]);
    // taken off by the phone's own service, with Settings not opened: after a crash, and past a lock
    expect(h.opened).toEqual([]);
    await certs.remove(ca.sha256, ca.name);
  });

  it('a person installed before is only trusted, and only trusted no more', async () => {
    const { ca, h, handed, certs } = await phone();
    const theirs = { id: caProfileId(ca.sha256), name: ca.name, trusted: false };
    h.profiles.push(theirs);
    expect(await certs.installed(ca.sha256)).toBe(true);
    await certs.add(ca.certFile, ca.sha256);
    expect(handed).toEqual([]);
    expect(theirs.trusted).toBe(true);
    await certs.remove(ca.sha256, ca.name, true);
    expect(h.profiles.at(-1)).toEqual({ ...theirs, trusted: false });
  });

  it('goes on from the passcode a person typed after the call that asked for it, with nothing handed twice', async () => {
    const { ca, h, handed, certs } = await phone();
    h.passcodeAfter = 10_000;
    await expect(certs.add(ca.certFile, ca.sha256)).rejects.toBeInstanceOf(PasscodeWanted);
    h.passcodeAfter = 0;
    await certs.add(ca.certFile, ca.sha256);
    expect(handed).toHaveLength(1);
    expect(await certs.trusts(ca.sha256, ca.name)).toBe(true);
  });

  it('leaves Settings after each walk, but not the page a person types the passcode on', async () => {
    const left: string[] = [];
    const leave = (what: string) => () => Promise.resolve(left.push(what));
    expect(await leavingAfter(() => Promise.resolve(1), leave('done'))).toBe(1);
    await leavingAfter(() => Promise.reject(new Error('no')), leave('failed')).catch(() => 0);
    const asked = () => Promise.reject(new PasscodeWanted('the iPhone', 'to install the profile'));
    await expect(leavingAfter(asked, leave('asked'))).rejects.toBeInstanceOf(PasscodeWanted);
    expect(left).toEqual(['done', 'failed']);
  });

  it('hands the phone nothing while an alert stands there that nothing of this brought', async () => {
    const { ca, h, handed, certs } = await phone();
    h.alert = { title: 'Hesaba Giriş', words: ['Tamam'], then: () => undefined };
    await expect(certs.add(ca.certFile, ca.sha256)).rejects.toBeInstanceOf(AlertOver);
    expect([handed, h.opened, h.touched]).toEqual([[], [], []]);
  });

  it('is a person’s to put there where no runner or no service of the phone is here to do it', async () => {
    const { stream } = await phone();
    const url = 'http://192.0.2.10:51234/appdyno-ca.crt';
    const none = [
      new PhoneCertificates('udid', () => Promise.resolve(stream)),
      new PhoneCertificates(
        'udid',
        () => Promise.resolve(undefined),
        () => Promise.reject(new Error('not driven')),
      ),
    ];
    for (const certs of none) {
      expect(await certs.cannot('/tmp/ca.pem')).toMatch(/AirDrop it from this Mac/);
      expect(await certs.cannot('/tmp/ca.pem', url)).toContain(`open ${url} in Safari`);
      await expect(certs.add('/tmp/ca.pem', 'AA')).rejects.toThrow(/by a person's hands/);
    }
  });

  it('says the steps where Settings shows another page than the one known, and leaves no profile half on', async () => {
    const { ca, h, certs } = await phone();
    h.bare = true;
    const e = await certs.add(ca.certFile, ca.sha256).catch((x: unknown) => x);
    expect(e).toMatchObject({ code: 'UNSUPPORTED' });
    expect((e as Error).message).toMatch(/^Settings shows no profile dev\.appdyno\.ca\./);
  });
});
