import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LYING } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { devicectlJson } from './devicectl.js';
import { assertUdid } from './simctl.js';

/** Xcode's device tool on one simulator, which Xcode 27's reaches: its JSON result. */
export type SimCtl = (args: string[]) => Promise<Record<string, unknown>>;

/** One this Mac has not got is refused at once: devicectl looks for it 2 s first. */
export const simCtl =
  (udid: string): SimCtl =>
  (args) =>
    existsSync(join(homedir(), 'Library/Developer/CoreSimulator/Devices', assertUdid(udid)))
      ? devicectlJson([...args, '--device', udid])
      : Promise.reject(new DeviceError('NOT_FOUND', `no simulator ${udid} on this Mac`));

/** What devicectl cannot do where it does not reach a simulator, as Xcode 26's, in the words a refusal takes. */
export const unreached = (what: string) => (e: unknown) => {
  throw new DeviceError(
    'UNSUPPORTED',
    `${what} is set by devicectl, which could not reach this simulator: ${(e as Error).message}`,
  );
};

/** A simulator lying flat, as devicectl names it and as `orientation` takes it. */
export const FLAT = { faceUp: 'face_up', faceDown: 'face_down' } as const;
export type Flat = (typeof LYING)[number];

/** How the simulator lies, where it lies flat: its screen stays as it stood, which the runner reads. */
export async function lyingFlat(ctl: SimCtl): Promise<Flat | undefined> {
  const j = await ctl(['device', 'orientation', 'get']).catch(() => undefined);
  const now = (j?.result as { deviceOrientation?: string } | undefined)?.deviceOrientation;
  return now === 'faceUp' || now === 'faceDown' ? FLAT[now] : undefined;
}

export async function layFlat(ctl: SimCtl, flat: Flat) {
  await ctl(['device', 'orientation', 'set', flat === 'face_up' ? 'faceUp' : 'faceDown']).catch(
    unreached(flat),
  );
}

/** Whether Face ID or Touch ID is enrolled, as devicectl reads every kind the simulator has. */
export async function enrolled(ctl: SimCtl) {
  const j = await ctl(['device', 'settings', 'biometrics']).catch(unreached('enrolment'));
  const kinds = (j.result as { biometrics?: { enabled?: boolean }[] } | undefined)?.biometrics;
  return kinds?.some((k) => k.enabled) ? 'on' : 'off';
}

export async function enrol(ctl: SimCtl, value: string) {
  if (value !== 'on' && value !== 'off')
    throw new DeviceError('INVALID_ARGUMENT', `enrolment: on or off, not ${value}`);
  await ctl(['device', 'settings', 'biometrics', value === 'on' ? '--enable' : '--disable']);
}
