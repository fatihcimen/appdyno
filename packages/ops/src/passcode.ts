import {
  callClient,
  noteOnDevice,
  typingPasscode,
  servingOp,
  PASSCODE_CAP,
  passcodes,
  type Device,
  type DeviceProvider,
  type Passcodes,
  type SecretTool,
} from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { WINDOW } from './context-options.js';
import { byPerson, type Policy } from './policy.js';
import { reply, ToolError } from './tool.js';

/** What an answer says once of a lock a saved passcode opened. */
export const UNLOCKED = 'unlocked with the saved passcode';
/** What `set_device unlock` says of a lock screen it opened where no passcode guards it. */
export const OPENED = 'opened: its lock screen was up, with no passcode';

let made: Passcodes | undefined;
/** The one store of this process, made when first asked: the folder of its plain state is known by then. */
const store = () => (made ??= passcodes());

/** The store by another tool than the system's, its plain state in `dir`: a test's, which no keychain hears of. */
export function passcodeTool(tool?: SecretTool, dir?: string) {
  made = passcodes(tool, dir);
}

/** What of a device says which one it is. */
type Keyed = Pick<Device, 'serial' | 'identity'>;

/**
 * What a device's passcode and its wrong tries are kept under: what tells it from another behind its serial, where its
 * driver has that, as an emulator's AVD and a phone's own serial number, else the serial. A serial alone would give an
 * emulator on a reused port the passcode of the last one there, and a phone on a cable and on Wi-Fi three tries each.
 */
export async function passcodeKey(device: Keyed) {
  const own = (await device.identity?.().catch(() => undefined))?.trim();
  // as the store's account takes it: one line, no space
  return own ? own.replace(/[^\w.:-]/g, '_').slice(0, 64) : device.serial;
}

/**
 * `list_devices`' word that a passcode is saved for a listed device, by that device's own key, and nothing more of it.
 * A device is asked what it is only where some passcode is saved at all.
 */
export async function passcodeMark(providers: DeviceProvider[], serial: string) {
  const saved = store()
    .all()
    .filter((k) => k.saved);
  if (saved.length === 0) return undefined;
  const device = providers.find((p) => p.handles(serial))?.open(serial);
  const key = device ? await passcodeKey(device) : serial;
  return saved.some((k) => k.id === key) ? { passcode: true as const } : undefined;
}

/** `--no-passcode`, and `--locked`, which implies it: nothing is saved and nothing unlocked. */
const off = (policy: Policy) => policy.passcode === false || !!policy.locked;

/** The flag that turned it off, as a refusal names it. */
const flagOf = (policy: Policy) => (policy.locked ? '--locked' : '--no-passcode');

/**
 * What a `DEVICE_LOCKED` says to do on a server with it off, in place of a hint that names a save or an unlock this
 * server refuses; none on a server with it on. At the cap it says what lifts it, which no call here does.
 */
export const lockedHintOff = async (policy: Policy, device: Keyed | undefined) =>
  !off(policy)
    ? undefined
    : device && store().state(await passcodeKey(device)).wrong >= PASSCODE_CAP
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
export async function savePasscode(policy: Policy, device: Keyed, value: string) {
  checkOn(policy);
  const { replaced } = await store().save(await passcodeKey(device), value);
  return replaced
    ? `a passcode is saved for ${device.serial}: it replaced the one saved`
    : `a passcode is saved for ${device.serial}`;
}

/** A device's passcode forgotten, as a server with it off may also do. */
export const forgetPasscode = async (device: Keyed) =>
  (await store().forget(await passcodeKey(device)))
    ? `the passcode of ${device.serial} is forgotten`
    : `no passcode was saved for ${device.serial}`;

/** What is written down under a key, in the words a status says. */
function statusOf(key: string) {
  const { saved, tried } = store().state(key);
  return !saved
    ? 'none saved'
    : tried === undefined
      ? 'saved'
      : 'saved, and it did not open the device';
}

/** What is known of a device's saved passcode: never the passcode. */
export const passcodeStatus = async (device: Keyed) => statusOf(await passcodeKey(device));

/** Every device with a passcode saved, by what it is kept under, each with its status. */
export const passcodeStatuses = () =>
  store()
    .all()
    .filter((k) => k.saved)
    .map((k) => `${k.id}: ${statusOf(k.id)}`);

/** The unlock under way on each device: a second call that finds it locked waits for the first's, and tries nothing. */
const unlocking = new Map<string, Promise<'unlocked' | 'not locked'>>();

/**
 * The saved passcode typed on the device's own lock screen, by its driver, which checks that screen first and takes the
 * secret only then. A device that still stands locked refuses in the try's own words; one it opened clears the mark and
 * the count, and one found open already the count alone. The passcode joins no list of the session's secrets: a text
 * that held it would then be refused or masked, which tells what it is. It is in no answer by what is never said.
 */
async function unlockNow(device: Device) {
  const key = await passcodeKey(device);
  const under = unlocking.get(key);
  if (under) return under;
  const run = (async () => {
    let taken = false;
    const type = async () => {
      const typePasscode = device.typePasscode?.bind(device);
      if (!typePasscode) return undefined;
      try {
        // no picture of the screen from before the wake until the try has ended, by this call or another
        return await typingPasscode(device.serial, () =>
          typePasscode(async () => {
            const secret = await store().forTry(key);
            taken = true;
            return secret;
          }),
        );
      } catch (e) {
        // before the passcode was taken the driver's words are its own check's; after it they may quote the passcode,
        // and are said by none of them
        if (!taken) throw e;
        store().stillLocked(key);
        throw new DeviceError(
          'DEVICE_LOCKED',
          'the saved passcode could not be typed: it counts as its try',
          LOCKED_HINT,
        );
      }
    };
    const stands = await type();
    // nothing was tried, and nothing counted
    if (!stands)
      throw new ToolError(
        'this device cannot type a passcode yet',
        'UNSUPPORTED',
        'ask_person has a person open it',
      );
    if (stands === 'still locked') throw store().stillLocked(key);
    // a person's own unlock lifts the count, and never the mark of a passcode that did not open it
    if (stands === 'unlocked') store().opened(key);
    else store().seenOpen(key);
    return stands;
  })().finally(() => unlocking.delete(key));
  unlocking.set(key, run);
  return run;
}

/** `set_device unlock`: the one-shot's answer. */
export async function unlockAsked(policy: Policy, device: Device) {
  // a lock screen no passcode guards opens as a person's press opens it, saved passcode or none
  const lock = await device.openLock?.();
  if (lock === 'opened') return OPENED;
  checkOn(policy);
  const { saved, wrong } = store().state(await passcodeKey(device));
  // with wrong tries counted and the passcode forgotten, the device is still asked: seen open, it lifts the count
  if (!saved && wrong === 0) {
    if (lock === 'passcode')
      throw new DeviceError(
        'DEVICE_LOCKED',
        'it is locked behind its passcode, and none is saved for it',
        LOCKED_HINT,
      );
    return lock === 'not locked' ? 'not locked' : 'no passcode is saved for this device';
  }
  return (await unlockNow(device)) === 'unlocked' ? UNLOCKED : 'not locked';
}

/**
 * A call that found its device locked: with a passcode saved it is unlocked within the call, whose answer says so once,
 * and the call goes on (true). Only a client's call or a flow's step does: a read of the Mac app's, the live window's,
 * the pool's or an audit's own is in no op that still runs, and what a person does in the window's panes is the
 * window's (`window`, or its name on the call): a phone nobody drives stays locked. With none saved, with it off, or
 * on a device that cannot type one, false: the refusal stands as it was.
 */
export async function unlockInCall(policy: Policy, device: Device, window = false) {
  if (window || callClient() === WINDOW || !servingOp() || off(policy)) return false;
  if (!device.typePasscode || !store().state(await passcodeKey(device)).saved) return false;
  if ((await unlockNow(device)) === 'unlocked') noteOnDevice(device.serial, UNLOCKED);
  return true;
}

/** `set_device passcode`: a value saves it, an empty one forgets it, none says whether one is saved. */
export async function passcodeOp(policy: Policy, device: Device, value: string | undefined) {
  if (value && device.platform === 'ios' && device.virtual)
    throw new ToolError('a simulator has no passcode: none is saved', 'UNSUPPORTED');
  const t =
    value === undefined
      ? await passcodeStatus(device)
      : value === ''
        ? await forgetPasscode(device)
        : await savePasscode(policy, device, value);
  return reply(t, { done: t });
}
