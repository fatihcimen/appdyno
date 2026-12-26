import type { Platform } from '@appdyno/protocol';
import type { Capability } from './path-checks.js';

/** The kinds of device a run is recorded on. */
export type DeviceKind = 'simulator' | 'emulator' | 'iphone' | 'android phone';

const A_KIND: Record<DeviceKind, string> = {
  simulator: 'a simulator',
  emulator: 'an emulator',
  iphone: 'an iPhone',
  'android phone': 'an Android phone',
};

/** A phone's kind by its platform: a table a new platform does not compile without. */
const PHONES: Record<Platform, DeviceKind> = { ios: 'iphone', android: 'android phone' };

/** A listed device's kind, by how it is listed and its platform. */
export const deviceKind = (
  listed: 'phone' | 'simulator' | 'emulator',
  platform: Platform,
): DeviceKind => (listed === 'phone' ? PHONES[platform] : listed);

/**
 * Where docs/reference/tools-tested.md records the last run on each kind: its section's heading, the date, and the words
 * there that say every suite of the kind ran, where it says that and names none.
 */
export const RUNS: Record<DeviceKind, { section: string; date: string; every?: string }> = {
  simulator: { section: '1.3.0 on the simulators', date: '2026-11-17' },
  emulator: {
    section: '1.3.0 on the emulators',
    date: '2026-11-17',
    every: 'Every Android suite ran',
  },
  iphone: { section: 'An iPhone on iOS 27.2', date: '2026-11-17' },
  'android phone': { section: 'A Xiaomi on HyperOS 3', date: '2026-11-17' },
};

/**
 * The device suite whose run that section records for each capability, by kind. A kind left out is supported and not
 * yet seen there: what the code does, and no run says it did.
 */
export const SEEN: Record<Capability, Partial<Record<DeviceKind, string>>> = {
  drive: {
    simulator: 'driving',
    emulator: 'driving',
    iphone: 'driving',
    'android phone': 'driving',
  },
  record: { simulator: 'flows', emulator: 'flows', iphone: 'flows', 'android phone': 'flows' },
  test: { simulator: 'flows-ci', emulator: 'flows-ci', 'android phone': 'flows-ci' },
  flight: { simulator: 'timeline', emulator: 'timeline', 'android phone': 'timeline' },
  install: {
    simulator: 'install-ipa',
    emulator: 'driving',
    iphone: 'install-ipa',
    'android phone': 'install-consent',
  },
  launch: { simulator: 'gate-why', emulator: 'gate-why' },
  scroll: { simulator: 'measures-sim', emulator: 'measures-android', iphone: 'measures-iphone' },
  journey: { emulator: 'journey' },
  gate: { simulator: 'gate-why', emulator: 'gate-why' },
};

export const CAPABILITY_WORDS: Record<Capability, string> = {
  drive: 'driving the app',
  record: 'recording a flow',
  test: 'a flow run as a test',
  flight: 'the flight recorder',
  install: 'installing a build',
  launch: 'launch time',
  scroll: 'scroll frames',
  journey: 'a flow measured',
  gate: 'the performance gate',
};

export type Seen = { suite: string; section: string; date: string };

/** Where a run of the capability on this kind of device is recorded; none: supported, not yet seen there. */
export const seenOn = (c: Capability, kind: DeviceKind): Seen | undefined => {
  const suite = SEEN[c][kind];
  return suite === undefined
    ? undefined
    : { suite, section: RUNS[kind].section, date: RUNS[kind].date };
};

/** What a phone of a device service has, which is reached by its touches, page source and pictures alone. */
const IN_CLOUD: ReadonlySet<Capability> = new Set<Capability>([
  'drive',
  'record',
  'test',
  'install',
]);

/** Which it is on a phone of a device service, where no run is recorded: supported, or not there at all. */
export const cloudLine = (c: Capability, service: string) =>
  `${CAPABILITY_WORDS[c]}: ${IN_CLOUD.has(c) ? 'supported, not yet run' : 'not'} on a phone of ${service}`;

/** Which it is, in one line: verified on a device, or supported. */
export const seenLine = (c: Capability, kind: DeviceKind) => {
  const seen = seenOn(c, kind);
  return seen
    ? `${CAPABILITY_WORDS[c]}: verified on ${A_KIND[kind]}, ${seen.date}`
    : `${CAPABILITY_WORDS[c]}: supported, not yet run on ${A_KIND[kind]}`;
};
