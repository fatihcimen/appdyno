import type { DebugFrame, DebugThread } from './frames.js';
import type { DebugAdapter } from './wire.js';

/** An app to debug, as its device's driver reaches it. */
export type DebugTarget = {
  app: string;
  pid: number;
  adapter: DebugAdapter;
  /** What the adapter's `attach` takes. */
  attach: object;
  attachMs: number;
  /** What to do about an attach that ran out of that time, where the device's driver knows. */
  late?: string;
  /** Whether a module, by its path, is the app's own and not the system's. */
  own: (path: string) => boolean;
  /**
   * The adapter's exception filters, each with how near the throw the app's own code must be for a stop: a system's
   * own code throws, and catches, all day.
   */
  throws: Readonly<Record<string, number>>;
};

/** What a device's driver gives a debugger: absent where a device has none. */
export type DebugSource = {
  /** Its apps are processes of this Mac, as a simulator's are: what an expression runs reaches this Mac's files. */
  onThisMac?: boolean;
  open(app: string): Promise<DebugTarget>;
  /** The stacks read with no debugger, the app never standing still: undefined where that could not be done. */
  stacks?(app: string): Promise<DebugStacks | undefined>;
};

/** Where to stop: `Cart.swift:31`, a function's name, or `throw`; `when` holds, from the `hits`-th time on. */
export type DebugAt = { at: string; when?: string | undefined; hits?: number | undefined };
export type DebugBreakpoint = DebugAt & { file?: string; line?: number };

export type DebugStop = {
  why: 'breakpoint' | 'throw' | 'fatal' | 'step';
  /** In words: which breakpoint, or which kind of throw or crash. */
  what: string;
  /** The app's own words of a throw or a crash, which may hold what it keeps secret. */
  said?: string;
  thread: number;
  frames: DebugFrame[];
  /** When, in ms since the epoch. */
  since: number;
};

export type DebugVariable = { name: string; type?: string; value: string };
export type DebugLook = { frame: DebugFrame; variables: DebugVariable[] };
export type DebugStacks = {
  threads: DebugThread[];
  /** For how much of the time looked at the main thread was in the app's call it is in: 1 is a main thread that is held. */
  held?: { seconds: number; share: number };
};
export type DebugStep = 'over' | 'into' | 'out';

export type DebugLimits = {
  /** How long an app just attached to stands still for the first ask. */
  firstMs?: number;
  /** How long a stop nobody asks about holds the app. */
  holdMs?: number;
  /** How long an answer may take. */
  answerMs?: number;
  /** How long a step is waited for. */
  stepMs?: number;
};
