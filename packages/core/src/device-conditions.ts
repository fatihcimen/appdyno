import { DeviceError } from '@appdyno/protocol';
import type { Owner } from './owner.js';
export const SETTINGS = [
  'dark_mode',
  'text_size',
  'reduce_motion',
  'increase_contrast',
  // iOS's Bold Text, Android's bold text from API 31
  'bold_text',
  'reduce_transparency',
  'animations',
  'locale',
  'network',
  'proxy',
  'battery',
  'airplane',
  'wifi',
  'mobile_data',
  'fold',
  'thermal',
  // the screen reader: VoiceOver, TalkBack on Android
  'voiceover',
  'color_filter',
  // drawn only: 9:41, full bars and a full battery, for a screenshot that compares as it was
  'status_bar',
  // iOS 26's: how opaque its glass is drawn, 0 to 1, and the borders it can draw round a button
  'liquid_glass',
  'show_borders',
  // the clock and widgets iOS shows on its lock screen, lying on its side
  'standby',
  // Android's power states, the two last an app's
  'doze',
  'battery_saver',
  'standby_bucket',
  'background',
  // Android's: an app's target behaviours, and the display's size and density
  'compat',
  'display',
  // an emulator's, by its console
  'sensor',
  // an iPhone's, set in its Settings app by the runner as a person sets them: Safari's Web Inspector, Auto-Lock, and
  // AssistiveTouch, the accessibility menu that has a Shake
  'web_inspector',
  'auto_lock',
  'assistive_touch',
] as const;

/** The conditions of one app, the one a call names or else the selected app. */
export const APP_SETTINGS: readonly string[] = ['standby_bucket', 'background', 'compat'];

/**
 * What holds only on battery, which `dumpsys battery unplug` tells the system: `battery` is written down first, so that one
 * record puts the charger back for them all, after each of them.
 */
export const ON_BATTERY: readonly string[] = ['doze', 'battery_saver', 'standby_bucket'];

/** Why an iOS device takes none of Android's own conditions. */
export const androidOnly = (name: string) => `${name} is Android's: iOS has none to set`;

/** A colour filter by the sight it is made for, as iOS names it: Android's colour correction takes the same. */
export const COLOR_FILTERS = [
  'none',
  'grayscale',
  'protanopia',
  'deuteranopia',
  'tritanopia',
] as const;
export type ColorFilter = (typeof COLOR_FILTERS)[number];

/** A colour filter as `set_device` takes it, or refused with the names it takes. */
export function colorFilterOf(value: string): ColorFilter {
  const filter = COLOR_FILTERS.find((f) => f === value);
  if (!filter)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      `color_filter: ${COLOR_FILTERS.join(', ')}, not ${value}`,
    );
  return filter;
}

/**
 * What the tool changes only on its way to something asked, written down and put back as the rest: an emulator's PIN,
 * which a fingerprint needs, the rotation lock a turn of the screen sets, a simulator keyboard's corrections, which
 * rewrite text typed there after it is typed, iOS's Larger Accessibility Sizes, which an accessibility text size turns
 * on with it, and a simulator's enrolled Face ID or Touch ID, which a biometric answer needs. On Android, an app's
 * answers to its permissions, which `manage_app` `reset_permission` takes back to never asked, and its App Links, which
 * `open_link` `verify` asks the device to verify again: each the person's or the verifier's, put back as it was, and the
 * shell's right to mock a location and the location switch, which a fixed place turns on. On an iPhone, an app's
 * process `manage_app suspend` stopped, which goes on again. On iOS, the keyboards, as a language added
 * brings its own and its removal leaves it: those read before a whole device's language is set, each by its identifier,
 * and those added since taken off. And an iPhone's proxy on one Wi-Fi network, which a capture by appdyno's proxy sets in
 * its Settings: `app` is that network.
 */
export const HELD = [
  'screen_lock',
  'orientation',
  'autocorrect',
  'larger_sizes',
  'enrolment',
  'permissions',
  'app_links',
  'mock_location',
  'location_switch',
  'suspended',
  'keyboards',
  'wifi_proxy',
] as const;

export type SettingName = (typeof SETTINGS)[number] | (typeof HELD)[number];

/** Why a device stops no app's process: an iPhone stops one. */
export const NO_SUSPEND =
  "this device stops no app's process here: manage_app suspend is an iPhone's";

/** The pages of the system's Settings a call opens by name: each device has its own of them, as `settingsPages` says. */
export const SETTINGS_PAGES = [
  'general',
  'about',
  'keyboard',
  'language_region',
  'device_management',
  'accessibility',
  'siri',
  'apps',
  'privacy',
  'privacy_location',
  'privacy_photos',
  'privacy_camera',
  'privacy_contacts',
  'privacy_microphone',
  'privacy_reminders',
  'privacy_bluetooth',
  'privacy_health',
  'privacy_motion',
  'privacy_speech',
  'privacy_media',
  'privacy_tracking',
  'privacy_analytics',
  'privacy_advertising',
  'screen_time',
  'camera',
  'game_center',
  'home_screen',
  'developer',
  'software_update',
  'storage',
  'date_time',
  'vpn',
  'wifi',
  'bluetooth',
  'cellular',
  'battery',
  'display',
  'sounds',
  'notifications',
  'voice_input',
  'security',
  'fingerprint',
] as const;

export type SettingsPage = (typeof SETTINGS_PAGES)[number];

/**
 * The device's conditions. `get` answers what `set` takes, so a change can be put back; `app` is the app
 * a per-app setting (Android's locale) is about.
 */
export type DeviceSettings = {
  /** Before a condition is written down and changed: whatever else holds it lets go, so that the old value read is the user's. */
  willChange?(name: SettingName): Promise<void>;
  get(name: SettingName, app?: string): Promise<string>;
  /** What the answer should add, where the change is less than its name says. */
  set(name: SettingName, value: string, app?: string): Promise<string | undefined>;
  /** The values this device itself offers for a condition, as `set` takes them: a foldable's own poses. */
  choices?(name: SettingName): Promise<string[] | undefined>;
  /** Why a condition this device reads cannot be changed here, in the words `set` refuses with; none: it can. */
  cannotSet?(name: SettingName): Promise<string | undefined>;
  /** Whether reading `name` drives the device's Settings app, as a person's hands would: no look reads it unasked. */
  inSettingsApp?(name: SettingName, app?: string): boolean;
  /**
   * The device's way to a proxy on this Mac made again, where the connection that held it was lost, as a cable pulled
   * loses it: what that did, in words for the answer; none where nothing was lost.
   */
  proxyAgain?(proxy: string): Promise<string | undefined>;
  /**
   * The Wi-Fi network the device is on, where its proxy is that network's own and is set in the device's Settings app, as
   * an iPhone's is: `wifi_proxy` of that network sets it. Read there, so never by a look.
   */
  wifi?(): Promise<WifiNow>;
  /** What was set is on the device's disk, where a kill would lose what it took last. */
  persist?(): Promise<void>;
  /** The CA certificates the device trusts beside the system's own, by their SHA-256 as `X509Certificate` writes it. */
  readonly certificates?: DeviceCertificates;
  /** What this tool changed, written on the device itself: none where it has no place of this tool's to keep it. */
  readonly record?: DeviceRecord;
};

/** A device's Wi-Fi network: its name, the device's own address and mask there, and its proxy, `off` or `host:port`. */
export type WifiNow = { network: string; address: string; mask: string; proxy: string };

/**
 * The conditions this tool changed and has yet to put back, kept on the device beside this Mac's own record, an entry a
 * name: it lasts through the device's reboot, and a process with another state folder reads it too.
 */
export type DeviceRecord = {
  /** Each entry by its name, as written; none where the device holds none. */
  read(): Promise<Record<string, string>>;
  /**
   * Writes `name`'s entry, or takes it off where `entry` is undefined: with `settle`, once the setting put back would be
   * on the device's disk, where a device writes its settings late; else at once.
   */
  write(name: string, entry: string | undefined, settle?: boolean): Promise<void>;
  /** Once each entry taken off with `settle` is off: a session's end waits for it, a few seconds at most. */
  settled?(): Promise<void>;
};

/** What `call` does with a call: one comes in from the number, is answered, or ends. */
export type CallAct = 'ring' | 'accept' | 'end';

/**
 * set_device's name for a CA certificate a device is asked to trust: written down with the conditions by its SHA-256,
 * and taken back by it alone.
 */
export const CERTIFICATE = 'certificate';

/**
 * The device asks for its own passcode on the way, which a person types on the device and no tool does: what was done
 * stays as it is, and the same call again goes on from there.
 */
export class PasscodeWanted extends DeviceError {
  constructor(serial: string, what: string) {
    super(
      'PERMISSION_REQUIRED',
      `${serial} asks for its passcode ${what}: a person types it on the device`,
      'ask the person to type it on the device, and never for the passcode itself; then the same call again goes on from there',
    );
  }
}

export type DeviceCertificates = {
  /** Whether a CA goes on, and its trust is read, in the device's Settings app, as a person's hands would do it. */
  readonly inSettings?: boolean;
  /** What a hand does in the device's Settings to put it there, and to take it back: a person's, or a caller's tools. */
  steps?(file: string, url?: string): string;
  /**
   * Why appdyno cannot put the CA in `file` on this device, with what a person does instead; none: it can. `url`: where
   * appdyno's proxy gives that CA to a device a person points at it, which opens it there.
   */
  cannot(file: string, url?: string): Promise<string | undefined>;
  /** Whether it is on the device, trusted or not, where a device keeps the two apart, as an iPhone does. */
  installed?(sha256: string): Promise<boolean>;
  /** `name`: the CA's common name, where a device lists its CAs by that alone, and tells the SHA-256 of one it opens. */
  trusts(sha256: string, name?: string): Promise<boolean>;
  /** Trusts the one certificate in `file`, a PEM, whose SHA-256 is `sha256`; what the answer should add. */
  add(file: string, sha256: string): Promise<string | undefined>;
  /** Takes back that one and no other; `trustAlone`: one that was installed before stays, trusted no more. */
  remove(sha256: string, name?: string, trustAlone?: boolean): Promise<void>;
};

/**
 * A push by what it does: `alert` is seen, `background` wakes the app's code alone, `rich` carries an image, `tapped`
 * opens the app as a person's tap on one does, and `voip` (PushKit's) and `widgets` (WidgetKit's) are iOS's. A style
 * such as Android's inbox is no push of its own: the app draws it from what a `background` push hands its code.
 */
export const PUSH_TYPES = [
  'alert',
  'background',
  'rich',
  'live_activity',
  'tapped',
  'voip',
  'widgets',
] as const;
export type PushType = (typeof PUSH_TYPES)[number];
/** Said of a whole device's language that an app takes only as it starts, as a simulator's does. */
export const LANGUAGE_AT_START = 'an app already open takes it once it starts again';
/** What to do for a simulator's app not allowed notifications, which no tool can allow there. */
export const PUSH_NOT_ALLOWED_HINT = "allow them: the app's own prompt, answered as a system alert";
/** What to do for an Android app that was force-stopped, which takes no FCM message until it runs. */
export const PUSH_STOPPED_HINT = 'a force-stopped app takes none, as from FCM: launch it once';

/** A push by its fields, or by `payload`, the platform's own: APNs' on iOS, FCM's message on Android. */
export type Push = {
  type: PushType;
  title?: string;
  body?: string;
  /** An image, by a link or a file on this Mac. */
  image?: string;
  data?: Record<string, string>;
  payload?: Record<string, unknown>;
};

/** What a push is given beside its type. */
export type PushField = 'title' | 'body' | 'image' | 'data';

/**
 * How a device takes a push of this type, the fields it takes there, and the payload it would send, made of
 * placeholders; or why it cannot. `tokens`: the kinds of token it goes by, where a person may type one in a window.
 */
export type PushRoute = { type: PushType } & (
  | { route: string; fields: PushField[]; template: string; tokens?: PushTokenKind[] }
  | { why: string }
);

/** The fields a template is made of, for a person or an AI to put their own in. */
export const PUSH_PLACEHOLDERS: Push = {
  type: 'alert',
  title: 'Title',
  body: 'Body',
  image: 'https://example.com/image.png',
  data: { key: 'value' },
};

/** At most 10 pushes a minute to a device by Apple or Google, one a call: a push that went is counted, not one asked. */
export class PushRate {
  private readonly sent: number[] = [];

  /** Refuses while 10 went in the last minute. */
  check(now: number) {
    for (
      let first = this.sent[0];
      first !== undefined && now - first >= 60_000;
      first = this.sent[0]
    )
      this.sent.shift();
    if (this.sent.length >= 10)
      throw new DeviceError('UNSUPPORTED', '10 pushes a minute to a device at most: wait a little');
  }

  went(now: number) {
    this.sent.push(now);
  }
}

/** Which of an app's tokens a push goes by: its device's, a Live Activity's, push to start's, PushKit's, a widget's. */
export const PUSH_TOKEN_KINDS = ['device', 'activity', 'start', 'voip', 'widget'] as const;
export type PushTokenKind = (typeof PUSH_TOKEN_KINDS)[number];

/** `enroll`: a fingerprint or a face is known to the device; the others answer a request for one. */
export type BiometricAnswer = 'match' | 'nomatch' | 'enroll';

/** What happens to a device once that a window offers a person beside its conditions. */
export type DeviceEvent = 'biometric' | 'call' | 'sms';

/**
 * The photos and videos this tool added to a device's library, kept on this Mac as a condition is, to be taken out at
 * a restore or the session's end.
 */
export type AddedMedia = {
  /** Who answers for what is added from now: a session's owner; none, a command line's, holds until restore. */
  owner: Owner | undefined;
  /** Who holds what was added, where anything is. */
  holder(): { owner?: Owner | undefined } | undefined;
  /** Each file added, taken out of the library: `left`, one that changed since, which is not this tool's to delete. */
  takeOut(): Promise<{ removed: string[]; left: string[] }>;
};

/** What happens to a device once: a condition holds and is put back, an event is over when it is said. */
export type DeviceEvents = {
  /** Each type, by how this device takes it, for `app` where it is named: an app's build may take another route. */
  pushRoutes(app?: string): Promise<PushRoute[]>;
  /** Sends one to the app, by its type's route; what reached the app's code, for the answer. */
  push(app: string, push: Push): Promise<string>;
  /** A token a person typed in a window, for pushes to the app by Apple or Google: never an MCP client's. */
  pushToken?(app: string, token: string, kind?: PushTokenKind): void;
  /**
   * `setUp` changes a condition the answer needs, written down first to be put back; without it nothing is set up.
   * What else was done, for the answer.
   */
  biometric(
    answer: BiometricAnswer,
    setUp?: (name: SettingName, value: string) => Promise<void>,
  ): Promise<string | undefined>;
  /** Empties a simulator's keychain, and answers how many items it held. */
  resetKeychain(): Promise<number>;
  /** A call coming in from `number`, that call answered, or ended. */
  call(number: string, act: CallAct): Promise<void>;
  sms(from: string, text: string): Promise<void>;
  /** Why this device takes no `event`, in the words the event refuses with; none: it may take one. */
  cannot?(event: DeviceEvent): string | undefined;
};
