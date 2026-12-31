import { nextStep } from '../next-step.js';

/**
 * What stands between a device and a live picture, in one table: a viewer's banner, `show_mirror status`,
 * `doctor` and a refusal all say the same words.
 */
export const NEEDS = {
  locked: {
    title: 'The device is locked',
    fix: 'Unlock it. The picture goes on; input stops where it asks for a passcode.',
  },
  asleep: {
    title: 'The screen is off',
    fix: 'Wake the device. The picture comes back by itself.',
  },
  'not-trusted': {
    title: 'The device does not trust this Mac',
    fix: 'Unlock it and tap Trust, or accept the USB debugging prompt.',
  },
  /** Android's: on the cable, and in no list of adb's. */
  'debugging-off': {
    title: 'USB debugging is off',
    fix: "Turn it on in the phone's Settings, Developer options. Connect a Phone shows each step.",
  },
  'adb-silent': {
    title: 'adb does not see this phone',
    fix: 'Unplug it and plug it in again. If it goes on, turn its USB debugging off and on, or quit what else may use it.',
  },
  'no-adb': {
    title: 'This Mac has no adb, which Android phones need',
    fix: 'Get it in Connect a Phone, or run appdyno tools install adb --accept-license.',
  },
  'not-paired': {
    title: 'This Mac is not paired with the phone for Wi-Fi',
    fix: 'Plug it in and run appdyno pair, then accept on the phone.',
  },
  'developer-mode-off': {
    title: 'Developer Mode is off',
    fix: 'Settings, Privacy & Security, Developer Mode.',
  },
  'ui-automation-off': {
    title: 'UI Automation is off',
    fix: 'Settings, Developer, Enable UI Automation.',
  },
  'disk-image-missing': {
    title: 'The developer disk image is not mounted',
    fix: 'xcrun devicectl device info ddiServices --auto-mount-ddis',
  },
  'os-too-old': {
    title: 'This version of the OS is too old',
    fix: 'Update the device.',
  },
  /** A device that gives no live picture at all, whatever its OS, as an iPad that said "Remote control is not supported". */
  'not-supported': {
    title: 'Not supported on this device',
    fix: 'The runner still drives the phone, by screenshots and its own input.',
  },
  'camera-or-mic': {
    title: 'The camera or microphone is in use',
    fix: 'Close the app using it. The picture comes back by itself.',
  },
  call: {
    title: 'A call is in progress',
    fix: 'End the call. The picture comes back by itself.',
  },
  siri: {
    title: 'Siri is active',
    fix: 'Dismiss Siri. The picture comes back by itself.',
  },
  'taken-over': {
    title: 'Another app is mirroring this device',
    fix: 'Stop it, then reconnect. appdyno never takes a stream from another app.',
  },
  'presented-elsewhere': {
    title: 'Another app may be showing this simulator',
    fix: 'Close the simulator in Device Hub. No picture has come from it.',
  },
  'no-compiler': {
    title: 'No compiler for the viewer',
    fix: 'xcode-select --install',
  },
  'no-hardware-decoder': {
    title: 'This Mac has no hardware decoder for this stream',
    fix: 'Use --quality standard.',
  },
  'camera-permission': {
    title: 'Camera permission is needed for this path',
    fix: 'Allow it in System Settings, Privacy & Security, Camera.',
  },
  'no-phone-stream': {
    title: 'This build has no iPhone stream',
    fix: 'The runner still drives the phone, by screenshots and its own input.',
  },
  'picture-stopped': {
    title: 'The picture stopped',
    fix: 'Unlock the phone and keep it awake. If it goes on, plug it in again, then press Try Again.',
  },
  'not-connected': {
    title: 'The device is not connected',
    fix: 'Connect it with a data cable: one that only charges shows nothing here. The picture comes back by itself.',
  },
  'emulator-off': {
    title: 'The emulator does not answer',
    fix: 'It may be starting, or shut down. The picture comes back by itself once it answers.',
  },
  'simulator-off': {
    title: 'The simulator is off',
    get fix() {
      return `Boot it: ${nextStep('manage_simulator', { action: 'boot' })}.`;
    },
  },
  'no-grpc': {
    title: 'This emulator has no gRPC port',
    get fix() {
      return `Shut it down, then ${nextStep('manage_simulator', { action: 'boot' })}, for a picture with no lag.`;
    },
  },
  'no-display': {
    title: 'No window server in this session',
    fix: 'Run from a logged-in desktop, or use --headless.',
  },
} as const satisfies Record<string, { title: string; fix: string }>;

export type Need = keyof typeof NEEDS;

type Shown = { title: string; fix: string };

const HELPER_DRIVES =
  "Appdyno's helper app still drives the phone, by screenshots and its own input.";

/**
 * A need as a window says it, where the table's words name a tool, a command, a flag or the runner, or tell a person how
 * it works and not what to do: what is wrong, then the act, which is theirs. An agent, a command line and doctor are told
 * the table's.
 */
const SHOWN: Partial<Record<Need, Partial<Shown>>> = {
  locked: { fix: 'Unlock it. The passcode is typed on the device itself.' },
  'disk-image-missing': { fix: 'Open Xcode with the device plugged in: Xcode mounts it.' },
  'not-paired': { fix: 'Plug it in, then choose Pair for Wi-Fi in the hub.' },
  'not-supported': { fix: HELPER_DRIVES },
  'taken-over': {
    fix: 'Stop it, then press Try Again. Appdyno never takes a stream from another app.',
  },
  'no-compiler': { fix: "Install Xcode or Apple's Command Line Tools, then try again." },
  'no-hardware-decoder': { fix: 'Open it again at standard quality.' },
  'no-phone-stream': { fix: HELPER_DRIVES },
  'simulator-off': {
    title: 'It is shut down',
    fix: 'Start it to see its screen, network and speed.',
  },
  'no-grpc': { fix: 'Shut it down and start it again from the hub, for a picture with no lag.' },
  'no-display': { fix: "Log in at this Mac's own desktop, then open Appdyno there." },
  'no-adb': { fix: 'Choose Connect a Phone, then Get adb.' },
};

/** What a window says of a need: its title, and its fix in a person's words. */
export const needShown = (need: Need): Shown => ({
  title: NEEDS[need].title,
  fix: NEEDS[need].fix,
  ...SHOWN[need],
});

/** What it says of a device whose picture stood here, and which is not connected now: its cable has shown one before. */
export const WENT_AWAY: Shown = {
  title: 'The device went away',
  fix: 'Check its cable, or its Wi-Fi. The picture comes back by itself.',
};

/** A refusal that a person's step can clear: the session waits for it, and a command line names it. */
export class NeedError extends Error {
  constructor(
    readonly need: Need,
    readonly detail?: string,
  ) {
    super(`${NEEDS[need].title}${detail ? ` (${detail})` : ''}. ${NEEDS[need].fix}`);
  }
}
