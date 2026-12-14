import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { deviceState, readState, run, stateDir, writeState } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { parsePlist } from './usbmux.js';

/**
 * A team Xcode's accounts hold: its id, and whether it is a free Personal Team. Answers and files name a team by its id
 * alone; its name, a person's own or their company's, is read only for the person's own window, which says it as Xcode does.
 */
export type XcodeTeam = { id: string; free: boolean; name?: string };

/** A team's id as Apple gives it. */
export const TEAM_ID = /^[A-Z0-9]{10}$/;

/**
 * The teams in Xcode's preferences, from `defaults export com.apple.dt.Xcode -`: every account's, once each. Undefined
 * where they cannot be read, so the person is asked for an id as before.
 */
export function teamsIn(xml: string, named = false): XcodeTeam[] | undefined {
  try {
    const prefs = parsePlist(xml) as Record<string, unknown>;
    const byAccount = prefs.IDEProvisioningTeamByIdentifier;
    if (!byAccount || typeof byAccount !== 'object') return undefined;
    const teams = new Map<string, XcodeTeam>();
    for (const list of Object.values(byAccount))
      for (const t of Array.isArray(list) ? (list as Record<string, unknown>[]) : []) {
        const id = typeof t.teamID === 'string' ? t.teamID : '';
        // a boolean in the file; 0 or 1 where another writer put a number
        const free = t.isFreeProvisioningTeam === true || t.isFreeProvisioningTeam === 1;
        const name = named && typeof t.teamName === 'string' ? t.teamName.trim() : '';
        if (TEAM_ID.test(id))
          teams.set(id, {
            id,
            free: free || teams.get(id)?.free === true,
            ...((name || teams.get(id)?.name) && { name: name || teams.get(id)?.name }),
          });
      }
    return [...teams.values()];
  } catch {
    return undefined;
  }
}

/** Xcode's teams, read only: Xcode need not be running. `named` for the person's own window alone. */
export const xcodeTeams = (named = false): Promise<XcodeTeam[] | undefined> =>
  run('defaults', ['export', 'com.apple.dt.Xcode', '-'], {
    timeout: 10_000,
    maxBuffer: 64 * 1024 * 1024,
  }).then(
    ({ stdout }) => teamsIn(stdout, named),
    () => undefined,
  );

/** A team as answers name it. */
export const teamWords = (t: { id: string; free?: boolean }) =>
  t.free ? `Personal Team ${t.id} (free)` : `team ${t.id}`;

/** The team a person chose for the runner's signing, kept until they forget it. */
const Kept = z.object({ team: z.string().regex(TEAM_ID), chosen: z.string() });
export type KeptTeam = z.infer<typeof Kept>;

const keptFile = () => join(stateDir(), 'ios-signing.json');

export const keptTeam = {
  read: () => readState(keptFile(), Kept),
  write: (team: string, now = new Date()) =>
    writeState(keptFile(), Kept.parse({ team, chosen: now.toISOString() })),
  forget: () => rmSync(keptFile(), { force: true }),
};

/** A team id as a person typed it: upper case, refused unless it has an id's shape. */
export function teamIdOf(said: string): string {
  const id = said.trim().toUpperCase();
  if (!TEAM_ID.test(id))
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `${said} is not a team id: it has 10 letters and digits`,
      'appdyno ios team lists the teams Xcode holds',
    );
  return id;
}

/**
 * The runner's own id under a team: an explicit app id belongs to one team for ever, so each team has its own, fixed,
 * and a free team's few new ids a week are spent once.
 */
export const runnerIdFor = (team: string) => `dev.appdyno.runner.${team.toLowerCase()}`;

/**
 * A runner signed for a phone on this Mac, by a session or `appdyno ios build`: the phone is then driven by it.
 * `expires`: its profile's; `failed`: what the last renewal met, until one succeeds.
 */
export const phoneRunner = deviceState(
  'iphone-runner',
  z.object({
    team: z.string().optional(),
    expires: z.string().optional(),
    failed: z.string().optional(),
    /** When it last answered on the phone. */
    hello: z.string().optional(),
    /** When the phone last refused to start it until a person trusts its developer, as it does a free team's. */
    untrusted: z.string().optional(),
  }),
);
