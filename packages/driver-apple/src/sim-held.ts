import { existsSync, rmSync } from 'node:fs';
import { deviceState, Owner, type LaunchHolds, type LaunchOptions } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { z } from 'zod';
import { launchLanguage } from './manage.js';

const INSERT = 'DYLD_INSERT_LIBRARIES';

/** The name a network capture holds its probe by. */
export const NETWORK_PROBE = 'network';

/** A probe in an app: the library each launch inserts, and what it reads of its environment. */
const Probe = z.object({ lib: z.string(), env: z.record(z.string(), z.string()) });
export type Probe = z.infer<typeof Probe>;

/** What each launch of an app by this tool carries, by app and then by probe, and who answers for it. */
const Held = z.object({
  apps: z.record(z.string(), z.record(z.string(), Probe)),
  owner: Owner.optional(),
});

/** Kept on this Mac by simulator: nothing on the device holds a launch's environment for an app. */
const held = deviceState('sim-held', Held);

/** Environments, each over the one before but for the libraries each inserts: all of those, each once, in order. */
export function joinEnv(...envs: Record<string, string>[]): Record<string, string> {
  const libs = new Set(envs.flatMap((e) => e[INSERT]?.split(':').filter(Boolean) ?? []));
  const { [INSERT]: _, ...rest } = Object.assign({}, ...envs) as Record<string, string>;
  return libs.size > 0 ? { ...rest, [INSERT]: [...libs].join(':') } : rest;
}

/** What a launch of `app` by this tool carries: its language, the probes held in it, then what the launch adds. */
export function heldLaunch(udid: string, app: string, own: LaunchOptions = {}) {
  // a probe whose library has gone from this Mac is not in the app: its environment would say otherwise
  const probes = Object.values(held.read(udid)?.apps[app] ?? {}).filter((p) => existsSync(p.lib));
  return {
    args: [...launchLanguage(udid, app, own.language), ...(own.args ?? [])],
    env: joinEnv(...probes.map((p) => ({ ...p.env, [INSERT]: p.lib })), own.env ?? {}),
  };
}

/** Why a watch simulator's app takes none: each probe is built for iOS, the app for watchOS. */
export const WATCH_PROBES = "a watch simulator's app takes no probe: each is built for iOS";

/** The probes held in a simulator's apps: each put in by what reads it, all let go as a session's conditions are. */
export class HeldLaunches implements LaunchHolds {
  owner: Owner | undefined;

  /** `refused`: why this simulator's apps take no probe at all, which each hold says. */
  constructor(
    private readonly udid: string,
    readonly refused?: string,
  ) {}

  /**
   * `probe` goes into each launch of `app` by this tool from now on; the newest holder answers for all of them. One that
   * answers for none, as a command line, leaves them with the one that does, whose end lets them go.
   */
  hold(app: string, name: string, probe: Probe) {
    if (this.refused) throw new DeviceError('UNSUPPORTED', this.refused);
    held.update(this.udid, (now) => {
      const owner = this.owner ?? now?.owner;
      return {
        apps: { ...now?.apps, [app]: { ...now?.apps[app], [name]: probe } },
        ...(owner && { owner }),
      };
    });
  }

  drop(app: string, name: string) {
    held.update(this.udid, (now) => {
      const { [name]: _, ...left } = now?.apps[app] ?? {};
      const { [app]: __, ...others } = now?.apps ?? {};
      const apps = Object.keys(left).length > 0 ? { ...now?.apps, [app]: left } : others;
      return now && Object.keys(apps).length > 0 ? { ...now, apps } : undefined;
    });
  }

  holder() {
    const now = held.read(this.udid);
    return now && { owner: now.owner };
  }

  /** The apps whose launches carry the probe `name`. */
  appsWith(name: string) {
    return Object.entries(held.read(this.udid)?.apps ?? {}).flatMap(([app, probes]) =>
      name in probes ? [app] : [],
    );
  }

  /** Those let go stay in the apps that run: the frame probe's file goes, and with it gone that one stops writing. */
  letGo(capturing?: string) {
    const now = held.read(this.udid);
    const kept = capturing === undefined ? undefined : now?.apps[capturing]?.[NETWORK_PROBE];
    // with no holder to answer for it from here: its capture's stop lets it go
    if (capturing !== undefined && kept)
      held.write(this.udid, { apps: { [capturing]: { [NETWORK_PROBE]: kept } } });
    else held.remove(this.udid);
    return Object.entries(now?.apps ?? {}).flatMap(([app, probes]) =>
      Object.entries(probes)
        .filter(([name]) => !(kept && app === capturing && name === NETWORK_PROBE))
        .map(([name, { env }]) => {
          if (env.APPDYNO_PROBE_OUT) rmSync(env.APPDYNO_PROBE_OUT, { force: true });
          return `the ${name} probe in ${app}`;
        }),
    );
  }
}
