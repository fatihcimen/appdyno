import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { deviceState, installedApp, versionSaid, type Device } from '@appdyno/core';
import type { Installed } from '@appdyno/perf';
import { z } from 'zod';

/** The file each app on a device was installed from, where this tool knows: when it was made, and the install it is of. */
const installedFrom = deviceState(
  'installed-from',
  z.record(z.string(), z.object({ mark: z.string(), made: z.string() })),
);

/** What an install changes, in a few letters: the device's own word for it has this Mac's folders in it. */
const markOf = (installed: string) =>
  createHash('sha256').update(installed).digest('hex').slice(0, 12);

const read = async (device: Pick<Device, 'apps'>, app: string) => {
  const info = await installedApp(device.apps, app);
  const version = versionSaid(info);
  const installed = info && 'installed' in info ? info.installed : undefined;
  return { version, mark: installed === undefined ? undefined : markOf(installed) };
};

/** What a build writes in each package that is a folder: the folder's own day is its first build's. */
const WRITTEN = ['Info.plist', '_CodeSignature/CodeResources'];

/** When a package was made: a file's own day, and of an `.app` or an `.xcarchive` that of what its last build wrote. */
export const madeOf = (path: string) =>
  new Date(
    Math.max(
      ...[path, ...WRITTEN.map((f) => join(path, f))].map(
        (f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0,
      ),
    ),
  );

/** An app was just installed from a file made then: what is measured of it is named by that day until the next install. */
export async function noteInstalledFrom(
  device: Pick<Device, 'apps' | 'serial'>,
  app: string,
  made: Date,
) {
  const { mark } = await read(device, app);
  installedFrom.update(device.serial, (now = {}) => {
    const { [app]: _, ...others } = now;
    return mark ? { ...others, [app]: { mark, made: made.toISOString() } } : others;
  });
}

/** Which build of an app is on a device now: none where the device does not tell. */
export async function installedNow(
  device: Pick<Device, 'apps' | 'serial'>,
  app: string,
): Promise<Installed | undefined> {
  const { version, mark } = await read(device, app);
  if (!version && !mark) return undefined;
  const from = installedFrom.read(device.serial)?.[app];
  return {
    ...(version && { version }),
    ...(mark && { mark }),
    ...(mark && from?.mark === mark && { made: from.made }),
  };
}
