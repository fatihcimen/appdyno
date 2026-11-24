import type { Check } from '@appdyno/core';
import type { DeviceError } from '@appdyno/protocol';
import {
  findPhoneSigning,
  MAC_SIGNING,
  namedTeam,
  type FoundSigning,
  type SigningSources,
} from './signing-find.js';
import {
  certificateWords,
  developmentIdentities,
  listIdentities,
  NEW_CERTIFICATE,
  phoneSigningFromEnv,
  readProfile,
} from './signing.js';
import { phoneRunner, teamWords } from './teams.js';

const DAY_MS = 86_400_000;

/**
 * What `doctor` says of a phone's signing, by reads alone: what a session would provision is said, never made. A team
 * that renews its profile by itself warns only when its last renewal failed or under a day is left; a profile nothing
 * renews warns from 30 days, as there is time then to make another.
 */
export async function signingCheck(
  udid: string | undefined,
  now = Date.now(),
  sources: SigningSources = MAC_SIGNING,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Check> {
  const name = udid ? `iPhone ${udid}` : 'iPhone signing';
  try {
    const found: FoundSigning | undefined = udid
      ? await findPhoneSigning(udid, { provision: false, sources, env, now })
      : phoneSigningFromEnv(env);
    if (!found?.profile) return { name, ok: true, detail: found?.said ?? 'none' };
    const profile = await readProfile(found.profile);
    const days = profile.expires
      ? Math.floor((Date.parse(profile.expires) - now) / DAY_MS)
      : undefined;
    const ids = found.keychain
      ? developmentIdentities(await listIdentities(found.keychain))
      : await sources.identities();
    const identity = profile.certSha1.some((h) => ids.valid.has(h));
    const unusable = profile.certSha1.some((h) => ids.unusable.has(h));
    const inProfile = !udid || profile.devices.includes(udid);
    const teams = await sources.teams();
    const team = teams?.find((t) => t.id === profile.team);
    // its own team, named or the only one Xcode holds, makes it again: never another
    const renews =
      !phoneSigningFromEnv(env) &&
      (namedTeam(undefined, env)?.team === profile.team ||
        (teams?.length === 1 && team !== undefined));
    const failed = udid ? phoneRunner.read(udid)?.failed : undefined;
    const late = days !== undefined && days < (renews ? 1 : 30);
    return {
      name,
      ok: identity && inProfile && (days === undefined || days > 0),
      ...((late || failed) && { warn: true }),
      detail: `${profile.appId} (${teamWords({ id: profile.team, ...(team && { free: team.free }) })}), ${renews ? 'renews by itself, ' : ''}${days === undefined ? 'no expiry' : `expires in ${days} days`}, ${identity ? 'identity in the keychain' : unusable ? `no identity of the profile in the keychain signs: ${certificateWords(ids, profile.certSha1)}` : 'no identity of the profile in the keychain'}${inProfile ? '' : ', phone not in the profile'}${failed ? `; its last renewal failed: ${failed}` : ''}`,
      ...(!identity && {
        fix: unusable
          ? NEW_CERTIFICATE
          : "import the profile's development certificate into the keychain",
      }),
      ...(!inProfile && { fix: "add the phone's UDID to the profile and download it again" }),
      ...(identity &&
        inProfile &&
        late &&
        !renews && {
          fix: `name its team to renew it by itself: appdyno ios team ${profile.team}`,
        }),
    };
  } catch (e) {
    return {
      name,
      ok: false,
      warn: true,
      detail: (e as DeviceError).message,
      ...((e as DeviceError).hint && { fix: (e as DeviceError).hint }),
    };
  }
}
