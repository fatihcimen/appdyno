import { AlertOver, PasscodeWanted } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { describe, expect, it } from 'vitest';
import { AndroidCertificates } from '../src/certificate.js';
import { FakeCertificateSettings, TURKISH } from './fake-certificate-settings.js';

const NAME = 'appdyno – Örnek Mac';
const sha = (d: string) => Array.from({ length: 32 }, () => d).join(':');
const [OURS, TWIN, THEIRS] = [sha('A1'), sha('B2'), sha('C3')];
const FILE = 'appdyno-a1a1a1a1a1a1a1a1.crt';

/** A phone with a CA of its owner's own, and one of the same name as the one a test puts there. */
function phone(set: (p: FakeCertificateSettings) => void = () => undefined) {
  const p = new FakeCertificateSettings(NAME);
  p.cas.push({ name: 'A proxy of theirs', sha256: THEIRS }, { name: NAME, sha256: TWIN });
  p.macFiles.set('/w/ca.pem', OURS);
  set(p);
  return { p, certs: new AndroidCertificates(p.adb, 'EXAMPLE0SERIAL00', p.hands) };
}
const failed = (work: Promise<unknown>) =>
  work.then(
    () => Promise.reject(new Error('it did not refuse')),
    (e: unknown) => e as DeviceError,
  );

describe("a phone's user CAs, in its Settings", () => {
  for (const [language, words] of [
    ['English', undefined],
    ['Turkish, its buttons in capitals', TURKISH],
  ] as const)
    it(
      `puts one there, reads it by its SHA-256 and takes that one off alone, in ${language}`,
      fakeTimed(async () => {
        const { p, certs } = phone((f) => words && (f.words = words));
        expect(await certs.cannot('/w/ca.pem')).toBeUndefined();
        expect(certs.inSettings).toBe(true);
        expect(await certs.trusts(OURS, NAME)).toBe(false);
        expect(await certs.add('/w/ca.pem', OURS)).toMatch(
          /^installed in the phone's Settings app/,
        );
        expect(await certs.trusts(OURS, NAME)).toBe(true);
        // the file it was picked from is gone, and what was in front before is again
        expect([...p.files]).toEqual([]);
        expect(p.page).toBe('app');
        await certs.remove(OURS, NAME);
        expect(p.cas.map((c) => c.sha256)).toEqual([THEIRS, TWIN]);
        expect(await certs.trusts(OURS, NAME)).toBe(false);
        // one that is gone already is nothing to take off
        await certs.remove(OURS, NAME);
        expect(p.cas).toHaveLength(2);
        expect(p.page).toBe('app');
        expect(p.touched).not.toContain('CLEARED');
        expect(p.touched).not.toContain('NOTHING');
        expect(p.touched).not.toContain('THROUGH THE DRAWER');
        expect(p.sent.filter((c) => c.startsWith('su '))).toEqual([]);
      }),
    );

  it(
    'finds its file in a long Download folder, and its CA in a long list',
    fakeTimed(async () => {
      const { p, certs } = phone((f) => {
        for (let i = 0; i < 30; i++) f.files.set(`a${String(i).padStart(2, '0')}.pdf`, 'none');
        for (let i = 0; i < 20; i++) f.cas.push({ name: `Other ${i}`, sha256: THEIRS });
      });
      await certs.add('/w/ca.pem', OURS);
      expect(p.cas.at(-1)).toEqual({ name: NAME, sha256: OURS });
      expect(await certs.trusts(OURS, NAME)).toBe(true);
      await certs.remove(OURS, NAME);
      expect(p.cas).toHaveLength(22);
      expect(p.files.size).toBe(30);
    }),
  );

  it(
    'stops where the screen lock is asked, types nothing, and goes on at the picker once a person typed it',
    fakeTimed(async () => {
      const { p, certs } = phone((f) => (f.lock = true));
      const asks = await failed(certs.add('/w/ca.pem', OURS));
      expect(asks).toBeInstanceOf(PasscodeWanted);
      expect(asks.message).toMatch(
        /asks for its passcode to install the certificate: a person types/,
      );
      expect(p.page).toBe('lock');
      const { length } = p.sent;
      // the same call before it was typed opens nothing over the question
      expect(await certs.trusts(OURS, NAME)).toBe(false);
      expect(await failed(certs.add('/w/ca.pem', OURS))).toBeInstanceOf(PasscodeWanted);
      expect(p.page).toBe('lock');
      expect(p.sent.slice(length).filter((c) => /^(am|input)|force-stop/.test(c))).toEqual([]);
      // the picker comes with its drawer open over the files it was left at
      p.root = 'Downloads';
      p.typeLock(true);
      expect(await certs.trusts(OURS, NAME)).toBe(false);
      await certs.add('/w/ca.pem', OURS);
      expect(p.cas.at(-1)?.sha256).toBe(OURS);
      expect([...p.files]).toEqual([]);
      expect(p.touched).not.toContain('THROUGH THE DRAWER');
      expect(p.sent.some((c) => /input (text|keyevent)/.test(c))).toBe(false);
    }),
  );

  it(
    'takes back an install that waits for the screen lock with nothing left of it',
    fakeTimed(async () => {
      const { p, certs } = phone((f) => (f.lock = true));
      await failed(certs.add('/w/ca.pem', OURS));
      expect([...p.files.keys()]).toEqual([FILE]);
      await certs.remove(OURS, NAME);
      expect([...p.files]).toEqual([]);
      expect(p.page).toBe('app');
      expect(p.cas).toHaveLength(2);
    }),
  );

  it(
    "leaves another app's page that comes over it at any read untouched, and says what it is",
    fakeTimed(async () => {
      const walks = {
        reads: (c: AndroidCertificates) => c.trusts(OURS, NAME),
        adds: (c: AndroidCertificates) => c.add('/w/ca.pem', OURS),
        removes: (c: AndroidCertificates) => c.remove(OURS, NAME),
      };
      for (const [name, walk] of Object.entries(walks)) {
        const start = (f: FakeCertificateSettings) =>
          name !== 'adds' && f.cas.push({ name: NAME, sha256: OURS });
        const { p: whole, certs: calm } = phone(start);
        await walk(calm);
        expect(whole.reads, name).toBeGreaterThan(2);
        for (let at = 1; at <= whole.reads; at++) {
          const { p, certs } = phone((f) => {
            start(f);
            f.comes = at;
          });
          const e = await failed(walk(certs));
          expect(e, `${name}, read ${String(at)}`).toBeInstanceOf(AlertOver);
          expect(e.message).toContain(
            '"Someone is signing in" (com.example.account), with Deny and Allow',
          );
          expect(p.touched, `${name}, read ${String(at)}`).not.toContain('THE ALERT');
        }
      }
    }),
    60_000,
  );

  it(
    'waits for a banner to go from over a row, and touches it only then',
    fakeTimed(async () => {
      const { p, certs } = phone((f) => (f.banner = 6));
      expect(await certs.trusts(TWIN, NAME)).toBe(true);
      expect(p.touched).not.toContain('THE BANNER');
      const { p: stays, certs: covered } = phone((f) => (f.banner = 10_000));
      expect((await failed(covered.trusts(TWIN, NAME))).message).toContain(
        '(com.android.systemui)',
      );
      expect(stays.touched).toEqual([]);
    }),
  );

  it(
    'says what it did not find on a Settings it does not know, the file left for the hands that go on',
    fakeTimed(async () => {
      const { p, certs } = phone((f) => {
        f.words = { ...f.words };
        delete f.words.credentials_install;
      });
      const e = await failed(certs.add('/w/ca.pem', OURS));
      expect(e.code).toBe('UNSUPPORTED');
      expect(e.hint).toBeUndefined();
      expect(e.message).toBe(
        `the phone's Settings does not show "Install a certificate" where appdyno knows it; the file to pick is in Download, ${FILE}`,
      );
      expect([...p.files.keys()]).toEqual([FILE]);
      expect(p.touched).toEqual(['Encryption & credentials']);
      expect(certs.steps(`/sdcard/Download/${FILE}`)).toContain('CA certificate, Install anyway');
      await certs.remove(OURS, NAME);
      expect([...p.files]).toEqual([]);
    }),
  );
});
