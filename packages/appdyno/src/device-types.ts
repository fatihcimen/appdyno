import type { ErrorCode, Policy, Signing, TeamSigning } from './library.js';

export type { ErrorCode, Policy, Signing, TeamSigning };

/** A place on the screen, in the units a touch takes: points on iOS, pixels on Android. */
export type Point = { x: number; y: number };

export type Rect = { x: number; y: number; width: number; height: number };

/** One element a person reads or taps. */
export type ScreenElement = {
  /** Its name on this screen and on the next read of it. */
  ref: string;
  role: string;
  /** Its words, cut short where they are long. */
  label: string;
  /** Its words uncut, where `label` is cut: what a selector's text is matched against. */
  whole?: string;
  /** Its identifier (an Android resource id without its package). */
  id?: string;
  rect: Rect;
  /** Its middle. */
  x: number;
  y: number;
  flags: ('clickable' | 'checked' | 'selected' | 'focused' | 'web')[];
  /** The place in `elements` of its nearest ancestor that is listed too; none for one that has none. */
  parent?: number;
  /** The app of the window it is in: a package on Android, a bundle id on iOS. */
  pkg?: string;
  /** Android: marked not important for accessibility, so a screen reader skips it. Set only when true. */
  notImportant?: boolean;
  /** Android: a screen reader reads it with what it holds as one. Set only when true. */
  screenReaderFocusable?: boolean;
  /**
   * Its place, from 0, in the order the tree gives a screen reader: each element, then what it holds. From `screen`
   * it is the tree's order alone; from `audit` on Android it also follows the elements that name another to be read
   * before or after. A screen reader may go another way, as VoiceOver does by place on the screen. None for an
   * element the tree does not hold, as the keyboard.
   */
  order?: number;
};

/** Names an element by what it shows instead of where it is. `index` picks one of several matches, from 0. */
export type Selector = { text?: string; id?: string; role?: string; index?: number };

/** One read of the screen. */
export type Screen = {
  elements: ScreenElement[];
  /**
   * What `elements` leaves out as under a panel drawn over it in its window, each with the panel (`by`): aiming at one
   * is refused saying so, as a touch at its place would land on the panel. Android tells what is drawn over what.
   */
  covered?: (ScreenElement & { by: ScreenElement })[];
  /** Names this read: what a touch takes as `before`. */
  hash: string;
  /** The app of the window in front. */
  foreground?: string;
  /** The screen's size, where the read shows it. */
  window?: { w: number; h: number };
};

export type OpenOptions = {
  /** The app the screen is read for, and the one `logs` reads where it names none. */
  app?: string;
  /** Devices it may drive; with none, any. */
  allowDevices?: RegExp;
  /** Drive a device another process holds, and hold it from no one. */
  share?: boolean;
  /**
   * How long a wait for what another process holds lasts, in ms: a free device of the pool, 5 minutes where none is
   * given, and a device named by its serial, refused `DEVICE_CLAIMED` at once where none is given.
   */
  waitMs?: number;
  /**
   * What this device may show and do. `secrets` are hidden in an element's `label`, `whole` and `id`, in log lines and
   * in an audit's words. `apps`: the only apps `launch`, `terminate`, `clearData` and `logs` take, and a link opens in.
   * `urls`: the only links `openLink` opens. `write`: folders `screenshot` may write a file in, beside the folder the
   * program runs in and appdyno's own state folder. A call outside them is refused `POLICY_DENIED`. A touch is still
   * a touch: none of this asks anything of one. The secrets and folders the environment names for a server are added:
   * `APPDYNO_SECRETS`, `APPDYNO_SECRETS_FILE` and `APPDYNO_ALLOW_WRITE`.
   */
  policy?: Policy;
  /** An iPhone's signing for this device alone, in place of the `APPDYNO_IOS_PROFILE` variables: see `Signing`. */
  signing?: Signing | TeamSigning;
};

export type TouchOptions = {
  /**
   * The `hash` of the read the touch was aimed on: the screen after the touch is settled against it. A touch (`tap`,
   * `longPress` or `swipe`) whose `before` is a read that no longer has in front what it had
   * is refused `STALE`, with nothing sent, while that read is among the last 8. Android compares on the device, as
   * the touch is sent, by the app windows of the two reads. iOS compares on this Mac, by one more read just before
   * the touch, of the reads this device object gave: another app in front, a system alert that came or went, an
   * alert or a sheet of the app's that came up or went away. What comes in front between that read and the touch is
   * not caught there, and a cover the app draws that is no alert or sheet is not seen as one. `key` and `typeText`
   * go to whatever is in front, and are never refused so. On `launch` and `openLink` it names the screen the call
   * began on, which is then no rest however long it holds: without it, a screen slow to come is answered for by the
   * one the call began on, where that one held still.
   */
  before?: string;
  /** How long the layout must hold to count as at rest, in ms: 200 with none given, 5000 at most. */
  quietMs?: number;
  /** The longest the call waits for that, in ms: 3000 with none given, 15000 at most. */
  maxMs?: number;
  /** Also answer `tree`, the screen the call left, from the read its settle made where the device gives one. */
  tree?: boolean;
};

/**
 * What a touch did. `settled`: whether the screen came to rest after it, in the time it waits. `ms`: how long that
 * took, from the touch, as the device counted it; none where it did not say. `tree`: asked with `tree: true`, the
 * screen it left.
 */
export type Touched = { settled: boolean; ms?: number; tree?: Screen };

/** `verified`: whether the field read back holds the text, where it can be read back. `submitted`: false where enter was not pressed. */
export type Typed = Touched & { verified?: boolean; submitted?: boolean };

/** What a refused call throws. */
export type DeviceRefusal = Error & { code: ErrorCode; hint?: string };

/**
 * Where a touch on an element goes. `why` says where that is not its middle. `own`: on its own switch, `other`, as a
 * switch row's middle is its label. `clear`: clear of `other`, a smaller control of other words at its middle, which
 * would take the touch, or above an iPhone's tab bar that stands over its middle, `other` the nearest tab. `covered`: at
 * its middle still, as no point of it is clear or as `other` is drawn over it there, as a search bar over a row scrolled
 * under it, and `other` may take the touch.
 */
export type Aimed = {
  element: ScreenElement;
  point: Point;
  why?: 'own' | 'clear' | 'covered';
  other?: ScreenElement;
  /** The read it was found on: what a touch takes as `before`. */
  on: string;
};

/** How `nameOf` says an element: `clean`, what its words pass through; `shownAs`, what writes the part in brackets. */
export type NameWords = { clean?: (text: string) => string; shownAs?: (was: string) => string };

export type ShotOptions = {
  /** `png` with none given. */
  format?: 'png' | 'jpeg';
  /** A JPEG's quality, 10 to 100. */
  quality?: number;
  /** Its longer side at most this many pixels. */
  maxPx?: number;
};

/** A picture of the screen, in pixels. */
export type Shot = { format: 'png' | 'jpeg'; width: number; height: number };

/** One line of an app's log. `at`: its time on the device's clock, in ms since the epoch, where the platform tells it. */
export type LogLine = { text: string; at?: number; level?: 'warn' | 'error' };

export type LogsQuery = {
  /** With none, the app the device was opened for. */
  app?: string;
  /** Lines from this time on, in ms since the epoch, by the device's clock; with none, the newest. */
  since?: number;
  /** 200 with none given, 1000 at most. */
  maxLines?: number;
  /** The least a line must be: `info` with none given. */
  level?: 'verbose' | 'debug' | 'info' | 'warn' | 'error';
};

/** `source`: where the lines came from. `note`: what the platform could not give. */
export type Logs = { lines: LogLine[]; source: string; note?: string };

/**
 * One crash of the app, as the platform kept it. `at`: when, as the platform says it. `detail`: the first lines of its
 * stack or description. `file`: the whole report, on this Mac.
 */
export type CrashReport = { at: string; reason: string; detail?: string; file?: string };

export type CrashesQuery = {
  /** With none, the app the device was opened for. */
  app?: string;
  /** Crashes from this time on, in ms since the epoch; with none, any. */
  since?: number;
  /** 5 with none given, 20 at most. */
  limit?: number;
};

/** `reports`: the newest first. `source`: where they came from. `note`: what the platform could not give. */
export type Crashes = { reports: CrashReport[]; source: string; note?: string };

/**
 * One window of the screen, as the device lists it: `layer`, higher over lower; `active`, the one a person acts in;
 * `focused`, the one keys go to. An iPhone lists the app in front and, over it, the system's alert.
 */
export type DeviceWindow = {
  type: 'app' | 'keyboard' | 'system' | 'overlay' | 'other';
  pkg?: string;
  rect: Rect;
  layer: number;
  active: boolean;
  focused: boolean;
};

/** `keyboard`: where the on-screen keyboard is, while it is open and the device says where. */
export type Windows = { windows: DeviceWindow[]; keyboard?: Rect };

export type Orientation = 'portrait' | 'landscape_left' | 'upside_down' | 'landscape_right';

/**
 * One accessibility finding. `type`: its kind, as `contrast` or `hitRegion`. `rule`: the rule's id, as `text-contrast`.
 * What the rules said of it is optional to a program of 1.3.1, and always there from 1.5.
 */
export type AuditIssue = {
  type: string;
  rule: string;
  /** One line, its values cut toward the failing side, never rounded. */
  message: string;
  /** The words of the element it is about, where it has any. */
  label?: string;
  /** Where that element is; none where it is gone. */
  rect?: Rect;
  /** 4 base32 characters, 6 where two of one audit would share 4: the same after the element's own fix. */
  id?: string;
  /** W3C ACT's: failed, or one for a person to decide. A pass is never said of an element. */
  outcome?: 'failed' | 'cantTell';
  confidence?: 'certain' | 'likely' | 'needs-human';
  /** `wcag`: a success criterion. `platform`: Apple's or Android's own guidance, never a WCAG failure. */
  class?: 'wcag' | 'platform' | 'bestPractice';
  /** The WCAG criteria it fails or leaves to a person, by number: `1.4.3`. */
  criteria?: string[];
  /** The AAA criteria it also misses, which a standard of AA does not count. */
  advisory?: string[];
  /** Where a platform or best-practice finding comes from: `under 48 dp`. */
  guidance?: string;
  /** What to search the source for: an id, a test tag, the words, or a path, the weakest. */
  key?: { kind: 'id' | 'testTag' | 'label' | 'path'; value: string };
  /** What was measured, unrounded: a contrast's ratio and colours, a target's size. */
  measured?: { kind: string } & Record<string, unknown>;
  /**
   * Whose API the element is set through, as `React Native`, and what said so: Compose's flag on the node, the element's
   * class, the simulator's view probe, the engine the app ships, the screen, or nothing (`unknown`).
   */
  origin?: {
    framework: string;
    by: 'semantics-id' | 'view-probe' | 'class' | 'app' | 'screen' | 'none';
  };
  /**
   * The API to change, never the words: `api` in that framework, `alt` the platform's other toolkit's where the origin
   * is unknown, and `grep`, the key as the source writes it, as `testID="pay"`.
   */
  fix?: { api: string; framework: string; alt?: string; grep?: string };
  /** Whose check it was: appdyno's own, or Apple's audit. */
  source?: 'appdyno' | 'apple-audit';
};

/**
 * `elements`: the screen the checks ran on, each with its `parent` and its `order`. `order`: their refs as a screen
 * reader goes through them. `truncated`: there were more issues than were asked for, or the time ran out. `standard`:
 * what the findings were counted against; `tested` and `untested`: its criteria a rule ran for, and the rest.
 */
export type Audit = {
  issues: AuditIssue[];
  truncated: boolean;
  elements: ScreenElement[];
  order: string[];
  standard?: 'wcag22-aa' | 'wcag21-aa' | 'wcag20-aa' | 'wcag22-aaa';
  tested?: string[];
  untested?: string[];
};

/** One device, whichever platform. */
export type Device = {
  readonly serial: string;
  readonly platform: 'android' | 'ios';
  /** An emulator or a simulator. */
  readonly virtual: boolean;
  /**
   * How an iPhone is driven once opened: `runner`, appdyno's signed runner, or `bare`, with nothing installed on it,
   * where what only the runner does is refused `UNSUPPORTED`. Undefined for other devices.
   */
  readonly drive?: 'bare' | 'runner';
  /** A new read of the screen, whatever window is in front. */
  screen(): Promise<Screen>;
  tap(at: Point, options?: TouchOptions): Promise<Touched>;
  longPress(at: Point, durationMs?: number, options?: TouchOptions): Promise<Touched>;
  swipe(from: Point, to: Point, durationMs?: number, options?: TouchOptions): Promise<Touched>;
  /** A key by its name, as `back`, `home` or `enter`, or a letter or digit. */
  key(key: string, options?: TouchOptions): Promise<Touched>;
  /** Types into the focused field, or the one at `at`, tapped first. */
  typeText(
    text: string,
    options?: { at?: Point; replace?: boolean; submit?: boolean } & TouchOptions,
  ): Promise<Typed>;
  /** Starts the app, or brings it in front, and waits for its first screen to come to rest, as `launch_app` does. */
  launch(app: string, options?: TouchOptions): Promise<Touched>;
  terminate(app: string): Promise<void>;
  /** The app in front. */
  foreground(): Promise<string | undefined>;
  /**
   * `aim` on the screen just now, and where the element is not there yet, on the screens of the next `waitMs` (1500
   * with none given, 0 for no wait), as a tool waits for one still coming.
   */
  aim(target: Selector | { ref: string }, options?: { waitMs?: number }): Promise<Aimed>;
  /**
   * A picture of the screen as it is: its bytes, or with `path` a file written there, which `policy.write` and the
   * two folders it adds to must hold. Secrets are hidden in text alone: a picture shows the screen as it was.
   */
  screenshot(options: ShotOptions & { path: string }): Promise<Shot & { path: string }>;
  screenshot(options?: ShotOptions): Promise<Shot & { data: Uint8Array }>;
  /** The app's own log lines, the oldest first, each a line of data. */
  logs(query?: LogsQuery): Promise<Logs>;
  /** The app's crashes the platform kept, secrets hidden in their words. */
  crashes(query?: CrashesQuery): Promise<Crashes>;
  /**
   * Opens a link, in `app` where one is given, and waits for the screen to come to rest: with `before`, for another
   * screen than the one it names, as a link may take a second to open its app. Refused
   * `POLICY_DENIED` for a scheme that reaches files or code, as a tool refuses it, for a link `policy.urls` does not
   * name, for one that would open in an app `policy.apps` does not, and for one that places a call unless
   * `policy.urls` names it.
   */
  openLink(url: string, options?: TouchOptions & { app?: string }): Promise<Touched>;
  /** The windows on the screen, and where the keyboard is. */
  windows(): Promise<Windows>;
  /** Turns the device. A quarter turn's name is the side its top goes to. */
  setOrientation(orientation: Orientation): Promise<void>;
  /**
   * The accessibility findings of the screen, with the elements the checks ran on and the order they are read in.
   * `standard`: what they are counted against, `wcag22-aa` where none is given.
   */
  audit(options?: { types?: string[]; maxIssues?: number; standard?: string }): Promise<Audit>;
  /** Clears the app's data, on an emulator or a simulator alone: on a phone it is refused `UNSUPPORTED`. */
  clearData(app: string): Promise<void>;
  /** Puts text on the device's clipboard. A text that holds a secret is refused `POLICY_DENIED`, as a tool refuses it. */
  setClipboard(text: string): Promise<void>;
  /** The text on the device's clipboard, secrets hidden; none where it is empty. */
  clipboard(): Promise<string | undefined>;
  /**
   * Whether this object's link to the device's agent is up, as the last call left it: the device is asked nothing and
   * nothing is started. False before a call that needs the agent, as a simulator reads by its helpers, and after
   * `stopAgent`.
   */
  agentRunning(): Promise<boolean>;
  /**
   * Ends the device's agent, the iOS runner or the Android agent, and lets the device go, as `close` does: what a
   * test does at its end, so that another driver can take the device. While another live process of this Mac uses
   * that agent it is refused `AGENT_CONFLICT`, unless `force`.
   */
  stopAgent(options?: { force?: boolean }): Promise<void>;
  /** Lets the device go, and leaves its agent running for the next to open it. */
  close(): Promise<void>;
};
