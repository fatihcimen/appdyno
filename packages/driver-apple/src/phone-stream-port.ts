import type { Socket } from 'node:net';
import type {
  DeviceState,
  InputEvent,
  InspectedElement,
  LiveSample,
  MirrorQuality,
  Need,
} from '@appdyno/core';

/**
 * What the phone's stream offers this package, and all it knows of it. What speaks to the phone lives in
 * `phone-stream/`, reached by one dynamic import in `mirror-phone.ts`: with that folder gone everything here still
 * builds, an iPhone keeps its runner, and its mirror is refused in words.
 */
export type PhoneStreamEvent =
  /** The picture's size and how it was agreed, once a stream runs. */
  | { kind: 'live'; w: number; h: number; mode: string }
  | { kind: 'state'; state: DeviceState }
  /** It ended, with what stands in the way if something does; `ended` follows a stop. */
  | { kind: 'lost'; why: string; need?: Need }
  | { kind: 'ended'; proved: boolean };

export type PhoneStreamHandle = {
  /** Where frames go from now on: a pipe a viewer holds open. */
  attach(file: string): void;
  input(e: InputEvent): void;
  keyframe(): void;
  /** Ends the stream, and says if the phone says it ended. */
  stop(): Promise<boolean>;
};

/** A condition of the phone's own, as Xcode's Devices window offers them: its profiles, and the one on. */
export type PhoneCondition = { id: string; profiles: string[]; on?: string };

export type PhoneStreamCheck = { ok: true } | { ok: false; need: Need; detail?: string };

/** A line of one process's log, as the phone's log relay hands it on. */
export type PhoneLogLine = {
  pid: number;
  /** Epoch ms by the phone's clock, to the microsecond. */
  at: number;
  level: 'default' | 'info' | 'debug' | 'error' | 'fault';
  /** The process's executable, by its file name. */
  process: string;
  /** The library or executable whose code wrote it, by its file name. */
  sender: string;
  message: string;
  subsystem?: string;
  category?: string;
};

/** What the phone says of itself that a readiness check reads: its battery in percent, and its free space. */
export type PhoneFacts = { battery?: { level: number; charging: boolean }; freeBytes?: number };

/** A process on the phone, as its own list names it. */
export type PhoneProcess = { processIdentifier: number; executable?: string };

/** A phone driven with nothing installed on it: one connection held, until closed or the phone goes. */
export type BarePhoneLink = {
  /** In points, as a touch is given. */
  screen: { w: number; h: number; density: number };
  /**
   * The keyboard lockdown names, as `tr_TR@sw=Turkish-Q;hw=Automatic`: keys go by its layout, which the phone may not
   * type by.
   */
  keyboard: string | undefined;
  osVersion: string;
  /** The phone's product type, as `iPhone14,3`. */
  model: string;
  /** Why the connection ended, once it has. */
  ended(): string | undefined;
  /** The app in front, as the phone's list of processes marks it; undefined for none, as on the home screen. */
  front(): Promise<string | undefined>;
  /** A touch, a key or a button, in the order given. */
  input(e: InputEvent): Promise<void>;
  /** The screen, a PNG. */
  picture(): Promise<Buffer>;
  /** Whether the phone said, beside its last picture, that its screen is off or a lock screen left on dimmed. */
  dark(): boolean;
  /** The accessibility service's walk of the screen. */
  elements(): Promise<InspectedElement[]>;
  /** What the field being typed in holds, where the walk reaches it and it is not secure. */
  typedValue(): Promise<string | undefined>;
  close(): void;
};

export type PhoneStreamModule = {
  /** The screen by the phone's own service, with no stream and nothing on the phone: a PNG, the one form it gives. */
  screenshot(udid: string): Promise<Buffer>;
  /** The screen by the phone's accessibility service, with no runner. */
  elements(udid: string): Promise<InspectedElement[]>;
  /** Activates what the screen, read now, has by that id or those words. */
  press(udid: string, name: string): Promise<InspectedElement>;
  /** A sample a second from the phone's own instruments until the answer is called. */
  live(
    udid: string,
    app: string | undefined,
    onSample: (s: LiveSample) => void,
  ): Promise<() => void>;
  /**
   * One process's log lines from now on, until the answer is called: nothing earlier is sent. `onEnd` says why, if the
   * phone ends it first; a process that ends leaves it open and silent. `all`: its info and debug lines too, which slow it.
   */
  log(
    udid: string,
    pid: number,
    onLine: (line: PhoneLogLine) => void,
    onEnd: (why: string) => void,
    all?: boolean,
  ): Promise<() => void>;
  /** The processes running on the phone. */
  processes(udid: string): Promise<PhoneProcess[]>;
  /** Its battery and free space, read only. */
  facts(udid: string): Promise<PhoneFacts>;
  /** The configuration profiles installed on the phone, by their identifiers. */
  profiles(udid: string): Promise<string[]>;
  /** Hands the phone a profile, which its Settings then lists as downloaded, to be installed there. */
  queueProfile(udid: string, profile: string): Promise<void>;
  /** Takes off the profile of that identifier and no other; false where the phone has none. */
  removeProfile(udid: string, id: string): Promise<boolean>;
  /** The phone's own conditions: slow network, thermal state. */
  conditions(udid: string): Promise<PhoneCondition[]>;
  /** Turns the one on off, then turns this one on, its connection held while this process lives. */
  induce(udid: string, condition?: { id: string; profile: string }): Promise<void>;
  /** Whether the field in focus is a secure one, as text must not reach it by a pasteboard. */
  secureFocused(udid: string): Promise<boolean>;
  /** The name of the field being typed in. */
  focusedField(udid: string): Promise<string | undefined>;
  /** Whether it goes by the network: at a person's word, or as a phone paired for it with no cable has nothing else. */
  onWifi(udid: string, asked?: boolean): Promise<boolean>;
  /** A connection to a port on the phone by the network, for what a cable would reach by usbmuxd. */
  portOnWifi(udid: string, port: number): Promise<{ socket: Socket }>;
  /** What can be known with no stream started. */
  check(udid: string, options?: { wifi?: boolean }): Promise<PhoneStreamCheck>;
  /** `display`: the built-in display to stream, the active one of a foldable's two; the main one where none is given. */
  start(
    udid: string,
    options: { quality: MirrorQuality; wifi?: boolean; display?: number },
    onEvent: (e: PhoneStreamEvent) => void,
  ): PhoneStreamHandle;
  /** Makes this Mac's own pairing for Wi-Fi, by the cable, with nothing asked on a phone that trusts it. */
  pair(udid: string, say: (words: string) => void): Promise<void>;
  /** The phone, to be driven with nothing installed on it. */
  bare(udid: string): Promise<BarePhoneLink>;
};
