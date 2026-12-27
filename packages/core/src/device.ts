import { must } from './must.js';
import type { PhoneLook, PhoneSteps } from './usb.js';
import type {
  SettleInput,
  Read,
  Tree,
  Hello,
  ActParams,
  ActResult,
  Point,
  Modifier,
  TextResult,
  ParamsOf,
  ResultOf,
  AuditType,
  AuditResult,
  Platform,
} from '@appdyno/protocol';
import type { TraceDigest } from './measure.js';
import type { MeasureSource } from './measure-source.js';
import type { PassiveSource } from './passive.js';
import type { LiveMetrics } from './mirror/live-metrics.js';
import type { PlatformScreen } from './screen/port.js';
import type { Need } from './mirror/need.js';
import type { CrownWord, SystemView } from './system-swipes.js';
import type { DebugSource } from './debug/types.js';
import type { Mirror } from './mirror/port.js';
import type { VirtualDevices } from './virtual.js';
import type { AppManager, LaunchHolds } from './device-apps.js';
import type { ScreenInspector, ScreenRecorder } from './device-capture.js';
import type { CloudDevices, CloudWork } from './device-cloud.js';
import type {
  AddedMedia,
  DeviceEvents,
  DeviceSettings,
  SettingsPage,
} from './device-conditions.js';
import type {
  CrashesAnswer,
  CrashesQuery,
  LogsAnswer,
  LogsQuery,
  NotificationsAnswer,
} from './device-logs.js';
import type { NetworkSource, WebInspector } from './device-network.js';
import type { ViewTree } from './device-views.js';
import type { ViewPlanes } from './view-planes.js';
import type { UiElement } from './screen/elements.js';
import type { Framework } from './framework-label.js';

/**
 * UIKit takes no touches during a push or a pop. The tree is final and the app's reports say all is still well
 * before it ends: a tap under 560 ms after the touch that went back was lost, 7 of 30, with the app reporting it.
 */
export const TRANSITION_MS = 650;

/**
 * Until when after an action a web view it brought up is watched for its page, which joins the tree seconds after the
 * view shows: an encyclopedia app's article came 5 to 7 s after the tap, on an iOS 27.2 simulator at load 6 to 31. An
 * answer the page had not reached by then says so.
 */
export const WEB_PAGE_MS = 10_000;

/** Whether a touch during a slide is lost, as UIKit drops it: Android's agent waits for rest before each action. */
export const SLIDE_DROPS_TOUCH: Record<Platform, boolean> = { android: false, ios: true };

/**
 * Whether a rotation counts from the device's own shape, as Android's does, so that a tablet wide as it stands is tall at
 * a quarter turn, and a named orientation takes the rotation of its shape there: iOS names its orientations as they are,
 * and a phone lying flat says it stands at 0, whatever its frame.
 */
export const TURNS_FROM_OWN_SHAPE: Record<Platform, boolean> = { android: true, ios: false };

/**
 * Whether a device's agent refuses a touch aimed on a read that no longer has in front what it had: Android's does, as
 * it sends the touch. An iPhone's does not, and what drives one compares the two reads itself first.
 */
export const AGENT_REFUSES_STALE: Record<Platform, boolean> = { android: true, ios: false };

/** The orientations a device is turned to by name, each a quarter turn on from the one before. */
export const ORIENTATIONS = [
  'portrait',
  'landscape_left',
  'upside_down',
  'landscape_right',
] as const;

/** A device lying flat, its screen as it stood: a simulator is laid so by Xcode 27, a phone only in a hand. */
export const LYING = ['face_up', 'face_down'] as const;

/**
 * The rotation a named orientation is on a device whose own screen is `own`: a tablet wide as it stands is tall three
 * quarter turns on, where Android puts its own portrait.
 */
export function rotationOf(
  orientation: (typeof ORIENTATIONS)[number],
  platform: Platform,
  own: Hello['screen'] | undefined,
) {
  const wideAsItStands =
    TURNS_FROM_OWN_SHAPE[platform] && !!own && own.w > own.h !== (own.rotation % 2 === 1);
  return ((ORIENTATIONS.indexOf(orientation) + (wideAsItStands ? 3 : 0)) % 4) as 0 | 1 | 2 | 3;
}

/** The named orientation a rotation is, as `rotationOf` turns one into the other. */
export function orientationOf(
  rotation: number,
  platform: Platform,
  own: Hello['screen'] | undefined,
) {
  const named = ORIENTATIONS.find((o) => rotationOf(o, platform, own) === ((rotation % 4) + 4) % 4);
  return must(named, 'an orientation of a quarter turn');
}

/** The system's Settings, an app of its own, at whatever page it opens. */
export const SETTINGS_APP: Record<Platform, string> = {
  android: 'com.android.settings',
  ios: 'com.apple.Preferences',
};

/** What draws a screen of native views where no other framework is over its content. */
export const NATIVE_TOOLKIT: Record<Platform, Framework> = {
  android: 'Android views',
  ios: 'UIKit',
};

/** Per-command limits (ms); the settle cap is added to an action's. */
export const TIMEOUTS = {
  hello: 10_000,
  action: 15_000,
  text: 30_000,
  read: 15_000,
  screenshot: 30_000,
  app: 60_000,
  /** The iOS platform audit takes seconds on a busy screen: a stuck-runner restart must not cut it. */
  audit: 30_000,
} as const;

/** `pidOf`: an app whose process the answer names, where the device's agent can tell it (`pid`). */
export type ActOptions = {
  settle?: SettleInput | false;
  read?: Read;
  before?: string;
  pidOf?: string;
};

export type TreeOptions = { maxDepth?: number; maxNodes?: number; asItIs?: boolean };

/** The OS by name, for a stored record too, which has no device to ask. */
const OS_NAMES: Record<Platform, string> = { android: 'Android', ios: 'iOS' };

/** The OS as people name it: Android 14, iOS 18.2. */
export const osName = (platform: Platform, version: string) => `${OS_NAMES[platform]} ${version}`;

/** What a device is, for how a window draws it: nothing here starts anything on it. */
export type DeviceHardware = {
  platform: Platform;
  /** What a window offers on this device, in the viewer's names. */
  controls: string[];
  /** A window lists the system's apps too: its own list may otherwise be empty. */
  systemApps?: boolean;
  /** What picks its frame: a maker's own word for it, such as a part number. */
  model?: string;
  /** What a person calls it, where that is not its model. */
  name?: string;
  color?: string;
};

/** One device, whichever platform: what the operations are written against. */
export type Device = {
  readonly platformScreen: PlatformScreen;
  readonly apps: AppManager;
  /** What this tool's launches of an app carry for a while: none where a launch takes nothing of the kind. */
  readonly holds?: LaunchHolds;
  readonly settings: DeviceSettings;
  readonly events: DeviceEvents;
  readonly recorder: ScreenRecorder;
  readonly network?: NetworkSource;
  readonly web?: WebInspector;
  readonly inspector?: ScreenInspector;
  /** A live picture of the device: nothing of it starts until asked, and no agent needs to be up first. */
  readonly mirror: Mirror;
  /** Numbers a second, for a person watching: none where this kind of device has no source. */
  readonly liveMetrics?: LiveMetrics;
  /** What can be read of an app with nothing of this tool's on the device: none where this kind of device has no way. */
  readonly passive?: PassiveSource;
  /** A debugger on a running app: what stops it, and reads its calls and their values. */
  readonly debug?: DebugSource;
  hardware(): Promise<DeviceHardware>;
  /** One attempt to close an open keyboard; the caller reads whether it went. */
  dismissKeyboard(): Promise<void>;
  /**
   * Waits on the device until the screen differs from `since` (no `since`: answers at once with it);
   * undefined where the device cannot wait itself, as a simulator with no runner up: the caller polls.
   */
  waitChange(
    since: string | undefined,
    timeoutMs: number,
  ): Promise<{ sig: string; tree?: Tree } | undefined>;
  readonly serial: string;
  readonly platform: Platform;
  /** An emulator or simulator: numbers compare only with the same kind of device. */
  readonly virtual: boolean;
  readonly hello: Hello | undefined;
  /**
   * The screen as it stands now, in tap units, with its quarter turns: the hello's is as it stood at the connect, and a
   * turn since, the host's or the app's own, changes it. Undefined where the device has no cheap way to say.
   */
  screenNow?(): Promise<Hello['screen'] | undefined>;
  /** What a phone needs before it is driven, read from it: what `doctor` says of it too. */
  readiness?(): Promise<Check[]>;
  /** Whether the last connect started a new agent. */
  lastStartWasCold: boolean;
  open(): Promise<Hello>;
  /**
   * What a first read and a first touch need, started in the background, and what a launch of `app` will ask: nothing
   * waits on it, nothing is refused by it.
   */
  warm?(app?: string): void;
  /**
   * What tells this device from another that answers to its serial later, as an AVD booted on the port of one that
   * ended, read with no agent; the same through a reboot. Undefined where a serial is one device's alone.
   */
  identity?(): Promise<string>;
  /** `forGood`: by its last owner; what a call still under way asks later connects no more, as nothing would close that. */
  close(forGood?: boolean): void;
  /** `asItIs`: a look that leaves a dark or locked screen so, for what reads with no one asking it to. */
  tree(opts?: TreeOptions): Promise<Tree>;
  /**
   * The native views of the app in front, where this kind of device can read them; with `placing`, the view at that index
   * of the walk carries the constraints that place it, where the device reads them. `elements` are the screen as it was
   * just read, for a device that tells a framework's parts by them: the same in a read and in the one that places a view
   * of it, so an index names one view in both.
   */
  views?(placing?: number, elements?: UiElement[]): Promise<ViewTree>;
  /**
   * The engine `app`'s package ships that draws its screens itself, Flutter's or React Native's; none where it ships
   * neither or could not be read. A simulator's says so through `views`, refused without a probe.
   */
  appFramework?(app: string): Promise<Framework | undefined>;
  /**
   * Each drawing view's own pixels, for the Views pane alone, as it runs the app's draw code: never part of a read of
   * the views. `read` names the views read they are of, and planes of a screen that changed since are refused `STALE`.
   */
  viewPlanes?(read: number): Promise<ViewPlanes>;
  act(action: ActParams, opts?: ActOptions): Promise<ActResult>;
  tap(p: Point, opts?: ActOptions): Promise<ActResult>;
  longPress(p: Point, durationMs?: number, opts?: ActOptions): Promise<ActResult>;
  swipe(from: Point, to: Point, durationMs?: number, opts?: ActOptions): Promise<ActResult>;
  /** A key by its name, or a letter or digit, with what is held during it. */
  key(key: string, opts?: ActOptions, modifiers?: Modifier[]): Promise<ActResult>;
  /** The words of what the system shows over the app and no read of the app has: none where a read has them all. */
  systemWords?(): Promise<string[]>;
  /** The read of the system's own app that draws over the app (iOS's home screen app), with what it shows there. */
  systemTree?(): Promise<Tree | undefined>;
  /** One of the system's own views, over what is on the screen. */
  openView(view: SystemView): Promise<void>;
  /** A watch's Digital Crown pressed or turned a screen's worth: none where the device has no crown. */
  crown?(word: CrownWord): Promise<void>;
  /** The pages of Settings this device opens by name, and no other. */
  readonly settingsPages: readonly SettingsPage[];
  /** Settings at a page or at an app's own; `row`: no link goes there, and this row of the page it opened does. */
  openSettings(to: { page: SettingsPage } | { app: string }): Promise<{ row?: string }>;
  /**
   * `secret`: a password or a listed secret, which no driver puts on a clipboard. `ready`: what must be done before
   * the first key goes, as a keyboard's corrections put off: a driver that touches the field itself may touch it
   * meanwhile.
   */
  typeText(
    text: string,
    opts?: {
      at?: Point;
      replace?: boolean;
      submit?: boolean;
      secret?: boolean;
      ready?: Promise<unknown>;
    } & ActOptions,
  ): Promise<TextResult>;
  screenshot(
    opts?: ParamsOf<'screenshot'>,
  ): Promise<{ meta: ResultOf<'screenshot'>; data: Buffer }>;
  audit(opts?: { types?: AuditType[]; maxIssues?: number }): Promise<AuditResult>;
  foreground(): Promise<string | undefined>;
  /** What is in front among all of a person's apps, where `foreground` can tell only of the one it was given; it may take seconds. */
  frontApp?(): Promise<string | undefined>;
  setClipboard(text: string): Promise<void>;
  getClipboard(): Promise<string | undefined>;
  /** `kept`: the host wrote the rotation lock down, and puts it back itself. */
  setOrientation(rotation: 0 | 1 | 2 | 3, kept?: boolean): Promise<void>;
  /**
   * `answered`: the app a system prompt asked to open the link in, answered on the way, as an iOS simulator asks.
   * `toFront`: the system gave the link to the screen in front with no new start, as Android says of a link equal to
   * the one that started the app's task, which reaches no activity then, and of one an activity on top takes anew.
   */
  // oxlint-disable-next-line typescript/no-invalid-void-type -- a driver whose links ask nothing answers nothing
  openUrl(url: string, pkg?: string): Promise<{ answered?: string; toFront?: true } | void>;
  launch(pkg: string): Promise<void>;
  /** Before `open`, when a first call is to launch this app: `launch` then takes up what began here. */
  launchAlongside(pkg: string): void;
  terminate(pkg: string): Promise<void>;
  /**
   * The app sent home and its process ended as the system ends one in the background for memory, what it saved kept for
   * its next launch; what the answer should add.
   */
  endInBackground?(app: string): Promise<string | undefined>;
  setLocation(lat: number, lon: number): Promise<void>;
  /** The device goes back to its real position. */
  clearLocation(): Promise<void>;
  /** Up now: a simulator starts its agent only for what needs it, and what is read goes another way once it is. */
  readonly agentUp: boolean;
  stopAgent(): Promise<void>;
  /** A session's end has this tool to take off the device, as `leave` does: a phone's, not an emulator's or a simulator's. */
  readonly leaves?: boolean;
  /**
   * A session is over: a phone keeps nothing of this tool where no other host uses it, its agent stopped and its files
   * gone. What it says it did; none where it left the device as it was.
   */
  leave?(): Promise<string | undefined>;
  logs(q: LogsQuery): Promise<LogsAnswer>;
  /** Lets go of the lines a read at debug has followed for a while, where they slow the app. */
  usualLog?(): Promise<void>;
  crashes(q: CrashesQuery): Promise<CrashesAnswer>;
  /** The notifications `app` posted, read and never posted: none where this kind of device cannot read them. */
  notifications?(app: string): Promise<NotificationsAnswer>;
  /** Its wall clock now, in ms since the epoch, read once: `measureClock` makes an offset of it, for any kind of device. */
  wallClock(): Promise<number>;
  /**
   * A memory warning to `app`, as the system sends one when memory runs short; `level`: Android's trim level. What the
   * answer should add, as that every app on the device gets it.
   */
  memoryWarning?(app: string, level?: string): Promise<string | undefined>;
  /** The device shaken, as a person shakes one; what the answer should add. */
  shake?(): Promise<string | undefined>;
  /**
   * Types this device's saved passcode on its own lock screen, and says how the device then stands. `secret` writes the
   * try down and answers the passcode: it is called once, after every check below has passed and before the first key,
   * and what it refuses is thrown on with nothing typed. A driver checks, each time:
   * - no lock screen behind a credential is up: `not locked`, and `secret` is not called;
   * - the screen in front is the system's own credential entry of this device's lock screen, by the system's word and
   *   not by what the screen shows, with no other window above it: never an app, a web page, a prompt inside an app
   *   (a purchase, a profile, a VPN), or Settings;
   * - the lock is a PIN or a password, not a pattern; it shows no wait ("try again in …"); and the device has been
   *   unlocked once since it started.
   * A check that fails is `DEVICE_LOCKED` in its own words, and nothing is typed or counted. The keys go one by one by
   * the path that sends keys, never by a shell's command line; the front window is asked again after the last key, and
   * the confirm is not sent if it changed. No key and no frame of the span reaches a log, a recording or a read. A
   * driver that has this refuses its reads `DEVICE_LOCKED` whenever such a lock screen is up.
   */
  typePasscode?(secret: () => Promise<string>): Promise<'unlocked' | 'not locked' | 'still locked'>;
  /**
   * A lock screen no passcode guards, a dark one too, opened as a person's press opens it, as a driver's read does by
   * itself: `passcode` where one guards it, which `typePasscode` is for. `DEVICE_LOCKED` where it stays.
   */
  openLock?(): Promise<'opened' | 'not locked' | 'passcode'>;
  /** React Native's dev menu asked for on the device itself, where it has a way of its own; the way, in words. */
  devMenu?(): Promise<string>;
  /** Photos and videos, each a file on this Mac, into the device's library; what the answer should add. */
  addMedia?(files: string[]): Promise<string | undefined>;
  /** What `addMedia` added, where this kind of device can take it out again. */
  readonly addedMedia?: AddedMedia;
  /** Whether the app has a live process. */
  appRunning(app: string): Promise<boolean>;
  /** Whether a launch has a screen of the app to come back to, where one may run without: a job's process on Android. */
  hasScreen?(app: string): Promise<boolean>;
  /** Its process id, where reading it is cheap enough to do on every action. */
  appPid?(app: string): Promise<string | undefined>;
  /** Whether the system holds the app's process for a crash dialog it shows, alive until that is answered. */
  appCrashing?(app: string): Promise<boolean>;
  readonly measure: MeasureSource;
  /**
   * How an iPhone is driven, once its agent started: by appdyno's signed runner, or with nothing installed on it, where
   * what only the runner does is refused by name.
   */
  readonly drive?: 'bare' | 'runner';
  /** A phone of a device service: billed while a session runs on it, which `leave` ends. */
  readonly cloud?: CloudWork;
};

/**
 * A doctor's finding. `blocks`: without it its driver drives no device, which is a warning while another driver can, and
 * a failure where none can.
 */
export type Check = {
  name: string;
  ok: boolean;
  warn?: boolean;
  blocks?: boolean;
  detail: string;
  fix?: string;
};

export type ListedDevice = {
  serial: string;
  state: string;
  ready: boolean;
  model?: string;
  /** What a person named it, as a simulator's name: a problem report leaves it out. */
  name?: string;
  /** How a phone is joined to this Mac. */
  link?: 'USB' | 'Wi-Fi';
  /** The serial it has on a cable, where this way in names it: a person has one phone, whatever the ways to it. */
  sameAs?: string;
  /**
   * The USB port a phone is on, as its driver names the port's path: `usb:1-1` on Linux, a location id on a Mac. A hub's
   * slot keeps it whichever phone is put in it.
   */
  port?: string;
  /** How an iPhone is driven when it is opened: by appdyno's signed runner, or with nothing installed on it. */
  drive?: 'bare' | 'runner';
};

/** What a listed device is: Android names an emulator by its port, and only a simulator is listed booted. */
export const kindOf = (
  d: Pick<ListedDevice, 'serial' | 'state'>,
): 'phone' | 'simulator' | 'emulator' =>
  d.serial.startsWith('emulator-') ? 'emulator' : d.state === 'booted' ? 'simulator' : 'phone';

/** The devices of one driver. */
export type DeviceProvider = {
  /** `state` is the driver's own word; `ready` says whether the device can be driven now. */
  list(): Promise<ListedDevice[]>;
  handles(serial: string): boolean;
  /** The serial a phone has on its cable, where this one names a way to it by the network: who holds one holds both. */
  onCable?(serial: string): string | undefined;
  /** What a person must do before a listed device can be driven, by reads that change nothing. */
  need?(device: { serial: string; state: string }): Promise<Need | undefined>;
  open(serial: string): Device;
  readonly virtual?: VirtualDevices;
  /** The device services this driver knows. */
  readonly cloud?: CloudDevices;
  /** What this driver needs of this machine and, with `serial`, of that device. */
  doctor?(serial?: string): Promise<Check[]>;
  /** What a person does for a phone of this kind in their hand: undefined for a phone of another kind. */
  guide?(look: PhoneLook): PhoneSteps | undefined;
  /** The tools this driver works through on this machine, each by its own name with its version: a test run's record names them. */
  tools?(): Promise<Record<string, string>>;
  /** A bounded table from a kept trace of this driver's kind: no device needed. */
  queryTrace?(
    tracePath: string,
    q: { sql?: string; table?: string; limit: number },
  ): Promise<TraceDigest | undefined>;
};
