/**
 * How long a wait for a pool device or the host lasts where none is given: over calls, as each call answers within
 * `CALL_MS` and the same call made again waits on.
 */
export const WAIT_MS = 120_000;

/** The same for a person's command line and a program's own, which no client cuts short. */
export const OWN_WAIT_MS = 300_000;

/**
 * How long a client's call may wait, from its start, for a person, a device or the host: a client ends a request at
 * 60 s unless it says otherwise, so the call answers first, saying it still waits, and what it waited for stands on for
 * the same call made again.
 */
export const CALL_MS = 45_000;

/** Who acts in a Mac app's window: a person, whose calls are no agent's to show. */
export const WINDOW = 'appdyno window';

/** How a person is reached, and what a client is called to one. */
export type Person = {
  /** A server run --silent: a request for a person sounds nowhere, in a window or out of one. */
  silent?: boolean;
  /** A server run --quiet: a device that waits for a person tells nobody unasked. */
  quiet?: boolean;
  /** Reaches a person when there is no window to show a request in. */
  alertPerson?: (reason: string) => void;
  /** What a person calls the client that named itself this. */
  clientNamed?: (said: string) => string;
  /** Where the app of the client a person calls this is on this Mac. */
  clientApp?: (name: string) => string | undefined;
};

/** Where measures, baselines and a command line's state are kept, and what traces may take. */
type Storage = {
  /** Where measurements and their raw outputs are stored (this machine only). */
  measurements?: string;
  /** The project's baselines and budgets. */
  perf?: string;
  /** What traces and heap dumps may take on this Mac, in GB: `--trace-limit-gb`, `APPDYNO_TRACE_LIMIT_GB`. */
  traceLimitGb?: number;
  /** Only a user's own entry point sets this: a kept run looks at what traces take. */
  autoPrune?: boolean;
  /** A file to keep the selection and the diff baseline in between processes (the command line). */
  remember?: string;
};

/** Holding a device for the session, refusing one another live process holds. */
type Claims = {
  /** Use a device another process holds. */
  share: boolean;
  /** How this caller shares one, where it is not a server's way. */
  how?: string;
};

/** What a `ServerContext` is made with, beside its policy and providers. */
export type ContextOptions = {
  device?: string;
  app?: string;
  storage?: Storage;
  /** What a flight recorder keeps, from a person's own flag: an agent is not the one to ask for more of a screen. */
  flightSeconds?: number;
  /** Whole URLs in a timeline, query and all, from a person's own flag: it is a file that gets sent to people. */
  fullUrls?: boolean;
  claims?: Claims;
  /**
   * How long a wait for what another process holds lasts, in ms, as a person gave it: a free device of the pool, the
   * host for a measure, and a device named by its serial, which with none given is refused at once.
   */
  waitMs?: number;
  /** The same for a pool device and the host where none was given: `WAIT_MS` unless said. */
  defaultWaitMs?: number;
  /** Where a person who reads no client's progress is told what a wait is for: a command line's own lines. */
  say?: (line: string) => void;
  /** This process as a holder and as the owner of what a session leaves, as it is shown. */
  tool?: string;
  /** This tool's version, as a test run's record names it. */
  version?: string;
  /** How to run this tool again, for a window that outlives the call that opened it. */
  mirrorCommand?: string[];
  /**
   * A command line's way to keep a debugger past the command that puts it on an app: in a process of its own, which
   * this returns once it has. Without it, this process holds its debuggers.
   */
  holdDebugger?: (serial: string, app: string) => Promise<void>;
  person?: Person;
  /** A person started this command from the hub's window: a call it makes with no client is theirs, and no agent's. */
  byPerson?: true;
  /**
   * Where a flow's names find a value no param and no env file gives: a person's own command line's environment. A
   * server has none, as its own environment is no flow's to type.
   */
  env?: Record<string, string | undefined>;
  /** A person's own `--update-baselines`: a flow's `visual` steps save their baselines in place of comparing. */
  updateBaselines?: boolean;
  /** A release's gate, by a person's own `--min-samples`: a pass has that many samples on each side and no load on either. */
  minSamples?: number;
};
