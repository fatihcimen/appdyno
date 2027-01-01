import { basename } from 'node:path';
import {
  FINE_MS,
  INSTALLED_APPS,
  notRunningLog,
  sleep,
  type LogLevel,
  type LogMark,
  type LogsAnswer,
  type LogsQuery,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { appProcesses, launched, type Devicectl } from './devicectl.js';
import { APPLE, localTime, PHONE_LOGS_NOTE, STAMP_CHARS } from './logs.js';
import { loadPhoneStream } from './mirror-phone.js';
import type { PhoneLogLine, PhoneStreamModule } from './phone-stream-port.js';

/**
 * A running app's log on an iPhone, as its log relay sends it, with the app left running: followed from the first launch
 * or read of the app in a session, kept in memory on this Mac until the session ends, and read as a simulator's is. Info
 * and debug lines are followed only while they are read: an app writes them for a follow alone, and is slowed by it.
 */

/** The ring's bounds, past which its oldest lines go: a tenth at a time, so a full ring is not shifted at each line. */
const MOST_LINES = 20_000;
const MOST_BYTES = 8 * 1024 * 1024;
const KEPT_AFTER = 0.9;
/** How long a read that begins a follow waits for lines: the relay sends none from before it asks. */
const FIRST_WAIT_MS = 1_000;
/** How long a follow may take to begin: an app started stopped for it stands on its first picture until then. */
const BEGIN_MS = 10_000;
/**
 * A follow that failed only after this long kept a launch waiting, and for `REST_MS` no launch asks the log again: an
 * iPhone Duo whose log service had stopped answering held each start of an app 8 to 22 s. A read still asks.
 */
const SLOW_MS = 2_000;
const REST_MS = 60_000;

/** As a simulator's compact log names a level. */
const LETTER: Record<PhoneLogLine['level'], string> = {
  default: 'Df',
  info: 'I',
  debug: 'Db',
  error: 'E',
  fault: 'F',
};
const ERROR = 3;
/** Each level's rank against a query's lowest, as the simulator's `log show` ranks them: a fault is an error. */
const RANK: Record<PhoneLogLine['level'], number> = {
  debug: 0,
  info: 1,
  default: 2,
  error: ERROR,
  fault: ERROR,
};
const LOWEST: Record<LogLevel, number> = { verbose: 0, debug: 0, info: 1, warn: 2, error: ERROR };
/** A line that says what was not seen: shown at any level. */
const MARK = 9;
/** What XCTest logs in the app's process, where appdyno's runner reads the screen and touches: never the app's. */
const RUNNER = 'com.apple.dt.xctest';

/** The relay, as an answer names where its lines came from. */
const LOG_RELAY = 'os_trace_relay';

const clock = (ms: number) => localTime(ms).slice(11);
/** To the millisecond, as a simulator's log stamps a line. */
const stamp = (ms: number) => `${localTime(ms)}.${String(Math.floor(ms) % 1000).padStart(3, '0')}`;

/** A line as a simulator's compact log prints it: its process is the one the answer names. */
export function phoneLine(l: PhoneLogLine) {
  const where = l.subsystem
    ? `[${l.subsystem}${l.category ? `:${l.category}` : ''}]`
    : `(${l.sender})`;
  return `${stamp(l.at)} ${LETTER[l.level]} ${where} ${l.message}`;
}

type Kept = {
  at: number;
  pid: number;
  rank: number;
  apple: boolean;
  library: boolean;
  text: string;
};

type Followed = {
  pid: number;
  /** With info and debug lines. */
  all: boolean;
  stop?: () => void;
  ended?: { at: number; why: string };
  /** Let go here, as its process was to be ended. */
  left?: boolean;
  /** What the first line after it must be preceded by: the span before it that was not seen. */
  mark?: string;
};

type AppLog = {
  kept: Kept[];
  bytes: number;
  from: number;
  followed?: Followed;
  /** Set while info and debug lines are asked for: what ends that. */
  all?: NodeJS.Timeout;
};

/** The span a new follow leaves unseen before it, or what it follows of the same process from now on. */
const gap = (was: Followed, pid: number, at: number, all: boolean) =>
  was.ended && !(was.left && was.pid !== pid)
    ? `the log was not followed from ${clock(was.ended.at)} (${was.ended.why}) to ${clock(at)}: lines between were not seen`
    : was.pid === pid
      ? `the log is followed again, ${all ? 'with' : 'without'} info and debug lines, from ${clock(at)}`
      : `process ${was.pid} is gone, and process ${pid} is followed from ${clock(at)}: lines between were not seen`;

export class PhoneLogs {
  private readonly apps = new Map<string, AppLog>();
  /** Where each app is on the phone, as last read: a reinstall moves it. */
  private readonly where = new Map<string, { url: string; developer: boolean }>();
  /** Until when a launch leaves the log alone. */
  private restsUntil = 0;

  constructor(
    private readonly ctl: Devicectl,
    private readonly load: () => Promise<PhoneStreamModule | undefined> = loadPhoneStream,
    private readonly now: () => number = Date.now,
  ) {
    ctl.ending = (bundle) => {
      this.leave(bundle);
    };
  }

  /**
   * Starts the app, or brings it forward as it is. A development build that is not running starts stopped and runs
   * once its log is followed, so its first lines are kept, a push token among them. What fails of the log leaves the
   * launch as it was.
   */
  async launch(bundle: string) {
    const rests = this.now() < this.restsUntil;
    const stream = rests ? undefined : await this.load().catch(() => undefined);
    const now = stream && (await this.running(stream, bundle).catch(() => undefined));
    if (stream && now?.pids.length === 0 && now.developer) {
      const started = await this.ctl.launch(bundle, undefined, undefined, true).catch(() => ({}));
      const pid = launched(started)?.processIdentifier;
      if (pid) {
        try {
          await this.follow(stream, bundle, pid).catch(() => undefined);
        } finally {
          await this.ctl.resume(pid);
        }
        this.moved(bundle, started);
        return;
      }
    }
    const j = await this.ctl.launch(bundle);
    this.moved(bundle, j);
    const pid = launched(j)?.processIdentifier;
    if (stream && pid) await this.follow(stream, bundle, pid).catch(() => undefined);
  }

  /** The app's lines kept, as a read of its log asks for them; the first read of an app begins its follow. */
  async read(q: LogsQuery): Promise<LogsAnswer> {
    const stream = await this.load().catch(() => undefined);
    if (!stream) return { lines: [], source: 'devicectl', note: PHONE_LOGS_NOTE };
    if (LOWEST[q.level] === 0) this.askAll(stream, q.app);
    let running = true;
    let why: string | undefined;
    try {
      const { pids } = await this.running(stream, q.app);
      running = pids.length > 0;
      const empty = (this.apps.get(q.app)?.kept.length ?? 0) === 0;
      if (running && !q.pid && (await this.follow(stream, q.app, Math.max(...pids))) && empty)
        await sleep(FIRST_WAIT_MS);
    } catch (e) {
      // an app not installed is refused as a launch would be; anything else of the phone's leaves the note
      if (e instanceof DeviceError && e.code === 'NOT_FOUND') throw e;
      why = (e as Error).message;
    }
    const log = this.apps.get(q.app);
    if (why && !log?.kept.length)
      return {
        lines: [],
        source: 'devicectl',
        note: `${PHONE_LOGS_NOTE} Its log relay was tried, and could not be followed: ${why}.`,
      };
    if (!log?.kept.length && !running)
      return { lines: [], source: LOG_RELAY, note: notRunningLog(q.app, false) };
    const lowest = LOWEST[q.level];
    const asked = (log?.kept ?? []).filter(
      (k) =>
        (!q.pid || k.pid === Number(q.pid) || k.rank === MARK) &&
        (q.since === undefined || k.at >= q.since) &&
        k.rank >= lowest &&
        (lowest === 0 || !k.apple || k.rank >= ERROR),
    );
    const shown = q.since === undefined ? asked.slice(-q.maxLines) : asked;
    const from = log?.from ?? this.now();
    const whole = q.since === undefined ? shown.length === asked.length : q.since < from;
    const note = why
      ? `the log is not followed now (${why}): these lines were kept before`
      : !running
        ? notRunningLog(q.app, true)
        : whole
          ? `the log is kept from ${clock(from)}: earlier lines were not seen`
          : undefined;
    const pid = q.pid ?? log?.followed?.pid;
    const system = shown.map((k) => k.apple || k.library);
    return {
      // a timed line's time is in its mark, as a simulator's is
      lines: shown.map((k) => (q.timed ? k.text.slice(STAMP_CHARS) : k.text)),
      ...(!q.app.startsWith(APPLE) && system.includes(true) && { system }),
      source: pid ? `${LOG_RELAY} pid ${pid}` : LOG_RELAY,
      ...(note && { note }),
      ...(running && lowest <= 1 && { fine: log?.followed?.all === true }),
      ...(q.timed && {
        marks: shown.map((k): LogMark => ({
          at: k.at,
          ...(k.rank === ERROR && { level: 'error' }),
        })),
      }),
    };
  }

  /** What is kept of the app now, starting nothing: where a token it printed in this session is. */
  kept(bundle: string): string[] {
    return this.apps.get(bundle)?.kept.map((k) => k.text) ?? [];
  }

  /** Lets go of an app's follow as the app is to be ended, and keeps its lines: the next launch or read follows it anew. */
  private leave(bundle: string) {
    const followed = this.apps.get(bundle)?.followed;
    if (!followed || followed.ended) return;
    followed.ended = { at: this.now(), why: 'the app was to be ended' };
    followed.left = true;
    followed.stop?.();
  }

  /** Lets go of every follow, and of what was kept. */
  close() {
    for (const log of this.apps.values()) {
      clearTimeout(log.all);
      log.followed?.stop?.();
      delete log.followed;
    }
    this.apps.clear();
  }

  /** The app's processes now, by the phone's own list, and whether it is a development build. */
  private async running(stream: PhoneStreamModule, bundle: string) {
    const procs = await stream.processes(this.ctl.udid);
    let app = this.where.get(bundle) ?? (await this.lookUp(bundle));
    let pids = appProcesses(procs, app.url);
    // where one of its name runs elsewhere it may have been installed again, and is looked up before it is called stopped
    const name = `/${basename(app.url)}/`;
    if (pids.length === 0 && procs.some((p) => p.executable?.includes(name))) {
      app = await this.lookUp(bundle);
      pids = appProcesses(procs, app.url);
    }
    return { pids, developer: app.developer };
  }

  private async lookUp(bundle: string) {
    const app = await this.ctl.app(bundle);
    if (!app?.url)
      throw new DeviceError(
        'NOT_FOUND',
        `${bundle} is not installed on this iPhone`,
        INSTALLED_APPS,
      );
    const found = { url: app.url, developer: app.builtByDeveloper === true };
    this.where.set(bundle, found);
    return found;
  }

  /** Where a launch says the app is now. */
  private moved(bundle: string, j: Record<string, unknown>) {
    const executable = launched(j)?.executable;
    const known = this.where.get(bundle);
    if (executable && known)
      this.where.set(bundle, {
        ...known,
        url: executable.slice(0, executable.lastIndexOf('/') + 1),
      });
  }

  private logOf(bundle: string): AppLog {
    const log = this.apps.get(bundle) ?? { kept: [], bytes: 0, from: this.now() };
    this.apps.set(bundle, log);
    return log;
  }

  /** The app's info and debug lines are asked for: the next follow has them, and the one there a while after the last ask not. */
  private askAll(stream: PhoneStreamModule, bundle: string) {
    const log = this.logOf(bundle);
    clearTimeout(log.all);
    log.all = setTimeout(() => void this.askUsual(stream, bundle, log), FINE_MS);
    // it holds up no process that is done
    log.all.unref();
  }

  /** The app's info and debug lines are asked for no more. */
  private async askUsual(stream: PhoneStreamModule, bundle: string, log: AppLog) {
    clearTimeout(log.all);
    delete log.all;
    const { followed } = log;
    if (followed?.all && !followed.ended)
      await this.follow(stream, bundle, followed.pid).catch(() => undefined);
  }

  /** Lets go of every app's info and debug lines now, as a flow begins: what it waits for and times is the app's own pace. */
  async usual() {
    const deep = [...this.apps].filter(([, log]) => log.all);
    const stream = deep.length ? await this.load().catch(() => undefined) : undefined;
    if (stream) await Promise.all(deep.map(([app, log]) => this.askUsual(stream, app, log)));
  }

  /** Follows the process, unless it is followed now with the lines that are asked for; true: a follow began. */
  private async follow(stream: PhoneStreamModule, bundle: string, pid: number): Promise<boolean> {
    const log = this.logOf(bundle);
    const all = log.all !== undefined;
    const was = log.followed;
    if (was?.pid === pid && !was.ended && was.all === all) return false;
    was?.stop?.();
    const at = this.now();
    const followed: Followed = { pid, all, ...(was && { mark: gap(was, pid, at, all) }) };
    log.followed = followed;
    const begun = stream.log(
      this.ctl.udid,
      pid,
      (l) => this.take(log, followed, l),
      (why) => (followed.ended = { at: this.now(), why }),
      all,
    );
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`the phone's log did not begin in ${BEGIN_MS / 1000} s`));
        // one that begins after all is not wanted any more: the next read begins its own
        void begun.then((stop) => stop()).catch(() => undefined);
      }, BEGIN_MS);
    });
    try {
      followed.stop = await Promise.race([begun, late]).finally(() => clearTimeout(timer));
    } catch (e) {
      followed.ended = { at, why: (e as Error).message };
      if (this.now() - at > SLOW_MS) this.restsUntil = this.now() + REST_MS;
      throw e;
    }
    // another follow took its place while it began, or it was let go meanwhile: nothing would end this one
    if (log.followed !== followed || followed.left) followed.stop();
    else this.flush(log, followed, at);
    return true;
  }

  private take(log: AppLog, followed: Followed, l: PhoneLogLine) {
    if (log.followed !== followed || l.subsystem === RUNNER) return;
    this.flush(log, followed, l.at);
    this.keep(log, {
      at: Math.floor(l.at),
      pid: l.pid,
      rank: RANK[l.level],
      apple: l.subsystem?.startsWith(APPLE) ?? false,
      // the system's font library names no subsystem, and writes eight faults as an app adds its fonts
      library: !l.subsystem && /^lib.+\.dylib$/.test(l.sender),
      text: phoneLine(l),
    });
  }

  /** The span a follow did not see, said once, before its first line. */
  private flush(log: AppLog, followed: Followed, at: number) {
    if (!followed.mark) return;
    const text = `${stamp(at)} -- ${followed.mark}`;
    delete followed.mark;
    this.keep(log, { at, pid: followed.pid, rank: MARK, apple: false, library: false, text });
  }

  private keep(log: AppLog, k: Kept) {
    log.kept.push(k);
    log.bytes += k.text.length;
    if (log.kept.length <= MOST_LINES && log.bytes <= MOST_BYTES) return;
    let n = 0;
    while (log.kept.length - n > MOST_LINES * KEPT_AFTER || log.bytes > MOST_BYTES * KEPT_AFTER) {
      log.bytes -= log.kept[n]?.text.length ?? 0;
      n++;
    }
    log.kept.splice(0, n);
    log.from = log.kept[0]?.at ?? log.from;
  }
}
