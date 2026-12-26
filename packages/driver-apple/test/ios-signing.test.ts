import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { run } from '@appdyno/core';
import type { DeviceError } from '@appdyno/protocol';
import {
  chooseProfile,
  developmentIdentities,
  parseProfile,
  readProfile,
  signedRunner,
  phoneSigningFromEnv,
  phoneXctestrun,
  runnerAppId,
  runnerEntitlements,
  stampOf,
} from '../src/signing.js';
import { parsePlist, plistXml } from '../src/usbmux.js';

// no test asks this Mac's keychain
vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  run: vi.fn(),
}));

describe('iPhone runner signing', () => {
  it('reads a profile: team, app id without the team, certificate hashes, devices', () => {
    const der = Buffer.from('a certificate');
    const xml = plistXml({
      TeamIdentifier: ['TEAM123'],
      Entitlements: { 'application-identifier': 'TEAM123.com.example.UITests.xctrunner' },
      DeveloperCertificates: [der.toString('base64')],
      ProvisionedDevices: ['00001234-0123456789ABCDEF'],
    });
    expect(parseProfile(xml)).toEqual({
      team: 'TEAM123',
      appId: 'com.example.UITests.xctrunner',
      certSha1: [createHash('sha1').update(der).digest('hex').toUpperCase()],
      devices: ['00001234-0123456789ABCDEF'],
    });
  });

  it('writes minimal entitlements and an xctestrun with the runner as its own target', () => {
    const e = parsePlist(runnerEntitlements('T', 'a.b.xctrunner')) as Record<string, unknown>;
    expect(e['application-identifier']).toBe('T.a.b.xctrunner');
    expect(e['keychain-access-groups']).toEqual(['T.a.b.xctrunner']);
    const x = parsePlist(phoneXctestrun('/x/R.app', 'a.b.xctrunner')) as Record<
      string,
      Record<string, unknown>
    >;
    expect(x.Runner?.UITargetAppPath).toBe('/x/R.app');
    expect(x.Runner?.SystemAttachmentLifetime).toBe('keepNever');
    expect(stampOf('abcdef0123456789')).toBe('appdyno-abcdef012345');
  });

  it('takes signing from the environment when the profile is named; the keychain stays optional', () => {
    expect(phoneSigningFromEnv({})).toBeUndefined();
    expect(phoneSigningFromEnv({ APPDYNO_IOS_PROFILE: '/p' })).toEqual({ profile: '/p' });
    expect(
      phoneSigningFromEnv({
        APPDYNO_IOS_PROFILE: '/p',
        APPDYNO_IOS_KEYCHAIN: '/k',
        APPDYNO_IOS_KEYCHAIN_PASSWORD: 'x',
      }),
    ).toEqual({ profile: '/p', keychain: '/k', keychainPassword: 'x' });
  });

  it('names the runner under a wildcard and refuses another kind of profile', () => {
    expect(runnerAppId('*')).toBe('dev.appdyno.Runner.xctrunner');
    expect(runnerAppId('com.acme.*')).toBe('com.acme.appdynoRunner.xctrunner');
    expect(runnerAppId('a.b.xctrunner')).toBe('a.b.xctrunner');
    expect(() => runnerAppId('com.acme.app')).toThrow(/not a UI test runner/);
  });

  it('reads development identities only', () => {
    const ids = developmentIdentities(
      [
        '  1) 0FC83906708015C3A6C945013BA3ED9D86009B9F "Apple Distribution: ACME (AAAAAAAAAA)"',
        '  2) 80B0230F16A62BFA7309F044D5CD55C9576599A1 "Apple Development: Someone (BBBBB22222)"',
      ].join('\n'),
    );
    expect([...ids.valid]).toEqual(['80B0230F16A62BFA7309F044D5CD55C9576599A1']);
  });

  it('passes over an identity `security` lists as revoked or expired, even under -v, and says why', () => {
    // as `security find-identity -v -p codesigning` prints them: the status follows the name
    const ids = developmentIdentities(
      [
        '  1) 1111111111111111111111111111111111111111 "Apple Development: Someone (BBBBB22222)" (CSSMERR_TP_CERT_REVOKED)',
        '  2) 2222222222222222222222222222222222222222 "Apple Development: Someone (BBBBB22222)"',
        '  3) 3333333333333333333333333333333333333333 "iPhone Developer: Someone (BBBBB22222)" (CSSMERR_TP_CERT_EXPIRED)',
        '  4) 4444444444444444444444444444444444444444 "Apple Development: Someone (BBBBB22222)" (CSSMERR_TP_NOT_TRUSTED)',
        '     4 valid identities found',
      ].join('\n'),
    );
    expect([...ids.valid]).toEqual(['2222222222222222222222222222222222222222']);
    expect(Object.fromEntries(ids.unusable)).toEqual({
      '1111111111111111111111111111111111111111': 'revoked',
      '3333333333333333333333333333333333333333': 'expired',
      '4444444444444444444444444444444444444444': 'CSSMERR_TP_NOT_TRUSTED',
    });
  });

  describe('chooses the profile by itself', () => {
    const udid = '00001234-0123456789ABCDEF';
    const now = Date.parse('2026-11-02T00:00:00Z');
    const profile = (o: {
      path: string;
      appId: string;
      cert?: string;
      expires?: string;
      devices?: string[];
    }) => ({
      team: o.path.toUpperCase(),
      certSha1: [o.cert ?? 'MINE'],
      devices: o.devices ?? [udid],
      expires: o.expires ?? '2027-10-19T00:00:00Z',
      path: o.path,
      appId: o.appId,
    });
    const mine = new Set(['MINE']);

    it("takes Xcode's runner profile under our id, and never the test app's beside it", () => {
      const app = profile({ path: 'app', appId: 'dev.appdyno.runner.aaaaa11111' });
      const runner = profile({ path: 'runner', appId: 'dev.appdyno.runner.aaaaa11111.xctrunner' });
      expect(chooseProfile([app, runner], udid, mine, now)?.path).toBe('runner');
      expect(chooseProfile([app], udid, mine, now)).toBeUndefined();
    });

    it("never another app's runner, even with the identity at hand", () => {
      const company = profile({ path: 'company', appId: 'com.acme.app.UITests.xctrunner' });
      const team = profile({ path: 'personal', appId: '*' });
      expect(chooseProfile([company, team], udid, mine, now)?.path).toBe('personal');
      expect(chooseProfile([company], udid, mine, now)).toBeUndefined();
    });

    it('needs the phone, an identity and a profile still valid', () => {
      const p = { path: 'p', appId: '*' };
      expect(
        chooseProfile([profile({ ...p, devices: ['other'] })], udid, mine, now),
      ).toBeUndefined();
      expect(chooseProfile([profile({ ...p, cert: 'THEIRS' })], udid, mine, now)).toBeUndefined();
      expect(
        chooseProfile([profile({ ...p, expires: '2026-01-01T00:00:00Z' })], udid, mine, now),
      ).toBeUndefined();
    });

    it('is the same every time: broadest wildcard, latest expiry, then the path', () => {
      const a = profile({ path: 'a', appId: 'com.acme.*', expires: '2030-01-01T00:00:00Z' });
      const b = profile({ path: 'b', appId: '*', expires: '2027-01-01T00:00:00Z' });
      const c = profile({ path: 'c', appId: '*', expires: '2028-01-01T00:00:00Z' });
      const d = profile({ path: 'd', appId: '*', expires: '2028-01-01T00:00:00Z' });
      expect(chooseProfile([a, b, d, c], udid, mine, now)?.path).toBe('c');
    });
  });

  it('signs with no profile that has under an hour left, so a cached runner never outlives it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'signing-'));
    const path = join(dir, 'p.mobileprovision');
    const now = Date.parse('2026-11-02T00:00:00Z');
    // the property list stands whole in the signed file, between bytes of its own
    const file = (expires: string) =>
      writeFileSync(
        path,
        Buffer.concat([
          Buffer.from([0x30, 0x80, 0x06]),
          Buffer.from(
            plistXml({
              TeamIdentifier: ['AAAAA11111'],
              ExpirationDate: expires,
              Entitlements: { 'application-identifier': 'AAAAA11111.*' },
            }),
          ),
          Buffer.from([0x00, 0x00]),
        ]),
      );
    file('2026-11-02T00:30:00Z');
    await expect(signedRunner('/no/app', { profile: path }, dir, now)).rejects.toThrow(
      /expires on 2026-11-02T00:30:00Z/,
    );
    file('2026-11-01T00:00:00Z');
    await expect(signedRunner('/no/app', { profile: path }, dir, now)).rejects.toThrow(
      /expired on/,
    );
    await expect(readProfile(path)).resolves.toMatchObject({ team: 'AAAAA11111', appId: '*' });
  });

  it('signs with no identity the keychain lists revoked, though the profile given names it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'signing-'));
    const path = join(dir, 'p.mobileprovision');
    const cert = Buffer.from('old');
    const hash = createHash('sha1').update(cert).digest('hex').toUpperCase();
    writeFileSync(
      path,
      plistXml({
        TeamIdentifier: ['AAAAA11111'],
        ExpirationDate: '2027-11-02T00:00:00Z',
        Entitlements: { 'application-identifier': 'AAAAA11111.*' },
        DeveloperCertificates: [cert.toString('base64')],
      }),
    );
    vi.mocked(run).mockResolvedValueOnce({
      stdout: `  1) ${hash} "Apple Development: Someone (BBBBB22222)" (CSSMERR_TP_CERT_REVOKED)\n     1 valid identities found\n`,
    } as Awaited<ReturnType<typeof run>>);
    const refused = await signedRunner(
      '/no/app',
      { profile: path },
      dir,
      Date.parse('2026-11-02T00:00:00Z'),
    ).then(
      () => {
        throw new Error('signed');
      },
      (e: unknown) => e as DeviceError,
    );
    expect(refused.message).toContain(`that signs: ${hash.slice(0, 8)} revoked`);
    expect(refused.hint).toContain('new development certificate');
    expect(run).toHaveBeenCalledWith('security', ['find-identity', '-v', '-p', 'codesigning']);
  });
});
