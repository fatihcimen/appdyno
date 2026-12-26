import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { nativeFile, run, stateDir } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { xcodeEnv } from './simctl.js';
import {
  chooseProfile,
  developmentIdentities,
  listIdentities,
  phoneSigningFromEnv,
  readProfile,
  USABLE_MS,
  whySkipped,
  type GivenSigning,
  type Identities,
  type PhoneSigning,
  type Profile,
} from './signing.js';
import { keptTeam, runnerIdFor, teamWords, xcodeTeams, type XcodeTeam } from './teams.js';

/** A profile with less than a day left is made again when a session opens the phone. */
export const RENEW_MS = 86_400_000;

type FoundProfile = Profile & { path: string };

/** What this Mac holds for signing, each read only but `provision`. A test gives its own. */
export type SigningSources = {
  profiles(): Promise<FoundProfile[]>;
  identities(): Promise<Identities>;
  teams(): Promise<XcodeTeam[] | undefined>;
  /** Xcode makes the runner's profile for the phone from the team's account. */
  provision(team: string, udid: string): Promise<void>;
};

/**
 * The phone's signing; `said`: what the first answer that uses it says of it; `failed`: why a renewal did not come, where
 * the profile it was to replace still signs. Without a profile it is still to be made.
 */
export type FoundSigning = Partial<PhoneSigning> & {
  team?: string;
  expires?: string;
  said?: string;
  failed?: string;
};

const PROFILE_DIRS = [
  'Library/Developer/Xcode/UserData/Provisioning Profiles',
  'Library/MobileDevice/Provisioning Profiles',
];

const within = (dir: string, end: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(end))
        .map((f) => join(dir, f))
    : [];

/**
 * The profiles installed for this user, and those Xcode embedded in what appdyno's own provisioning built, which it
 * may keep nowhere else; one that cannot be read is passed over.
 */
async function installedProfiles(): Promise<FoundProfile[]> {
  const files = [
    ...PROFILE_DIRS.flatMap((d) => within(join(homedir(), d), '.mobileprovision')),
    ...within(join(stateDir(), 'ios-provision', 'Build', 'Products'), '-iphoneos')
      .flatMap((d) => within(d, '.app'))
      .map((app) => join(app, 'embedded.mobileprovision'))
      .filter((f) => existsSync(f)),
  ];
  const read = await Promise.all(
    files.map((path) =>
      readProfile(path).then(
        (p) => ({ ...p, path }),
        () => undefined,
      ),
    ),
  );
  return read.filter((p) => p !== undefined);
}

/** Xcode's lines that say an account's limit was met, and what the limit is. */
const LIMITS: [RegExp, string][] = [
  [
    /maximum App ID limit|App IDs? limit/i,
    'a free team registers at most 10 app ids in 7 days; it frees up 7 days after the first of them',
  ],
  [
    /maximum number of (registered )?(devices|apps)|device limit/i,
    "the team's device or app limit is reached: a free team installs at most 3 apps of its own on a phone",
  ],
  [
    /no account|add a new account|not signed in|session (has )?expired/i,
    "Xcode has no signed-in account for the team: Xcode, Settings, Accounts, and sign in. Its password stays Xcode's",
  ],
];

/** What Xcode said when it could not provision, in its own first error line, with the limit where it named one. */
export function provisionFailed(team: string, said: string): DeviceError {
  const line =
    said
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^(error|❌)/i.test(l) || /error:/i.test(l)) ?? said.trim().split('\n')[0];
  const limit = LIMITS.find(([shape]) => shape.test(said))?.[1];
  return new DeviceError(
    'UNSUPPORTED',
    `Xcode could not provision the iPhone runner for team ${team}: ${line?.replace(/^error:\s*/i, '') ?? 'no word'}`,
    limit ??
      'open the runner in Xcode once to see what the account asks: ios/Appdyno.xcodeproj, scheme Runner',
  );
}

/** Xcode provisions the runner's own id for the phone from the team's account, and stores the profile with the others. */
async function xcodeProvision(team: string, udid: string) {
  await run(
    'xcodebuild',
    [
      'build-for-testing',
      '-project',
      nativeFile('ios', 'Appdyno.xcodeproj'),
      '-scheme',
      'Runner',
      // named, so that Xcode registers it with the team
      '-destination',
      `id=${udid}`,
      '-derivedDataPath',
      join(stateDir(), 'ios-provision'),
      '-allowProvisioningUpdates',
      '-allowProvisioningDeviceRegistration',
      `DEVELOPMENT_TEAM=${team}`,
      'CODE_SIGN_STYLE=Automatic',
      // the project signs to run locally; a profile is made only for a development identity
      'CODE_SIGN_IDENTITY=Apple Development',
      `PRODUCT_BUNDLE_IDENTIFIER=${runnerIdFor(team)}`,
      '-quiet',
    ],
    { env: xcodeEnv(), timeout: 1_800_000, maxBuffer: 64 * 1024 * 1024 },
  ).catch((e: unknown) => {
    const { stdout = '', stderr = '' } = e as { stdout?: string; stderr?: string };
    throw provisionFailed(team, `${stderr}\n${stdout}`.trim() || String(e));
  });
}

export const MAC_SIGNING: SigningSources = {
  profiles: installedProfiles,
  identities: async () => developmentIdentities(await listIdentities()),
  teams: xcodeTeams,
  provision: xcodeProvision,
};

/** A team a person named, and where: never one found by itself. */
export function namedTeam(given: GivenSigning | undefined, env: NodeJS.ProcessEnv) {
  if (given?.team) return { team: given.team, by: 'as the program gave it' };
  if (env.APPDYNO_IOS_TEAM)
    return { team: env.APPDYNO_IOS_TEAM, by: 'as APPDYNO_IOS_TEAM names it' };
  const kept = keptTeam.read();
  return kept && { team: kept.team, by: 'as chosen with appdyno ios team' };
}

const ASK_TEAM =
  'ask your person which team signs it, then: appdyno ios team <id> (kept until appdyno ios team --forget)';

const several = (ids: string[], where: string, skipped = '') =>
  new DeviceError(
    'UNSUPPORTED',
    `no team chosen for the iPhone runner, and ${where} more than one: ${ids.join(', ')}${skipped}. appdyno never guesses one`,
    ASK_TEAM,
  );

const noTeam = (skipped: string) =>
  new DeviceError(
    'UNSUPPORTED',
    `no signing for the iPhone runner: no development profile on this Mac that names the phone signs${skipped}, and Xcode's accounts hold no team. The phone's own accessibility service reads and presses without one`,
    'add an Apple ID in Xcode, Settings, Accounts (a free one will do); or set APPDYNO_IOS_PROFILE to a profile',
  );

const days = (expires: string | undefined, now: number) =>
  expires ? Math.max(0, Math.round((Date.parse(expires) - now) / 86_400_000)) : undefined;

/**
 * The phone's signing, in this order: a profile a program or APPDYNO_IOS_PROFILE gives; the team a person named (in
 * code, APPDYNO_IOS_TEAM, or `appdyno ios team`), whose installed profile is used while it has a day left and is
 * made again by Xcode when not; with no team named, an installed profile, when every one that fits is of one team; else
 * the only team Xcode holds, said and kept. Several teams are never guessed among: refused with their ids.
 * `provision: false` changes nothing: what would be made is said instead.
 */
export async function findPhoneSigning(
  udid: string,
  ask: {
    given?: GivenSigning;
    env?: NodeJS.ProcessEnv;
    provision?: boolean;
    sources?: SigningSources;
    now?: number;
  } = {},
): Promise<FoundSigning> {
  const { given, env = process.env, sources = MAC_SIGNING, now = Date.now() } = ask;
  const explicit = given?.profile ? given : phoneSigningFromEnv(env);
  if (explicit?.profile) return explicit;
  const named = namedTeam(given, env);
  const identities = await sources.identities();
  const ofTeam = (await sources.profiles()).filter((p) => !named || p.team === named.team);
  const fits = ofTeam.filter((p) => chooseProfile([p], udid, identities.valid, now + USABLE_MS));
  // what names the phone and signs nothing, said where no profile signs
  const passed = whySkipped(ofTeam, udid, identities, now);
  const skipped = passed.length ? ` (passed over: ${passed.join('; ')})` : '';
  const fitTeams = [...new Set(fits.map((p) => p.team))];
  if (!named && fitTeams.length > 1) throw several(fitTeams, 'the profiles that fit are of');
  const signingOf = (p: FoundProfile, said?: string): FoundSigning => ({
    profile: p.path,
    team: p.team,
    ...(p.expires && { expires: p.expires }),
    ...(said && { said }),
  });
  const fresh = chooseProfile(fits, udid, identities.valid, now + RENEW_MS);
  if (fresh) return signingOf(fresh);
  const expiring = chooseProfile(fits, udid, identities.valid, now + USABLE_MS);
  const teams = await sources.teams();
  let team = named;
  if (!team) {
    const only = teams?.length === 1 ? teams[0] : undefined;
    // a profile of another team than the only one Xcode holds: two could sign, and neither is guessed
    if (only && (!expiring || expiring.team === only.id))
      team = { team: only.id, by: "found in Xcode's accounts" };
    else if (expiring)
      return signingOf(
        expiring,
        `the runner's profile expires within a day, and no team is named to renew it: ${ASK_TEAM}`,
      );
    else if (teams && teams.length > 1)
      throw several(
        teams.map((t) => t.id),
        "Xcode's accounts hold",
        skipped,
      );
    else throw noTeam(skipped);
  }
  const known = teams?.find((t) => t.id === team.team);
  if (teams && !known)
    throw new DeviceError(
      'UNSUPPORTED',
      `team ${team.team} (${team.by}) is not in Xcode's accounts${teams.length ? `, which hold ${teams.map((t) => t.id).join(', ')}` : ''}`,
      'add its Apple ID in Xcode, Settings, Accounts, or name another: appdyno ios team <id>',
    );
  const words = teamWords({ id: team.team, ...(known && { free: known.free }) });
  if (ask.provision === false)
    return {
      team: team.team,
      said: `${expiring ? 'renewed' : 'provisioned'} by Xcode for ${words} at first use${skipped}`,
    };
  // what is wanted is the profile: a build that stops after Xcode made it has done its part
  const failed = await sources.provision(team.team, udid).then(
    () => undefined,
    (e: unknown) => (e instanceof Error ? e : new Error('Xcode could not provision the runner')),
  );
  const made = chooseProfile(
    (await sources.profiles()).filter((p) => p.team === team.team),
    udid,
    (await sources.identities()).valid,
    now + RENEW_MS,
  );
  // Xcode keeps a profile while it is valid: the one with hours left still signs, and the next open asks again
  if (!made && expiring) {
    const why = failed?.message ?? 'Xcode made no newer profile';
    return {
      ...signingOf(
        expiring,
        `the runner's signing could not be renewed (${why}); its profile signs until ${expiring.expires ?? 'it ends'}`,
      ),
      failed: why,
    };
  }
  if (!made && failed)
    throw failed instanceof DeviceError && skipped
      ? new DeviceError(failed.code, `${failed.message}${skipped}`, failed.hint)
      : failed;
  if (!named && made) keptTeam.write(team.team);
  if (!made)
    throw new DeviceError(
      'UNSUPPORTED',
      `Xcode provisioned for ${words}, and no profile it made names the phone ${udid} with an identity in the keychain${skipped}`,
      'open ios/Appdyno.xcodeproj in Xcode, scheme Runner, with the phone chosen: it says what the account lacks',
    );
  const left = days(made.expires, now);
  return signingOf(
    made,
    expiring
      ? `the runner's signing was renewed (${words}${left === undefined ? '' : `, ${left} days`})`
      : `signing the runner with ${words}, ${team.by}${left === undefined ? '' : `; its profile lasts ${left} days and is renewed by itself`}`,
  );
}
