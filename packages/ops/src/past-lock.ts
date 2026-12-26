import type { SettingName } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Session } from './session.js';

/**
 * The device was found locked within a call: a saved passcode opens it and the call goes on (true); a lock nothing
 * opens is the person's, told unasked.
 */
export async function unlocked(s: Session) {
  if (await s.unlock?.()) return true;
  s.personNeeded?.('a passcode');
  return false;
}

/**
 * A read or a change of the phone's Settings app that met its lock screen, as a restart for its language leaves it:
 * opened by the saved passcode where one is, and done again, which reads first and changes only what is not yet so.
 */
export async function pastLock<T>(s: Session, run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof DeviceError && e.code === 'DEVICE_LOCKED') || !(await unlocked(s))) throw e;
    return run();
  }
}

/** A condition read, past a lock; one read in the Settings app moved the screen, and refs read before it go. */
export const getting = async (s: Session, name: SettingName, app?: string) => {
  const settings = s.device.settings;
  try {
    return await pastLock(s, () => settings.get(name, app));
  } finally {
    if (settings.inSettingsApp?.(name, app)) s.acted();
  }
};
