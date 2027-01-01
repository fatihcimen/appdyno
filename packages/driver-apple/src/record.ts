import { spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  run,
  pause,
  readVideo,
  RECORDS_ALREADY,
  stateDir,
  type RecordingFiles,
  type RecordingHandle,
  type ScreenRecorder,
  must,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { devicectlReady } from './first-launch.js';
import { simDisplays } from './sim-fold.js';
import { assertUdid, xcodeEnv } from './simctl.js';

const START_MS = 15_000;
/** Writing a long recording out takes a while. */
const STOP_MS = 120_000;
const logOf = (h: RecordingHandle) => String(h.log);
/** What a tool says, without the dump it adds for its own log. */
const whatToolSaid = (text: string) =>
  (text.trim().split('\n')[0] ?? '')
    .replace(/^ERROR:\s*/, '')
    .replace(/\s*\(com\.apple[^)]*\)/, '');

/** Why a recorder that printed `text` did not start; the Mac app's window may make a movie of a phone's one stream. */
export const notStarted = (why: string, text: string, hint?: string) =>
  text.includes(RECORDS_ALREADY)
    ? new DeviceError('DEVICE_CLAIMED', RECORDS_ALREADY, 'record again once that movie has ended')
    : new DeviceError(
        'UNSUPPORTED',
        `the recording did not start (${why}): ${whatToolSaid(text)}`,
        hint,
      );

/**
 * A tool on the Mac that records until SIGINT. It runs detached, as a command line's `stop` is another
 * process, with its output in a file to read back.
 */
class ToolRecorder implements ScreenRecorder {
  constructor(
    readonly extension: 'mp4' | 'mov',
    private readonly args: (file: string, maxSeconds: number) => string[],
    /** What the tool prints once it records; absent: it is up if it is still there after QUIET_MS. */
    private readonly started: RegExp | undefined,
    private readonly mark: string,
    /** The tool has no limit of its own: a sleeper ends it. */
    private readonly limits: boolean,
    private readonly stillNote?: string,
    private readonly refusedHint?: string,
    private readonly tool = 'xcrun',
    readonly lead?: ScreenRecorder['lead'],
    readonly oneAtATime?: boolean,
  ) {}

  /** What a sleeper asks of the recorder before it ends it, which tells that sleeper from any other process too. */
  private asks(pid: number) {
    return `ps -o command= -p ${pid} | grep -q ${this.mark}`;
  }

  /** Asks the recorder to end after `seconds`, if it is still that recorder; ends with `stop` too. */
  private sleeper(pid: number, seconds: number) {
    const child = spawn('sh', ['-c', `sleep ${seconds}; ${this.asks(pid)} && kill -INT ${pid}`], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return must(child.pid, "the sleeper's pid");
  }

  /** What must hold before the tool starts. */
  protected ready(): Promise<void> {
    return Promise.resolve();
  }

  async start(file: string, { maxSeconds }: { maxSeconds: number }): Promise<RecordingHandle> {
    await this.ready();
    const dir = join(stateDir(), 'video');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const log = join(dir, `${randomBytes(4).toString('hex')}.log`);
    const fd = openSync(log, 'w', 0o600);
    const child = spawn(this.tool, this.args(file, maxSeconds), {
      detached: true,
      stdio: ['ignore', fd, fd],
      env: xcodeEnv(),
    });
    closeSync(fd);
    child.unref();
    let exited: string | undefined;
    child.on('exit', (code, signal) => (exited = `exit ${String(code ?? signal)}`));
    child.on('error', (e) => (exited = e.message));
    const end = Date.now() + (this.started ? START_MS : QUIET_MS);
    const up = () => {
      const pid = must(child.pid, "the recorder's pid");
      return { pid, log, file, ...(this.limits ? {} : { sleeper: this.sleeper(pid, maxSeconds) }) };
    };
    for (;;) {
      const text = readFileSync(log, 'utf8');
      if (this.started?.test(text)) return up();
      if (exited || Date.now() > end) {
        if (!exited && !this.started) return up();
        if (!exited) child.kill('SIGKILL');
        rmSync(log, { force: true });
        throw notStarted(exited ?? `no word in ${START_MS} ms`, text, this.refusedHint);
      }
      await pause(100);
    }
  }

  /** Its own process, not another that took its number after it ended. */
  private async alive(pid: number, mark = this.mark) {
    const { stdout } = await run('ps', ['-o', 'command=', '-p', String(pid)]).catch(() => ({
      stdout: '',
    }));
    return stdout.includes(mark);
  }

  /** Ended as its process went, at its limit or not, when the movie or else its log was last written. */
  async endedAt(h: RecordingHandle): Promise<number | undefined> {
    if (await this.alive(Number(h.pid))) return undefined;
    const written = [String(h.file), logOf(h)].map(
      (f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0,
    );
    return Math.max(...written);
  }

  async stop(h: RecordingHandle): Promise<RecordingFiles> {
    const pid = Number(h.pid);
    const file = String(h.file);
    const wasAlive = await this.alive(pid);
    // its time may have come, and its number gone to a process of the person's
    if (h.sleeper && (await this.alive(Number(h.sleeper), this.asks(pid)))) {
      try {
        process.kill(Number(h.sleeper));
      } catch {
        // it went meanwhile
      }
    }
    if (wasAlive) process.kill(pid, 'SIGINT');
    const end = Date.now() + STOP_MS;
    while ((await this.alive(pid)) && Date.now() < end) await pause(100);
    if (await this.alive(pid))
      throw new DeviceError('TIMEOUT', `the recorder did not end in ${STOP_MS} ms`);
    const log = existsSync(logOf(h)) ? readFileSync(logOf(h), 'utf8').trim() : '';
    rmSync(logOf(h), { force: true });
    if (!existsSync(file))
      throw new DeviceError(
        'INTERNAL',
        `the recording failed: no file was written${log ? ` (${log.slice(-300)})` : ''}`,
      );
    const notes = wasAlive ? [] : [`the recorder had already ended: ${log.slice(-200)}`];
    const video = await readVideo(file).catch(() => undefined);
    if (video && video.frames <= 2 && this.stillNote) notes.push(this.stillNote);
    return { files: [file], ...(notes.length > 0 && { note: notes.join('; ') }) };
  }
}

const QUIET_MS = 3_000;

/**
 * A simulator's video keeps no time of its own. Against an app killed at a known moment on a screen that changes every
 * 100 ms, six runs at host load 4 to 7 put its first frame between 86 and 279 ms before `start` answered.
 */
const SIMULATOR_LEAD = { ms: 150, withinMs: 150 };

/**
 * A phone's stream keeps no time either, and comes with no steady lead. Against a tap that crashed an app, four runs on an
 * iPhone 13 Pro Max at host load 5 to 33 put its first frame from 398 ms before `start` answered to 840 ms after.
 */
const STREAM_LEAD = { ms: -220, withinMs: 620 };

/**
 * A simulator's own recorder. One with two displays, as a foldable, is asked which to record and refuses to start
 * until it is told: the one shown is then named, as devicectl says it, and the start made once more.
 */
class SimulatorRecorder extends ToolRecorder {
  private display: string[] = [];

  constructor(
    private readonly udid: string,
    private readonly displays = simDisplays,
  ) {
    super(
      'mov',
      (file) => [
        'simctl',
        'io',
        assertUdid(udid),
        'recordVideo',
        '--codec=h264',
        '--force',
        ...this.display,
        file,
      ],
      /Recording started/,
      'recordVideo',
      false,
      'a simulator writes a frame only when the screen changes, so a still screen gives a very short video',
      undefined,
      undefined,
      SIMULATOR_LEAD,
    );
  }

  override async start(file: string, limit: { maxSeconds: number }) {
    try {
      return await super.start(file, limit);
    } catch (e) {
      const shown = (await this.displays(this.udid)).find((d) => d.active)?.id;
      if (shown === undefined) throw e;
      this.display = [`--display=${String(shown)}`];
      return await super.start(file, limit).finally(() => (this.display = []));
    }
  }
}

/** It writes a QuickTime movie, whatever the file is called. */
export const simulatorRecorder = (udid: string): ScreenRecorder => new SimulatorRecorder(udid);

// shortcut: what `devicectl` prints once it records has not been seen, as the one phone tried (iPhone 13 Pro Max,
// iOS 27.0.1) lacks the capability and refuses at once; a process still there after QUIET_MS counts as recording.
// Read its output on a phone that has it and wait for that instead.
class DevicectlRecorder extends ToolRecorder {
  protected override ready() {
    return devicectlReady();
  }
}

const devicectlRecorder = (udid: string): ScreenRecorder =>
  new DevicectlRecorder(
    'mp4',
    (file, maxSeconds) => [
      'devicectl',
      'device',
      'capture',
      'screen-record',
      '--device',
      udid,
      '--destination',
      file,
      '--codec',
      'h264',
      '--duration',
      String(maxSeconds),
    ],
    undefined,
    'screen-record',
    true,
    undefined,
    'this phone does not offer it to devicectl: record on the phone (Control Center, Screen Recording), or with QuickTime Player on this Mac',
    'xcrun',
    undefined,
    true,
  );

/** This command's own file, beside what is built or in the published package. */
function mainFile(): string | undefined {
  return [
    new URL('./main.js', import.meta.url),
    new URL('../../appdyno/dist/main.js', import.meta.url),
  ]
    .map((u) => fileURLToPath(u))
    .find((f) => existsSync(f));
}

/**
 * A phone's own stream into a movie, by a mirror with no window, in a process of its own as a command line's `stop` is
 * another. It writes what the phone sends, with no second encode.
 */
const streamRecorder = (udid: string, main: string): ScreenRecorder =>
  new ToolRecorder(
    'mp4',
    (file, maxSeconds) => [
      main,
      'mirror',
      '--device',
      udid,
      '--headless',
      '--no-input',
      '--record',
      file,
      '--seconds',
      String(maxSeconds),
    ],
    /recording to /,
    `mirror --device ${udid}`,
    true,
    undefined,
    undefined,
    process.execPath,
    STREAM_LEAD,
    true,
  );

/** By its stream where this build has one; else as `devicectl` can, which not every phone offers. */
export function phoneRecorder(udid: string): ScreenRecorder {
  const main = mainFile();
  const stream = new URL('./phone-stream/index.js', import.meta.url);
  return main && existsSync(fileURLToPath(stream))
    ? streamRecorder(udid, main)
    : devicectlRecorder(udid);
}
