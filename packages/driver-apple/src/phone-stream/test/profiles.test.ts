import { describe, expect, it } from 'vitest';
import { installedProfiles, queueProfile, removeProfile } from '../profiles.js';

const OURS = 'dev.appdyno.ca.0123456789abcdef';
const THEIRS = 'com.example.vpn';

/** The phone's own list of profiles, as iOS 27.2.1 answered it, and what it was asked. */
function phone(ids: string[], refuses?: string) {
  const asked: Record<string, unknown>[] = [];
  const ask = (m: Record<string, unknown>) => {
    asked.push(m);
    if (refuses && m.RequestType === refuses)
      return Promise.resolve({
        Status: 'Error',
        ErrorChain: [{ LocalizedDescription: 'Bu profil yüklenemez.', ErrorCode: 4001 }],
      });
    if (m.RequestType === 'GetProfileList')
      return Promise.resolve({
        Status: 'Acknowledged',
        OrderedIdentifiers: ids,
        ProfileMetadata: Object.fromEntries(
          ids.map((id) => [id, { PayloadUUID: `uuid of ${id}`, PayloadVersion: 3 }]),
        ),
      });
    return Promise.resolve({ Status: 'Acknowledged' });
  };
  return { ask, asked };
}

describe("a phone's configuration profiles", () => {
  it('are listed by their identifiers, none on a phone that has none', async () => {
    expect(await installedProfiles(phone([THEIRS, OURS]).ask)).toEqual([THEIRS, OURS]);
    expect(await installedProfiles(() => Promise.resolve({ Status: 'Acknowledged' }))).toEqual([]);
  });

  it('take one more by its bytes, which Settings then offers to install', async () => {
    const p = phone([]);
    await queueProfile(p.ask, '<plist>appdyno – Örnek</plist>');
    expect(p.asked).toEqual([
      { RequestType: 'InstallProfile', Payload: Buffer.from('<plist>appdyno – Örnek</plist>') },
    ]);
    await expect(queueProfile(phone([], 'InstallProfile').ask, 'x')).rejects.toThrow(
      'the phone refused InstallProfile: Bu profil yüklenemez.',
    );
  });

  it('lose the one named, by the id and version the phone holds it under, and no other', async () => {
    const p = phone([THEIRS, OURS]);
    expect(await removeProfile(p.ask, OURS)).toBe(true);
    const { ProfileIdentifier, ...rest } = p.asked[1] as { ProfileIdentifier: Buffer };
    expect(rest).toEqual({ RequestType: 'RemoveProfile' });
    const named = ProfileIdentifier.toString();
    expect(named).toContain(`<key>PayloadIdentifier</key><string>${OURS}</string>`);
    expect(named).toContain(`<key>PayloadUUID</key><string>uuid of ${OURS}</string>`);
    expect(named).toContain('<key>PayloadVersion</key><integer>3</integer>');
    expect(named).not.toContain(THEIRS);
    // one that is gone already, as a person removed it, is asked of nothing
    const gone = phone([THEIRS]);
    expect(await removeProfile(gone.ask, OURS)).toBe(false);
    expect(gone.asked).toEqual([{ RequestType: 'GetProfileList' }]);
    await expect(removeProfile(phone([OURS], 'RemoveProfile').ask, OURS)).rejects.toThrow(
      'the phone refused RemoveProfile',
    );
  });
});
