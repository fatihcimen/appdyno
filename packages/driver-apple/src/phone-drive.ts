import { phoneSigningFromEnv, USABLE_MS, type GivenSigning } from './signing.js';
import { phoneRunner } from './teams.js';
import { lockdownValue } from './usbmux.js';

/** How an iPhone is driven: by appdyno's signed runner, or with nothing installed on it. */
export type Drive = 'bare' | 'runner';

/** The iOS from which a phone with no runner at hand is driven with nothing installed. */
export const BARE_FROM_IOS = 27;

/**
 * Whether a phone is driven by the runner whatever its iOS: signing a program or the environment names, or a runner
 * signed for it on this Mac, by a session or `appdyno ios build`, whose profile has more than an hour left.
 */
export function runnerAtHand(
  udid: string,
  given?: GivenSigning,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
) {
  if (given || phoneSigningFromEnv(env) || env.APPDYNO_IOS_TEAM) return true;
  const signed = phoneRunner.read(udid);
  return (
    signed !== undefined &&
    (signed.expires === undefined || Date.parse(signed.expires) > now + USABLE_MS)
  );
}

/** How a phone on `osVersion` is driven: bare from iOS 27 on, where no runner is at hand. */
export const driveOf = (atHand: boolean, osVersion: string | undefined): Drive =>
  !atHand && parseInt(osVersion ?? '', 10) >= BARE_FROM_IOS ? 'bare' : 'runner';

/** The phone's iOS, as lockdown says it on the cable with no session. */
export const phoneOs = (udid: string) => lockdownValue(udid, 'ProductVersion');

/** What the phone is, iPhone or iPad, as lockdown says it on the cable with no session. */
export const phoneKind = (udid: string) => lockdownValue(udid, 'DeviceClass');

/** Said once, where a session opens a phone with nothing installed. */
export const BARE_SAID =
  'driven with nothing installed: reads, touches, keys and the log work, a read in about 1.5 s where the signed runner takes 0.1 s; measuring and the STALE check need the runner: appdyno ios build';
