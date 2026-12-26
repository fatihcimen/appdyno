import { DeviceError } from '@appdyno/protocol';
import type { Devicectl } from './devicectl.js';

/** An App Group's id, taken in place of an app's for its data: its container is the group's. */
export const isGroup = (id: string) => id.startsWith('group.');

/**
 * The apps on the phone that devicectl lists in the App Group: a development-signed app, whose profile has the App Groups
 * capability with that group. None refuses, as devicectl's copy then fails with no word of why.
 */
export async function groupApps(ctl: Devicectl, group: string): Promise<string[]> {
  const j = await ctl.json([
    'device',
    'info',
    'apps',
    '--device',
    ctl.udid,
    '--include-app-group-identifiers',
  ]);
  const apps =
    (j.result as { apps?: { bundleIdentifier: string; appGroupIdentifiers?: string[] }[] }).apps ??
    [];
  const members = apps
    .filter((a) => a.appGroupIdentifiers?.includes(group))
    .map((a) => a.bundleIdentifier);
  if (members.length === 0)
    throw new DeviceError(
      'UNSUPPORTED',
      `no app on this phone is in the App Group ${group}: its container is reached for an app installed from Xcode or appdyno, signed for development with a profile that has the App Groups capability and this group`,
    );
  return members;
}
