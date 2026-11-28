import {
  noteOnDevice,
  servingOp,
  PASSCODE_CAP,
  passcodeRefused,
  passcodes,
  type Device,
  type Passcodes,
  type SecretTool,
} from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { byPerson, type Policy } from './policy.js';
import { reply, ToolError } from './tool.js';

/** What an answer says once of a lock a saved passcode opened. */
export const UNLOCKED = 'unlocked with the saved passcode';

let made: Passcodes | undefined;
/** The one store of this process, made when first asked: the folder of its plain state is known by then. */
const store = () => (made ??= passcodes());

/** The store by another tool than the system's, its plain state in `dir`: a test's, which no keychain hears of. */
export function passcodeTool(tool?: SecretTool, dir?: string) {
  made = passcodes(tool, dir);
}

/** Whether a passcode is saved for a device: `list_devices` says so, and nothing more of it. */
export const passcodeSaved = (serial: string) => store().state(serial).saved;

/** `--no-passcode`, and `--locked`, which implies it: nothing is saved and nothing unlocked. */
const off = (policy: Policy) => policy.passcode === false || !!policy.locked;

/** The flag that turned it off, as a refusal names it. */
const flagOf = (policy: Policy) => (policy.locked ? '--locked' : '--no-passcode');

/**
 * What a `DEVICE_LOCKED` says to do on a server with it off, in place of a hint that names a save or an unlock this
 * server refuses; none on a server with it on. At the cap it says what lifts it, which no call here does.
 */
export const lockedHintOff = (policy: Policy, serial: string | undefined) =>
  !off(policy)
    ? undefined
    : serial !== undefined && store().state(serial).wrong >= PASSCODE_CAP
      ? `ask the person to unlock it by hand. ${String(PASSCODE_CAP)} wrong passcodes are counted for it, which set_device unlock lifts on a server started without ${flagOf(policy)}, once it sees the device open`
      : 'ask the person to unlock it, then try again: a saved passcode is off on this server';

function checkOn(policy: Policy) {
  if (off(policy))
    throw new ToolError(
      'a saved passcode is off on this server: none is saved, and none unlocks a device',
      'POLICY_DENIED',
      byPerson(`by starting it without ${flagOf(policy)}`),
    );
}

/** A device's passcode saved, in the words every way of saving it answers; the value is in none of them. */
export async function savePasscode(policy: Policy, serial: string, value: string) {
  checkOn(policy);
  const { replaced } = await store().save(serial, value);
  return replaced
    ? `a passcode is saved for ${serial}: it replaced the one saved`
    : `a passcode is saved for ${serial}`;
}

/** A device's passcode forgotten, as a server with it off may also do. */
export const forgetPasscode = async (serial: string) =>
  (await store().forget(serial))
    ? `the passcode of ${serial} is forgotten`
    : `no passcode was saved for ${serial}`;

/** What is known of a device's saved passcode: never the passcode. */
export function passcodeStatus(serial: string) {
  const { saved, tried } = store().state(serial);
  return !saved
    ? 'none saved'
    : tried === undefined
      ? 'saved'
      : 'saved, and it did not open the device';
}

/** Every device with a passcode saved, each with its status. */
export const passcodeStatuses = () =>
  store()
    .all()
    .filter((k) => k.saved)
    .map((k) => `${k.id}: ${passcodeStatus(k.id)}`);

/** The unlock under way on each device: a second call that finds it locked waits for the first's, and tries nothing. */
const unlocking = new Map<string, Promise<'unlocked' | 'not locked'>>();

/**
 * The saved passcode typed on the device's own lock screen, by its driver, which checks that screen first and takes the
 * secret only then. A device that still stands locked refuses in the try's own words; one it opened clears the mark and
 * the count, and one found open already the count alone. The passcode joins no list of the session's secrets: a text
 * that held it would then be refused or masked, which tells what it is. It is in no answer by what is never said.
 */
function unlockNow(device: Device) {
  const { serial } = device;
  const under = unlocking.get(serial);
  if (under) return under;
  const run = (async () => {
    let taken = false;
    const type = async () => {
      try {
        return await device.typePasscode?.(async () => {
          const secret = await store().forTry(serial);
          taken = true;
          return secret;
        });
      } catch (e) {
        // before the passcode was taken the driver's words are its own check's; after it they may quote the passcode,
        // and are said by none of them
        if (!taken) throw e;
        throw new DeviceError(
          'DEVICE_LOCKED',
          'the saved passcode could not be typed: it counts as its try',
          LOCKED_HINT,
        );
      }
    };
    const stands = await type();
    // nothing was tried, and nothing counted
    if (!stands) throw new ToolError('this device cannot type a passcode yet', 'UNSUPPORTED');
    if (stands === 'still locked') throw passcodeRefused(store().state(serial).wrong);
    // a person's own unlock lifts the count, and never the mark of a passcode that did not open it
    if (stands === 'unlocked') store().opened(serial);
    else store().seenOpen(serial);
    return stands;
  })().finally(() => unlocking.delete(serial));
  unlocking.set(serial, run);
  return run;
}

/** `set_device unlock`: the one-shot's answer. */
export async function unlockAsked(policy: Policy, device: Device) {
  checkOn(policy);
  const { saved, wrong } = store().state(device.serial);
  // with wrong tries counted and the passcode forgotten, the device is still asked: seen open, it lifts the count
  if (!saved && wrong === 0) return 'no passcode is saved for this device';
  return (await unlockNow(device)) === 'unlocked' ? UNLOCKED : 'not locked';
}

/**
 * A call that found its device locked: with a passcode saved it is unlocked within the call, whose answer says so once,
 * and the call goes on (true). Only a client's call or a flow's step does: a read of the Mac app's, the live window's,
 * the pool's or an audit's own is in no op that still runs, and a phone nobody drives stays locked. With none saved,
 * with it off, or on a device that cannot type one, false: the refusal stands as it was.
 */
export async function unlockInCall(policy: Policy, device: Device) {
  if (!servingOp() || off(policy)) return false;
  if (!device.typePasscode || !passcodeSaved(device.serial)) return false;
  if ((await unlockNow(device)) === 'unlocked') noteOnDevice(device.serial, UNLOCKED);
  return true;
}

/** `set_device passcode`: a value saves it, an empty one forgets it, none says whether one is saved. */
export async function passcodeOp(policy: Policy, device: Device, value: string | undefined) {
  const { serial } = device;
  if (value && device.platform === 'ios' && device.virtual)
    throw new ToolError('a simulator has no passcode: none is saved', 'UNSUPPORTED');
  const t =
    value === undefined
      ? passcodeStatus(serial)
      : value === ''
        ? await forgetPasscode(serial)
        : await savePasscode(policy, serial, value);
  return reply(t, { done: t });
}
