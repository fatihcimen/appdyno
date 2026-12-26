import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { ListedApp } from './sim-data.js';

/**
 * How long a look at a booted clone's apps goes on, and how often it lists them. With its records of the apps forgotten,
 * a clone lists them in its own folder at the first look after its boot, at a load of 200 too.
 */
export const settleTimes = { boundMs: 120_000, everyMs: 1_000 };

/**
 * A clone's records of its apps forgotten, shut down, which LaunchServices then makes anew of the apps in its own folder
 * at its next boot. Kept, they are its base's: each app runs from the base's folder and keeps its data there, for every
 * clone of it alike, and one the base has since replaced fails to launch. The records of the system's own apps stay.
 */
export function forgetApps(folder: string) {
  const db = join(folder, 'data/var/db/lsd');
  let names: string[];
  try {
    names = readdirSync(db);
  } catch {
    return;
  }
  for (const name of names)
    if (/^com\.apple\.LaunchServices-.+\.csstore$/.test(name))
      rmSync(join(db, name), { force: true });
}

type AppList = () => Promise<Record<string, ListedApp>>;

/**
 * The apps a person installed on the simulator `id` that it lists in another's folder, each with its path, once a list
 * shows all of them in its own where `own` is asked, else at the first list: an app listed elsewhere runs from there and
 * keeps its data there. A list that fails is looked at again; refused past the bound, naming what is still elsewhere.
 */
export async function appsElsewhere(list: AppList, id: string, own = false) {
  const ends = Date.now() + settleTimes.boundMs;
  for (;;) {
    let why: string;
    try {
      const elsewhere = Object.entries(await list()).flatMap(([app, a]) =>
        a.ApplicationType === 'User' && !a.Path?.includes(`/Devices/${id}/`)
          ? [`${app} at ${a.Path ?? 'no path'}`]
          : [],
      );
      if (!own || elsewhere.length === 0) return elsewhere;
      why = `${id} still lists ${elsewhere.join(', ')}, not in its own folder`;
    } catch (e) {
      why = `simctl listapps ${id} failed: ${(e as Error).message}`;
    }
    if (Date.now() >= ends)
      throw new DeviceError(
        'TIMEOUT',
        `${why}, ${String(Math.round(settleTimes.boundMs / 1_000))} s after its boot`,
        'an app listed in another folder runs from there and keeps its data there',
      );
    await sleep(settleTimes.everyMs);
  }
}
