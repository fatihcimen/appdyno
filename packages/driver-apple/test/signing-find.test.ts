import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceError } from '@appdyno/protocol';
import { signingCheck } from '../src/signing-check.js';
import { findPhoneSigning, provisionFailed, type SigningSources } from '../src/signing-find.js';
import { keptTeam, runnerIdFor, teamIdOf, teamsIn, type XcodeTeam } from '../src/teams.js';
import type { Profile } from '../src/signing.js';
import { plistXml } from '../src/usbmux.js';

const UDID = '00001234-0123456789ABCDEF';
const NOW = Date.parse('2026-11-02T00:00:00Z');
const DAY = 86_400_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();
// made-up ids
const A = 'AAAAA11111';
const B = 'BBBBB22222';

type P = Profile & { path: string };
const refusal = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('not refused');
    },
    (e: unknown) => e as DeviceError,
  );
const profile = (team: string, appId = '*', expires = at(300 * DAY)): P => ({
  team,
  appId,
  certSha1: ['MINE'],
  devices: [UDID],
  expires,
  path: `/profiles/${team}-${appId}-${expires}`,
});
/** What Xcode makes for a team: the runner's profile under its own id, and the test app's beside it. */
const madeFor = (team: string) => [
  profile(team, `${runnerIdFor(team)}.xctrunner`, at(7 * DAY)),
  profile(team, runnerIdFor(team), at(7 * DAY)),
];

function mac(o: { profiles?: P[]; teams?: XcodeTeam[] }) {
  let installed = [...(o.profiles ?? [])];
  const provision = vi.fn((team: string) => {
    installed = [...installed, ...madeFor(team)];
    return Promise.resolve();
  });
  const sources: SigningSources = {
    profiles: () => Promise.resolve(installed),
    identities: () => Promise.resolve(new Set(['MINE'])),
    teams: () => Promise.resolve(o.teams),
    provision,
  };
  const find = (more: Parameters<typeof findPhoneSigning>[1] = {}) =>
    findPhoneSigning(UDID, { env: {}, sources, now: NOW, ...more });
  return { find, provision };
}

describe('the team that signs an iPhone runner', () => {
  beforeEach(() => keptTeam.forget());

  it('takes a profile a program or APPDYNO_IOS_PROFILE gives over everything, and makes nothing', async () => {
    const { find, provision } = mac({ teams: [{ id: A, free: true }] });
    await expect(find({ given: { profile: '/mine.mobileprovision' } })).resolves.toEqual({
      profile: '/mine.mobileprovision',
    });
    await expect(find({ env: { APPDYNO_IOS_PROFILE: '/env.mobileprovision' } })).resolves.toEqual({
      profile: '/env.mobileprovision',
    });
    expect(provision).not.toHaveBeenCalled();
  });

  it('uses the only team Xcode holds, says so, keeps it, and asks Xcode once', async () => {
    const { find, provision } = mac({ teams: [{ id: A, free: true }] });
    const found = await find();
    expect(provision).toHaveBeenCalledExactlyOnceWith(A, UDID);
    expect(found.profile).toContain(`${runnerIdFor(A)}.xctrunner`);
    expect(found.said).toBe(
      `signing the runner with Personal Team ${A} (free), found in Xcode's accounts; its profile lasts 7 days and is renewed by itself`,
    );
    expect(keptTeam.read()?.team).toBe(A);
    // the next open finds what Xcode made, and asks nothing
    await expect(find()).resolves.not.toHaveProperty('said');
    expect(provision).toHaveBeenCalledOnce();
  });

  it("never guesses between two of Xcode's teams: refused with both ids, nothing made", async () => {
    const { find, provision } = mac({
      teams: [
        { id: A, free: false },
        { id: B, free: true },
      ],
    });
    const refused = await refusal(find());
    expect(refused.message).toContain(`hold more than one: ${A}, ${B}`);
    expect(refused.hint).toContain('appdyno ios team <id>');
    expect(provision).not.toHaveBeenCalled();
  });

  it('never guesses between the profiles of two teams either, though Xcode holds one', async () => {
    const { find, provision } = mac({
      profiles: [profile(A), profile(B)],
      teams: [{ id: A, free: false }],
    });
    await expect(find()).rejects.toThrow(`the profiles that fit are of more than one: ${A}, ${B}`);
    expect(provision).not.toHaveBeenCalled();
  });

  it("takes the team named, in code, APPDYNO_IOS_TEAM or kept, and only that team's profiles", async () => {
    const both = {
      profiles: [profile(A), profile(B)],
      teams: [
        { id: A, free: false },
        { id: B, free: false },
      ],
    };
    expect((await mac(both).find({ given: { team: B } })).team).toBe(B);
    expect((await mac(both).find({ env: { APPDYNO_IOS_TEAM: A } })).team).toBe(A);
    keptTeam.write(B);
    expect((await mac(both).find()).team).toBe(B);
    // a kept team with no profile of its own is provisioned, though another team's fits
    const other = mac({ profiles: [profile(A)], teams: both.teams });
    const found = await other.find();
    expect(other.provision).toHaveBeenCalledWith(B, UDID);
    expect(found.said).toContain(`team ${B}, as chosen with appdyno ios team`);
  });

  it('a team named that Xcode does not hold is refused before any build', async () => {
    const { find, provision } = mac({ teams: [{ id: A, free: false }] });
    await expect(find({ env: { APPDYNO_IOS_TEAM: B } })).rejects.toThrow(
      `team ${B} (as APPDYNO_IOS_TEAM names it) is not in Xcode's accounts, which hold ${A}`,
    );
    expect(provision).not.toHaveBeenCalled();
  });

  it('renews a profile with under a day left, once, and says so in one line', async () => {
    const { find, provision } = mac({
      profiles: [profile(A, `${runnerIdFor(A)}.xctrunner`, at(20 * 3_600_000))],
      teams: [{ id: A, free: true }],
    });
    const renewed = await find();
    expect(provision).toHaveBeenCalledOnce();
    expect(renewed.said).toBe(
      `the runner's signing was renewed (Personal Team ${A} (free), 7 days)`,
    );
    expect(renewed.expires).toBe(at(7 * DAY));
    await find();
    expect(provision).toHaveBeenCalledOnce();
  });

  it('keeps the profile that still signs where a renewal brings none, and says why', async () => {
    const soon = profile(A, `${runnerIdFor(A)}.xctrunner`, at(20 * 3_600_000));
    const none = mac({ profiles: [soon], teams: [{ id: A, free: true }] });
    none.provision.mockResolvedValueOnce(undefined);
    expect(await none.find()).toMatchObject({
      profile: soon.path,
      failed: 'Xcode made no newer profile',
      said: expect.stringContaining("the runner's signing could not be renewed") as unknown,
    });
    const refused = mac({ profiles: [soon], teams: [{ id: A, free: true }] });
    refused.provision.mockRejectedValueOnce(provisionFailed(A, 'error: No Account for Team'));
    expect((await refused.find()).failed).toContain('No Account for Team');
  });

  it('with no team to renew it, a profile with under a day left is used and says what to do', async () => {
    const { find, provision } = mac({
      profiles: [profile(A, '*', at(5 * 3_600_000))],
      teams: [
        { id: A, free: false },
        { id: B, free: false },
      ],
    });
    const found = await find();
    expect(found.team).toBe(A);
    expect(found.said).toContain('no team is named to renew it');
    expect(provision).not.toHaveBeenCalled();
  });

  it('takes the profile a build made though the build stopped after it, and else says what Xcode said', async () => {
    const { find, provision } = mac({ teams: [{ id: A, free: false }] });
    provision.mockImplementationOnce(async (team: string) => {
      await provision(team);
      throw provisionFailed(team, 'error: Build input file cannot be found');
    });
    expect((await find()).team).toBe(A);
    keptTeam.forget();
    const none = mac({ teams: [{ id: A, free: false }] });
    none.provision.mockRejectedValueOnce(provisionFailed(A, 'error: No Account for Team'));
    const refused = await refusal(none.find());
    expect(refused.message).toContain(`for team ${A}: No Account for Team`);
    expect(refused.hint).toContain('Settings, Accounts');
    expect(keptTeam.read()).toBeUndefined();
  });

  it('provision: false makes nothing and says what a session would make', async () => {
    const { find, provision } = mac({ teams: [{ id: A, free: true }] });
    await expect(find({ provision: false })).resolves.toEqual({
      team: A,
      said: `provisioned by Xcode for Personal Team ${A} (free) at first use`,
    });
    expect(provision).not.toHaveBeenCalled();
    expect(keptTeam.read()).toBeUndefined();
  });

  it('with no profile and no team in Xcode, names the step only a person can do', async () => {
    const refused = await refusal(mac({ teams: [] }).find());
    expect(refused.hint).toContain('add an Apple ID in Xcode, Settings, Accounts');
  });

  it("quotes Xcode's error line, and the free team's limit where Xcode met one", () => {
    const said = [
      'note: Using new build system',
      "error: Your maximum App ID limit has been reached. You may create up to 10 App IDs every 7 days. (in target 'Runner' from project 'Appdyno')",
    ].join('\n');
    const e = provisionFailed(A, said);
    expect(e.message).toBe(
      `Xcode could not provision the iPhone runner for team ${A}: Your maximum App ID limit has been reached. You may create up to 10 App IDs every 7 days. (in target 'Runner' from project 'Appdyno')`,
    );
    expect(e.hint).toContain('10 app ids in 7 days');
  });
});

describe("Xcode's teams", () => {
  it('are read by id and free flag, every account once, and no name is kept', () => {
    const xml = plistXml({
      IDEProvisioningTeamByIdentifier: {
        'account-1': [
          {
            teamID: A,
            teamName: 'Someone (Personal Team)',
            isFreeProvisioningTeam: true,
            teamType: 'Individual',
          },
          { teamID: B, teamName: 'A Company', isFreeProvisioningTeam: false, teamType: 'Company' },
        ],
        'account-2': [{ teamID: B, teamName: 'A Company', isFreeProvisioningTeam: 0 }],
      },
    });
    expect(teamsIn(xml)).toEqual([
      { id: A, free: true },
      { id: B, free: false },
    ]);
    expect(JSON.stringify(teamsIn(xml))).not.toContain('Company');
    expect(teamsIn(plistXml({ Other: 1 }))).toBeUndefined();
    expect(teamsIn('not a plist')).toBeUndefined();
  });

  it('a team id is checked as typed, and its runner id is fixed and lower case', () => {
    expect(teamIdOf(' aaaaa11111 ')).toBe(A);
    expect(() => teamIdOf('ABC')).toThrow(/not a team id/);
    expect(runnerIdFor(A)).toBe('dev.appdyno.runner.aaaaa11111');
  });
});

describe("doctor's word on a phone's signing", () => {
  beforeEach(() => keptTeam.forget());
  const dir = mkdtempSync(join(tmpdir(), 'doctor-signing-'));
  /** A profile on disk as Xcode leaves it, its property list inside its signed bytes. */
  const onDisk = (team: string, appId: string, expires: string, cert: string): P => {
    const path = join(dir, `${team}-${expires}.mobileprovision`);
    writeFileSync(
      path,
      `0\u0080${plistXml({
        TeamIdentifier: [team],
        ExpirationDate: expires,
        Entitlements: { 'application-identifier': `${team}.${appId}` },
        DeveloperCertificates: [Buffer.from(cert).toString('base64')],
        ProvisionedDevices: [UDID],
      })}\u0000`,
    );
    return { ...profile(team, appId, expires), path, certSha1: [sha1(cert)] };
  };
  const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').toUpperCase();
  const sources = (profiles: P[], teams: XcodeTeam[]): SigningSources => ({
    profiles: () => Promise.resolve(profiles),
    identities: () => Promise.resolve(new Set([sha1('mine')])),
    teams: () => Promise.resolve(teams),
    provision: () => Promise.reject(new Error('doctor provisions nothing')),
  });

  it('never provisions: says what the first session would make', async () => {
    const check = await signingCheck(UDID, NOW, sources([], [{ id: A, free: true }]), {});
    expect(check).toMatchObject({
      ok: true,
      detail: `provisioned by Xcode for Personal Team ${A} (free) at first use`,
    });
  });

  it("warns of a free team's week only where nothing renews it", async () => {
    const week = onDisk(A, `${runnerIdFor(A)}.xctrunner`, at(5 * DAY + 3_600_000), 'mine');
    const renews = await signingCheck(UDID, NOW, sources([week], [{ id: A, free: true }]), {});
    expect(renews.detail).toBe(
      `${runnerIdFor(A)}.xctrunner (Personal Team ${A} (free)), renews by itself, expires in 5 days, identity in the keychain`,
    );
    expect(renews.warn).toBeUndefined();
    const two = [
      { id: A, free: true },
      { id: B, free: false },
    ];
    const alone = await signingCheck(UDID, NOW, sources([week], two), {});
    expect(alone).toMatchObject({
      warn: true,
      fix: `name its team to renew it by itself: appdyno ios team ${A}`,
    });
    expect(alone.detail).not.toContain('renews by itself');
    const named = await signingCheck(UDID, NOW, sources([week], two), { APPDYNO_IOS_TEAM: A });
    expect(named.warn).toBeUndefined();
  });
});
