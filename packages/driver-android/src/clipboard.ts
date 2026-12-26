import { DeviceError, type ActParams, type Method } from '@appdyno/protocol';
import { avdDir } from './avds.js';
import { canBeLean } from './emulator-lean.js';
import { defaultArgs } from './emulators.js';
import { processes, qemuOn } from './emulator-processes.js';

/**
 * The emulator's QEMU, as `ps` lists it with its arguments. The build with a window has Qt, which shares the clipboard
 * with this Mac's both ways while the emulator's Settings › Enable clipboard sharing is on, as it is by default; the
 * one `-no-window` starts, `qemu-system-…-headless`, has no Qt and none of that.
 */
const WINDOWED = /qemu-system-\w+(\s|$)/m;
const HEADLESS = /qemu-system-\w+-headless(\s|$)/m;

/**
 * Whether an emulator's clipboard may be this Mac's, a person's: so unless every emulator this Mac runs is a headless
 * one. The switch is not read: no read shows a running emulator follows it. Another QEMU with that name counts, and
 * so does a list with no emulator, which cannot say how this one runs.
 */
export const sharedWithMac = (processes: string) =>
  WINDOWED.test(processes) || !HEADLESS.test(processes);

/**
 * Whether this device's clipboard may be this Mac's now: an emulator's, by `sharedWithMac` of each process's executable
 * and its arguments, as either may name it; a phone's never is. Linux cuts an executable's name at 15 characters, so a
 * headless one reads `qemu-system-x86` there, as one with a window would: only its arguments are read.
 */
export async function clipboardShared(serial: string) {
  return serial.startsWith('emulator-') && sharedWithMac(await processes());
}

/** The AVD of the emulator on this serial's port, by its QEMU's arguments: none names no AVD's own flags in a hint. */
const avdOn = (listed: string, serial: string) => {
  const line = qemuOn(listed, serial);
  return line && /\s-avd (\S+)/.exec(line)?.[1];
};

/** The command that takes the window of an emulator that has one here from its next start; none for an AVD that keeps it. */
function windowOff(listed: string) {
  const avd = listed
    .split('\n')
    .flatMap((l) => (WINDOWED.test(l) ? (/\s-avd (\S+)/.exec(l)?.[1] ?? []) : []))[0];
  return avd && canBeLean(avdDir(), avd)
    ? `appdyno emulator features ${avd} --off window`
    : undefined;
}

const TYPE_IT = 'type the text into its field instead';
/** What a refusal says while it may be shared, by what was asked, with what to do instead. */
const SHARED = {
  write: ["this text would go on your Mac's clipboard", TYPE_IT],
  copy: ["what it copies would go on your Mac's clipboard", TYPE_IT],
  read: [
    "it may hold your Mac's clipboard, and a read would hand it out",
    'read the text where the app shows it instead',
  ],
  paste: ["it may hold your Mac's clipboard, and a paste would put it in the field", TYPE_IT],
} as const;

/** What an agent call asks of the clipboard: Android takes Command as Ctrl, as it takes Control, in a field. */
function asks(method: Method, params: unknown): keyof typeof SHARED | undefined {
  if (method === 'clipboard.set') return 'write';
  if (method === 'clipboard.get') return 'read';
  if (method !== 'act') return undefined;
  const a = (params as { action: ActParams }).action;
  if (a.kind !== 'key' || !a.modifiers?.some((m) => m === 'command' || m === 'control'))
    return undefined;
  return a.key === 'c' || a.key === 'x' ? 'copy' : a.key === 'v' ? 'paste' : undefined;
}

/**
 * Refuses an agent call that would use the device's clipboard while that may be this Mac's (`clipboardShared`): a
 * write would replace a person's, and a read hand out what they copied, a password as much as anything.
 */
export async function keepOffTheMac(serial: string, method: Method, params: unknown) {
  const asked = asks(method, params);
  if (!asked || !serial.startsWith('emulator-')) return;
  const listed = await processes();
  if (!sharedWithMac(listed)) return;
  const [what, hint] = SHARED[asked];
  // the variable replaces the defaults: those of its AVD go in it too, as GuestAngle's, or it would boot without them
  const args = ['-no-window', ...defaultArgs(avdOn(listed, serial) ?? '')].join(' ');
  const lean = windowOff(listed);
  throw new DeviceError(
    'UNSUPPORTED',
    `an emulator with a window shares its clipboard with this Mac's, so ${what}: one started with -no-window shares none`,
    `${hint}, or start the emulator with -no-window (${lean ? `${lean}, or ` : ''}APPDYNO_EMULATOR_ARGS="${args}")`,
  );
}
