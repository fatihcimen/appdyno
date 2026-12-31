import {
  argumentsFor,
  envValues,
  heldDevices,
  flowFiles,
  flowsFor,
  flowsTagged,
  givenUp,
  inCall,
  opsFor,
  ownReach,
  poolStatus as statusOfPool,
  readTimings,
  renamedHint,
  rawNodes,
  shardOf,
  ToolError,
} from '@appdyno/ops';
import { must } from '@appdyno/core';
import { contextOf } from './allow.js';
import type { Device } from './device-types.js';
import { holdingOf } from './library-held.js';
import type { ReplayOptions, ReplayResult, StopSignal } from './replay-types.js';

export type * from './replay-types.js';

/**
 * Each tool's arguments and what it answers, by its name. The build writes this out from the tools' own schemas:
 * what is published needs no other package's types, and zod's are not among them.
 */
export type Tools = Record<
  string,
  { args: Record<string, unknown>; data: Record<string, unknown> }
>;

// oxlint-disable-next-line typescript/no-duplicate-type-constituents -- the build puts an interface in Tools' place, whose keys are names
export type ToolName = keyof Tools & string;

export type ConnectOptions = {
  /**
   * The device's serial, or a pool name, `pool:ios`, `pool:android` or `pool`: a free device of appdyno's pool, leased
   * in line. With none, the only one connected.
   */
  device?: string;
  /**
   * Devices held beside it, each by a short name of the program's, as `{ ios: udid, android: serial }`: a serial or a pool
   * name each, held at the first call, the first of them the default where `device` names none. `other(name)` drives
   * one, and a tool's `device` names one, as it does a server's held device.
   */
  devices?: Record<string, string>;
  /** The app the tools act on, where a call names none. */
  app?: string;
  /** Devices it may drive; with none, any. */
  allowDevices?: RegExp;
  /**
   * Links `open_link` opens with nothing asked, as `--allow-urls` gives a server, and the only ones it opens then. With
   * none, every deep link but one that installs an app, runs a shortcut or places a call: that is refused
   * `PERMISSION_REQUIRED`, as a program has no person to ask.
   */
  allowUrls?: RegExp;
  /** Drives a device another process holds, beside it, and holds it against none. `APPDYNO_SHARE=1` says so too. */
  share?: boolean;
  /**
   * How long a wait for what another process holds lasts, in ms: a free device of the pool, 5 minutes where none is
   * given, and a device named by its serial, refused `DEVICE_CLAIMED` at once where none is given.
   */
  waitMs?: number;
  /**
   * Folders a tool may write in where a call names the path, beside the folder the program runs in and appdyno's own
   * state folder: a path anywhere else is refused, `POLICY_DENIED`. `APPDYNO_ALLOW_WRITE` lists more, as `PATH` does.
   */
  allowWrite?: string[];
  /**
   * What runs on this Mac, as `--allow-build` lets a server: a project's own build scripts by `manage_app` `build_and_run`,
   * only where the project lies inside the folders above, and an expression in a simulator's app by `debug_app`
   * `evaluate`. Both go ahead without it too, but where `APPDYNO_ASK=1` is set: there each is refused
   * `PERMISSION_REQUIRED`, as a program has no person to ask. A `DYLD_…` name in a launch's `env`, which loads a library
   * into the app, goes in by it alone.
   */
  allowBuild?: boolean;
  /**
   * Texts never shown back in an answer, typed or put on the clipboard, as a test account's password. `APPDYNO_SECRETS`
   * (`a,b`) and the lines of the file `APPDYNO_SECRETS_FILE` names join them. Hidden in text alone: a screenshot and a
   * video show the screen as it was.
   */
  secrets?: string[];
  /** The same limits as one object, which `openDevice` takes too: see `Policy`. */
  policy?: Policy;
  /** An iPhone's signing for this device alone: see `Signing` and `TeamSigning`. */
  signing?: Signing | TeamSigning;
};

/**
 * What a program lets appdyno show and do, in one object that `connect` and `openDevice` both take. On `connect` each
 * field adds to the option of the same meaning: `secrets` to `secrets`, `write` to `allowWrite`, and `urls` stands in
 * place of `allowUrls`.
 */
export type Policy = {
  /** Texts never shown back, as a test account's password. Hidden in text alone, not in a picture. */
  secrets?: string[];
  /** The only apps that may be launched, stopped or cleared, and that a link may open in; with none, any. */
  apps?: string[];
  /** The only links that may be opened. */
  urls?: RegExp;
  /** Folders a file may be written in, beside the folder the program runs in and appdyno's own state folder. */
  write?: string[];
  /** `false`: no device passcode is saved, and none saved unlocks a device. */
  passcode?: boolean;
};

/**
 * What signs the runner for an iPhone: a development provisioning profile's path, and the keychain that holds its
 * identity, with its password where that keychain is locked. Given here it stands in place of `APPDYNO_IOS_PROFILE`,
 * `APPDYNO_IOS_KEYCHAIN` and `APPDYNO_IOS_KEYCHAIN_PASSWORD`, for this device alone. appdyno neither prints nor keeps
 * the password: read it from where secrets are kept, not from the source.
 */
export type Signing = { profile: string; keychain?: string; keychainPassword?: string };

/**
 * What signs the runner for an iPhone, by a team alone: its id in Xcode's accounts, in place of `APPDYNO_IOS_TEAM`.
 * Xcode makes the runner's profile with that team, and makes it again before it ends.
 */
export type TeamSigning = { team: string };

/** What a tool answered: the words a person would read, its images, and its data. */
export type Answer<N extends ToolName> = {
  text: string;
  images: { data: string; mimeType: string }[];
  data: Tools[N]['data'];
  /** With `raw`, every element of the screen the call left: see `ScreenNode`. */
  nodes?: ScreenNode[];
};

/** One element of the screen's tree, as `read_screen` with `raw: true` gives it in `data.nodes`. */
export type ScreenNode = {
  /** What `tap_screen` takes: none on an element no touch reaches. */
  ref?: string;
  type: string;
  label?: string;
  text?: string;
  identifier?: string;
  placeholder?: string;
  rect?: { x: number; y: number; width: number; height: number };
  /** Its parent's index in the list; none for a root. */
  parent?: number;
  flags: string[];
};

/** Every code a refusal has. One may be added in a minor release: a program that takes each apart has a default. */
export type ErrorCode =
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'DEVICE_GONE'
  | 'AGENT_UNAVAILABLE'
  | 'AGENT_CONFLICT'
  | 'AGENT_VERSION_MISMATCH'
  | 'UNSUPPORTED'
  | 'PERMISSION_REQUIRED'
  | 'NOT_FOUND'
  | 'NO_FOCUS'
  | 'APP_NOT_RUNNING'
  | 'POLICY_DENIED'
  | 'INVALID_ARGUMENT'
  | 'STALE'
  | 'SCREEN_OFF'
  | 'INTERNAL'
  | 'AMBIGUOUS'
  | 'CHECK_FAILED'
  | 'BUILD_FAILED'
  | 'DEVICE_CLAIMED'
  | 'DEVICE_LOCKED'
  | 'OFFLINE'
  | 'APP_STOPPED';

/**
 * A run as a program reads it: one whose teardown failed has not passed, as `appdyno test` exits 1 for it, whatever
 * its own steps came to.
 */
const told = <R extends { passed: boolean; teardown?: { ok: boolean }; cleanup?: string[] }>(
  run: R,
) => {
  const teardownFailed = run.teardown?.ok === false;
  return {
    ...run,
    passed: run.passed && !teardownFailed && !run.cleanup?.length,
    ...(teardownFailed && { teardownFailed }),
  };
};

/** What a refused call throws. `dispatched`: whether its touch went out, where it had one. */
export type Refusal = Error & { code: ErrorCode; hint?: string; dispatched?: boolean | 'unknown' };

/** What a call takes beside its arguments. */
export type CallOptions = {
  /**
   * Stops the call when it aborts: the call rejects with a `Refusal` whose `code` is `CANCELLED`. Its `dispatched` is
   * `false` where nothing of it had left for the device, and `'unknown'` once an action had: the screen says which.
   */
  signal?: StopSignal;
  /**
   * The answer also carries `nodes`, the tree of the screen the call left: the one an action's answer was read from,
   * with no second read, its words cleaned as the answer's are.
   */
  raw?: boolean;
};

export type Appdyno = {
  /** A tool of the MCP server, by its name. A refusal throws: see `Refusal`. */
  tool<N extends ToolName>(
    name: N,
    args: Tools[N]['args'],
    options?: CallOptions,
  ): Promise<Answer<N>>;
  /** Runs a flow file on this device, or on each of `devices` at the same time. */
  replay(file: string, options?: ReplayOptions): Promise<ReplayResult>;
  /** A device held beside the default by its name in `devices`, or a held device's serial: the default stays the default. */
  other(name: string): OtherDevice;
  /**
   * Puts back what it changed on the device, and lets it go. `cleanup`: what it could not put back, a line each, also
   * written to stderr; it does not reject for them.
   */
  close(): Promise<{ cleanup: string[] }>;
};

/** A device `connect` holds beside its default: its tools and a flow on it, as the default's are. */
export type OtherDevice = {
  tool: Appdyno['tool'];
  replay(file: string, options?: Omit<ReplayOptions, 'devices'>): Promise<ReplayResult>;
};

/** `run` as a call that `signal` stops, the way a client's cancel stops a server's: one stopped before it began does nothing. */
function stoppedBy<T>(signal: StopSignal | undefined, what: string, run: () => Promise<T>) {
  if (!signal) return run();
  if (signal.aborted) return Promise.reject(givenUp(what));
  // the type asks for less than the signal a program has to give
  return inCall({ signal: signal as AbortSignal }, run);
}

/** A device to drive from code: nothing is opened until the first call. */
export function connect(options: ConnectOptions = {}): Appdyno {
  const ctx = contextOf(options);
  const ops = opsFor(ctx);
  const flows = flowsFor(ctx);
  const ready = holdingOf(ctx, options.devices);
  const tool: Appdyno['tool'] = async (name, args, { signal, raw } = {}) => {
    const op = ops[name];
    if (!op) throw new ToolError(`no tool ${name}`, 'INVALID_ARGUMENT', renamedHint(name));
    await ready();
    const { blocks, data, nodes } = await stoppedBy(signal, name, async () => {
      const answer = await op.handler(argumentsFor(op, args));
      return { ...answer, ...(raw && { nodes: await rawNodes(ctx) }) };
    });
    return {
      text: blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n'),
      images: blocks.flatMap((b) => (b.type === 'image' ? [b] : [])),
      data,
      ...(nodes && { nodes }),
    };
  };
  const replayOne = async (
    file: string,
    { signal, ...o }: ReplayOptions = {},
  ): Promise<ReplayResult> => {
    await ready();
    if (!signal) return told(await flows.replay(file, o));
    const seen = { before: 0, after: 0 };
    const stopped = () => {
      const refusal = givenUp(file);
      // a step that was done touched the screen, and one that had begun may have
      refusal.dispatched = seen.after > 0 || (seen.before > 0 && 'unknown');
      return refusal;
    };
    const run = await stoppedBy(signal, file, () =>
      flows.replay(file, {
        ...o,
        // every step's action, a setup's too: one done touched the device, one begun may have
        progress: (at) => {
          seen[at]++;
        },
      }),
    ).catch((e: unknown) => {
      throw signal.aborted && (e as Refusal).code === 'CANCELLED' ? stopped() : e;
    });
    // a step its signal stopped is no failure of the flow
    if (signal.aborted && run.failure?.code === 'CANCELLED') throw stopped();
    return told(run);
  };
  /** `fn` on the held device `name`: all it calls finds that device's session. */
  const on = <T>(name: string, fn: () => Promise<T>) =>
    ready().then(() => ctx.holdings.onDevice(name, fn));
  /** A flow on each device at the same time, each one's run kept until all have ended: one result of them all. */
  const replayEach = async (
    file: string,
    devices: string[],
    o: ReplayOptions,
  ): Promise<ReplayResult> => {
    await ready();
    const serials = await heldDevices(ctx, devices, false);
    const ends = await Promise.allSettled(serials.map((s) => on(s, () => replayOne(file, o))));
    const runs = ends.map((e) => {
      if (e.status === 'rejected') throw e.reason;
      return e.value;
    });
    const failed = runs.findIndex((r) => r.failure);
    const failure = runs[failed]?.failure;
    return {
      passed: runs.every((r) => r.passed),
      steps: [],
      ...(failure && {
        failure: { ...failure, message: `${devices[failed] ?? ''}: ${failure.message}` },
      }),
      devices: Object.fromEntries(devices.map((d, k) => [d, must(runs[k], d)])),
    };
  };
  const replay: Appdyno['replay'] = (file, { devices, ...o } = {}) =>
    devices ? replayEach(file, devices, o) : replayOne(file, o);
  return {
    tool,
    replay,
    other: (name) => ({
      tool: (n, args, o) => on(name, () => tool(n, args, o)),
      replay: (file, o) => on(name, () => replayOne(file, o)),
    }),
    async close() {
      const cleanup = await ctx.end().catch((e: unknown) => [(e as Error).message]);
      ctx.close();
      // a close in a finally keeps resolving: what is left is said, and stays written down for the next session there
      for (const line of cleanup) process.stderr.write(`appdyno: could not put back: ${line}\n`);
      return { cleanup };
    },
  };
}

/** One test run, whole: what its `run.json` holds. The build writes it out from the record's own schema. */
export type RunRecord = import('@appdyno/ops').RunRecord;

/** What `runTests` takes: `connect`'s options but its devices, and what `appdyno test` takes as flags. */
export type RunTestsOptions = Omit<ConnectOptions, 'device' | 'devices'> & {
  /** `.flow` files, and folders whose files run in the order of their names. */
  files: string[];
  /** Each file runs on each of these in turn, a pool name as `connect` takes one; with none, on the only one connected. */
  devices?: string[];
  /** The run's folder: its record, verdict, page, JUnit and pull request text, and what each failure left. */
  artifacts?: string;
  /** Only the files that hold one of these tags, and none of `excludeTags`. */
  tags?: string[];
  excludeTags?: string[];
  params?: Record<string, string>;
  /** A file of `NAME=value` lines, as `--env-file` is. */
  envFile?: string;
  /** How many times a file that failed runs again: one that then passes is `flaky`, and fails the run with `failOnFlaky`. */
  retries?: number;
  failOnFlaky?: boolean;
  /** This part of the files split in `n`, the same on every machine, as `--shard i/n` is. */
  shard?: { i: number; n: number };
  /** A `run.json` or the `timings.json` that `appdyno test merge` writes: the parts are then dealt by time. */
  timings?: string;
  /** Each line the run says as it goes, as `appdyno test` prints them. */
  log?: (line: string) => void;
};

/**
 * Flow files on devices, as `appdyno test` runs them, with the same folder of report files: the record is the answer.
 * A run that failed is a record whose `verdict` is `FAIL`; what throws is a run that could not begin.
 */
export async function runTests(options: RunTestsOptions): Promise<RunRecord> {
  const { files, devices = [], artifacts = 'appdyno-artifacts', shard, timings } = options;
  // plain JavaScript can give anything
  if (!Array.isArray(files))
    throw new ToolError(
      'runTests takes files: a list of .flow files and folders',
      'INVALID_ARGUMENT',
    );
  if (shard && !shardOf(`${String(shard.i)}/${String(shard.n)}`))
    throw new ToolError('shard is { i, n }, with i from 1 to n', 'INVALID_ARGUMENT');
  const ctx = contextOf(options);
  // the program's own files, as a command line's are: what it names is read where it is
  const reads = ownReach(ctx.policy);
  try {
    const { record } = await flowsFor(ctx).test({
      files: flowsTagged(reads, flowFiles(reads, files), options.tags, options.excludeTags),
      devices,
      artifacts,
      params: options.params ?? {},
      ...(options.envFile && {
        fromFile: envValues(reads, options.envFile),
        envFile: options.envFile,
      }),
      ...(options.retries && { retries: options.retries }),
      ...(options.failOnFlaky && { failOnFlaky: true }),
      ...(shard && { shard }),
      ...(timings && { timings: readTimings(timings) }),
      command: ['runTests', ...files],
      ...(options.log && { log: options.log }),
    });
    return record;
  } finally {
    await ctx.end().catch(() => []);
    ctx.close();
  }
}

/** appdyno's pool of devices for lanes, as `poolStatus()` reads it. */
export type PoolStatus = {
  /** Each device `pool/pool.json` lists, running or stopped, and who holds it. */
  devices: {
    serial: string;
    platform: Device['platform'];
    name: string;
    /** The simulator or AVD it was made from. */
    from: string;
    made: string;
    state: 'running' | 'stopped';
    heldBy?: { pid: number; tool: string; since: string };
  }[];
  /** In line, first first, for a pool name or a device of the pool by its serial. */
  waiting: { for: string; pid: number; tool: string; since: string }[];
  host: { freeMb: number; load: number; cores: number; mostUp: number };
};

/**
 * appdyno's pool of devices for lanes, as `appdyno pool status --json` gives it: each device, running or not and who
 * holds it, who waits in line for one, and this Mac's free memory, load and cores.
 */
export async function poolStatus(): Promise<PoolStatus> {
  const ctx = contextOf({});
  try {
    return await statusOfPool(ctx);
  } finally {
    ctx.close();
  }
}
