import type { Check } from '@appdyno/core';
import { phoneFacts, type Devicectl, type ListedPhone } from './devicectl.js';
import { loadPhoneStream } from './mirror-phone.js';
import type { PhoneStreamModule } from './phone-stream-port.js';
import { readProfile, type Profile } from './signing.js';
import { findPhoneSigning, type SigningSources } from './signing-find.js';

/** Below these a phone runs out during a run: an install and its data want room, a trace or a stream want charge. */
const LOW_FREE_BYTES = 2e9;
const LOW_BATTERY = 20;

const ok = (name: string, detail: string): Check => ({ name, ok: true, detail });
const warn = (name: string, detail: string, fix?: string): Check => ({
  name,
  ok: false,
  warn: true,
  detail,
  ...(fix && { fix }),
});
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** devicectl's details, the key Xcode 27 deprecates for `properties` with no word yet of the disk image in its place. */
type Details = ListedPhone & { deviceProperties?: { ddiServicesAvailable?: boolean } };

/** Pairing, Developer Mode and the developer disk image, by one read of devicectl's details. */
function detailChecks(d: Details, udid: string): Check[] {
  const { pairingState, developerModeStatus } = phoneFacts(d);
  const image = d.deviceProperties?.ddiServicesAvailable;
  return [
    pairingState === 'paired'
      ? ok('pairing', 'paired with this Mac')
      : warn('pairing', pairingState ?? 'not said', 'unlock the phone and tap Trust on it'),
    developerModeStatus === 'enabled'
      ? ok('developer mode', 'on')
      : warn(
          'developer mode',
          developerModeStatus ?? 'not said',
          'Settings, Privacy & Security, Developer Mode: the phone restarts and asks its passcode',
        ),
    image === true
      ? ok('developer disk image', 'mounted')
      : image === false
        ? warn(
            'developer disk image',
            'not mounted',
            `appdyno mounts it at its first use of the phone, as xcrun devicectl device info ddiServices --device ${udid} does`,
          )
        : warn('developer disk image', 'not said by this Xcode'),
  ];
}

/** Battery and free space, by the phone's own services, where this build has them. */
async function factChecks(load: () => Promise<PhoneStreamModule | undefined>, udid: string) {
  const stream = await load();
  if (!stream)
    return [
      warn('battery and free space', 'not read: this build has no phone stream, which reads them'),
    ];
  try {
    const { battery, freeBytes } = await stream.facts(udid);
    const low = battery && battery.level < LOW_BATTERY && !battery.charging;
    const free = freeBytes === undefined ? undefined : `${(freeBytes / 1e9).toFixed(1)} GB free`;
    return [
      !battery
        ? warn('battery', 'not said')
        : low
          ? warn('battery', `${String(battery.level)}%`, 'put it on a charger')
          : ok('battery', `${String(battery.level)}%${battery.charging ? ', charging' : ''}`),
      !free
        ? warn('free space', 'not said')
        : freeBytes !== undefined && freeBytes < LOW_FREE_BYTES
          ? warn(
              'free space',
              free,
              "make room on the phone: an app's install and its data need it",
            )
          : ok('free space', free),
    ];
  } catch (e) {
    return [warn('battery and free space', `not read: ${why(e)}`)];
  }
}

/**
 * What an iPhone needs before it is driven, read from it and changing nothing: its pairing, Developer Mode and developer
 * disk image by devicectl, its lock, and its battery and free space by lockdown. What cannot be read says so.
 */
export async function phoneReadiness(
  ctl: Pick<Devicectl, 'udid' | 'json' | 'lockState'>,
  load: () => Promise<PhoneStreamModule | undefined> = loadPhoneStream,
  /** Whether its lock screen is up, as its runner reads it: undefined where nothing reads it. */
  lockScreen: () => Promise<boolean | undefined> = () => Promise.resolve(undefined),
): Promise<Check[]> {
  const [details, lock, facts] = await Promise.all([
    ctl.json(['device', 'info', 'details', '--device', ctl.udid]).then(
      (r): Details => r.result ?? r,
      (e: unknown) => e,
    ),
    ctl.lockState().then(
      async (l) => {
        if (l.passcodeRequired) return warn('lock', 'locked behind its passcode', 'unlock it');
        const up = await lockScreen().catch(() => undefined);
        // devicectl says no passcode is wanted while the lock screen is up, or dark, as well
        if (up === undefined) return ok('lock', 'no passcode wanted');
        return up
          ? warn(
              'lock',
              'on its lock screen, which no passcode guards',
              'appdyno opens it before its next action, or as asked to unlock it',
            )
          : ok('lock', 'unlocked');
      },
      (e: unknown) => warn('lock', `not read: ${why(e)}`),
    ),
    factChecks(load, ctl.udid),
  ]);
  if (details instanceof Error || !details || typeof details !== 'object')
    return [warn('phone', `not read: ${why(details)}`, 'connect it by its cable and unlock it')];
  return [...detailChecks(details, ctl.udid), lock, ...facts];
}

/**
 * The profile that would sign the runner for the phone, read on this Mac and made by nobody: a look with a team named and
 * no profile would have Xcode make one from the account, which a reading never asks.
 */
export async function runnerProfile(
  udid: string,
  ask: { env?: NodeJS.ProcessEnv; sources?: SigningSources } = {},
): Promise<Check> {
  try {
    const found = await findPhoneSigning(udid, { ...ask, provision: false });
    if (!found.profile)
      return warn('runner profile', `none yet: ${found.said ?? 'none installed names this phone'}`);
    return profileCheck(await readProfile(found.profile));
  } catch (e) {
    return warn('runner profile', why(e));
  }
}

/** The profile that signs the runner, and how long it holds: a free team's lasts 7 days. */
export function profileCheck(p: Pick<Profile, 'appId' | 'team' | 'expires'>, now = Date.now()) {
  const days = p.expires ? Math.floor((Date.parse(p.expires) - now) / 86_400_000) : undefined;
  const detail = `${p.appId} (team ${p.team}), ${days === undefined ? 'no expiry' : days < 0 ? 'expired' : `expires in ${String(days)} days`}`;
  if (days !== undefined && days < 0)
    return warn('runner profile', detail, 'renew it in Xcode, Settings, Accounts');
  return days !== undefined && days < 7
    ? warn('runner profile', detail, 'renew it in Xcode before then')
    : ok('runner profile', detail);
}
