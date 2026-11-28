import {
  noteOnDevice,
  servingOp,
  passcodeRefused,
  passcodes,
  type Device,
  type Passcodes,
  type SecretTool,
} from '@appdyno/core';
import { byPerson, type Policy } from './policy.js';
import { reply, ToolError } from './tool.js';

/** What an answer says once of a lock a saved passcode opened. */
export const UNLOCKED = 'unlocked with the saved passcode';

let store: Passcodes = passcodes();

/** The store by another tool than the system's: a test's, which no keychain hears of. */
export function passcodeTool(tool?: SecretTool) {
  store = passcodes(tool);
}

/** Whether a passcode is saved for a device: `list_devices` says so, and nothing more of it. */
export const passcodeSaved = (serial: string) => store.state(serial).saved;

/** `--no-passcode`, and `--locked`, which implies it: nothing is saved and nothing unlocked. */
const off = (policy: Policy) => policy.passcode === false || !!policy.locked;

function checkOn(policy: Policy) {
  if (off(policy))
    throw new ToolError(
      'a saved passcode is off on this server: none is saved, and none unlocks a device',
      'POLICY_DENIED',
      byPerson(`by starting it without ${policy.locked ? '--locked' : '--no-passcode'}`),
    );
}

/** A device's passcode saved, in the words every way of saving it answers; the value is in none of them. */
export async function savePasscode(policy: Policy, serial: string, value: string) {
  checkOn(policy);
  const { replaced } = await store.save(serial, value);
  return replaced
    ? `a passcode is saved for ${serial}: it replaced the one saved`
    : `a passcode is saved for ${serial}`;
}

/** A device's passcode forgotten, as a server with it off may also do. */
export const forgetPasscode = async (serial: string) =>
  (await store.forget(serial))
    ? `the passcode of ${serial} is forgotten`
    : `no passcode was saved for ${serial}`;

/** What is known of a device's saved passcode: never the passcode. */
export function passcodeStatus(serial: string) {
  const { saved, tried } = store.state(serial);
  return !saved
    ? 'none saved'
    : tried === undefined
      ? 'saved'
      : 'saved, and it did not open the device';
}

/** Every device with a passcode saved, each with its status. */
export const passcodeStatuses = () =>
  store
    .all()
    .filter((k) => k.saved)
    .map((k) => `${k.id}: ${passcodeStatus(k.id)}`);

/** The unlock under way on each device: a second call that finds it locked waits for the first's, and tries nothing. */
const unlocking = new Map<string, Promise<'unlocked' | 'not locked'>>();

/**
 * The saved passcode typed on the device's own lock screen, by its driver, which checks that screen first and takes the
 * secret only then. A device that still stands locked refuses in the try's own words; one seen unlocked clears the mark
 * and the count.
 */
function unlockNow(policy: Policy, device: Device) {
  const { serial } = device;
  const under = unlocking.get(serial);
  if (under) return under;
  const run = (async () => {
    const stands = await device.typePasscode?.(async () => {
      const secret = await store.forTry(serial);
      // one saved by the command line or an earlier server was never in a call of this session: hidden from here on
      if (!policy.secrets.includes(secret)) policy.secrets.push(secret);
      return secret;
    });
    // nothing was tried, and nothing counted
    if (!stands) throw new ToolError('this device cannot type a passcode yet', 'UNSUPPORTED');
    if (stands !== 'still locked') {
      store.opened(serial);
      return stands;
    }
    throw passcodeRefused(store.state(serial).wrong);
  })().finally(() => unlocking.delete(serial));
  unlocking.set(serial, run);
  return run;
}

/** `set_device unlock`: the one-shot's answer. */
export async function unlockAsked(policy: Policy, device: Device) {
  checkOn(policy);
  const { saved, wrong } = store.state(device.serial);
  // with wrong tries counted and the passcode forgotten, the device is still asked: seen open, it lifts the count
  if (!saved && wrong === 0) return 'no passcode is saved for this device';
  return (await unlockNow(policy, device)) === 'unlocked' ? UNLOCKED : 'not locked';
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
  if ((await unlockNow(policy, device)) === 'unlocked') noteOnDevice(device.serial, UNLOCKED);
  return true;
}

/** `set_device passcode`: a value saves it, an empty one forgets it, none says whether one is saved. */
export async function passcodeOp(policy: Policy, serial: string, value: string | undefined) {
  const t =
    value === undefined
      ? passcodeStatus(serial)
      : value === ''
        ? await forgetPasscode(serial)
        : await savePasscode(policy, serial, value);
  return reply(t, { done: t });
}
