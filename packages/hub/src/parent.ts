import {
  MirrorSession,
  startViewer,
  type Device,
  type DeviceHardware,
  type MirrorOptions,
  type MirrorStatus,
  type ViewerStart,
} from '@appdyno/core';
import { ownInFront, windowControls, windowLook } from './controls.js';
import { windowPower } from './device-starts.js';
import { movieWhenAsked } from './movie-asked.js';
import { RunMovies } from './run-movies.js';
import { windowFlow } from './flow.js';
import { answerOf, followDevice, pausedWhenAsked } from './follow.js';
import { windowMeasures } from './measures.js';
import { pairWindows, type PairSide, type WindowPair } from './pair.js';
import type { PathWindow } from './path-run.js';
import { goalSends } from './window-goals.js';
import { windowLogs } from './window-logs.js';
import { windowTimeline } from './window-timeline.js';
import { windowNaming } from './window-naming.js';
import { windowData } from './window-data.js';
import { windowDesign } from './window-design.js';
import { windowViews } from './window-views.js';
import { windowNetwork } from './window-network.js';
import { windowSends } from './window-sends.js';
import { windowSettings } from './settings.js';
import { stateFile } from './state-file.js';
import { windowSweep } from './window-sweep.js';
import { windowTakeover } from './window-takeover.js';
import { windowUndo } from './window-undo.js';
import {
  answerWatches,
  askInApp,
  bringForward,
  focusAsked,
  handedOver,
  liveMirror,
  type MirrorFile,
  noteDevice,
  removeMirrorFile,
  type ServerContext,
  thisMirror,
  ToolError,
  writeMirrorFile,
} from '@appdyno/ops';

export type MirrorRun = {
  /** What the hub's sidebar calls a device, where it has one: the name its files and window go by. */
  nameOf?: (serial: string) => string | undefined;
  /** What the sidebar's list knows a device as, which is then not asked again. */
  knownAs?: (serial: string) => DeviceHardware | undefined;
  /** Named devices; none: the default device. */
  serials: string[];
  /** Every device, and with `watch` new ones as they come. */
  all?: boolean;
  watch?: boolean;
  /** At most this many windows, so that a rack of phones does not bury a Mac. */
  max: number;
  options: MirrorOptions;
  headless: boolean;
  /** A real window kept off every screen. */
  behind?: boolean;
  /** Where a device's window stands, when it is not a viewer of its own. */
  viewer?: (serial: string) => ViewerStart;
  /** Its devices stand in the hub's one window. */
  hub?: boolean;
  /** Two devices side by side, a touch on either going to both. */
  pair?: boolean;
  /** Its place in a row of windows, `k/n`, as Side by Side lays out the devices an agent holds. */
  row?: string;
  noInput: boolean;
  seconds?: number;
  /** Ends the run when it settles, as its time being up would: a caller's own clock. */
  ends?: Promise<unknown>;
  /** A person asked for the keyboard with `--focus`. */
  focus: boolean;
  /** An agent opened this window: input waits for a person's click. */
  inputOnClick: boolean;
  /** From its first picture, this movie of what the stream sends. */
  record?: string;
  log: (line: string) => void;
};

const describe = (s: MirrorStatus) => {
  switch (s.state) {
    case 'waiting':
      return `waiting ${s.need}`;
    case 'reconnecting':
      return `reconnecting, try ${s.attempt}`;
    case 'stopped':
      return `stopped: ${s.why}`;
    case 'live':
      return `live${s.picture ? ` ${s.picture.w}x${s.picture.h} ${s.picture.codec}` : ''}`;
    default:
      return s.state;
  }
};

const both =
  <T>(...parts: ((said: T) => void)[]) =>
  (said: T) => {
    for (const part of parts) part(said);
  };

/** The mirrors of one invocation, each with its own viewer; one failing leaves the others alone. */
export class Parent {
  readonly sessions = new Map<string, MirrorSession>();
  readonly done = new Map<string, Promise<MirrorStatus>>();
  /** What a goal's step does in each device's window, as its panes would. */
  readonly paths = new Map<string, PathWindow>();
  private readonly movies: RunMovies;
  /** Whether each device's window makes a movie now, a person's or an agent's. */
  readonly filming = new Map<string, () => boolean>();
  /** What each device is: it stays so as the hub runs, and asking again was part of every switch to it. */
  private readonly hardwareOf = new Map<string, Promise<DeviceHardware | undefined>>();
  private readonly sides: PairSide[] = [];
  private pair: WindowPair | undefined;
  /** What opens next stands beside what opened last. */
  pairing = false;
  /** What each session says of itself, as it changes: the room's, which keeps ready what it left. */
  onStatus: ((serial: string, status: MirrorStatus) => void) | undefined;
  /** A device no window shows is wanted: a question for a person, or a window another process asked for. */
  onAsk: ((serial: string) => void) | undefined;
  /** Another hub's window shows a device kept here: whether the room lets go of it. */
  onGive: ((serial: string) => boolean) | undefined;
  /** A device a person still had was handed back as its session ended, which no one pressed. */
  onHandedBack: ((serial: string) => void) | undefined;
  /** The devices no window shows, as the room keeps them ready: a session of one reads only its stream, from its open. */
  private readonly unseen = new Set<string>();
  /** The names of a window's buttons that nothing here took, each logged once. */
  private readonly untaken = new Set<string>();
  stopping = false;
  failed = false;

  constructor(
    private readonly ctx: ServerContext,
    private readonly o: MirrorRun,
  ) {
    this.movies = new RunMovies(o.log, () => (this.failed = true));
  }

  /** `again`: tried by itself and not as a person asked, so no other window comes forward for it. */
  async open(serial: string, again = false) {
    const running = liveMirror(serial);
    if (running && !(await this.given(running))) {
      if (await this.movieThere(running)) return;
      // the second window of a device is its first one, brought forward
      if (running.pid !== process.pid && !again) bringForward(running);
      throw new ToolError(
        this.o.hub
          ? `${this.o.nameOf?.(serial) ?? serial} is open in another Appdyno window, which was brought forward`
          : `${serial} already has a window: pid ${running.pid}, which was brought forward`,
        'DEVICE_CLAIMED',
      );
    }
    const device = this.ctx.deviceFor(serial);
    if (this.o.options.wifi && !device.mirror.wifi) {
      throw new ToolError(
        `--wifi is for an iPhone: ${serial} is on the network already if its address says so`,
        'INVALID_ARGUMENT',
      );
    }
    const file = {
      ...thisMirror(serial),
      ...(this.o.hub && { hub: true }),
      ...(this.o.headless && this.o.record && { records: true }),
    };
    let said = '';
    let live = false;
    const keep = stateFile();
    const own = this.o.knownAs?.(serial) ?? (await this.hardware(serial, device));
    const named = this.o.nameOf?.(serial);
    const hardware = own && named ? { ...own, name: named } : own;
    const controls = windowControls(
      device,
      hardware,
      () => session,
      windowMeasures(this.ctx, device, () => session),
      this.ctx.policy,
      (rotation) => flow.turned(rotation),
      async () => {
        await this.done.get(serial);
        await this.open(serial);
      },
    );
    const flow = windowFlow(this.ctx, device, hardware, () => session, controls.measuring);
    const sends = windowSends(
      this.ctx,
      device,
      () => session,
      flow.inOrder,
      hardware?.name ?? hardware?.model,
    );
    const saw = (front: string) => timeline.saw(front);
    const logs = windowLogs(this.ctx, device, () => session, saw);
    const network = windowNetwork(device, this.ctx.policy, () => session, sends.call, {
      recording: flow.recording,
      measuring: controls.measuring,
      inOrder: flow.inOrder,
      ...(this.ctx.person.clientNamed && { named: this.ctx.person.clientNamed }),
      ask: askInApp(this.ctx),
    });
    const timeline = windowTimeline(this.ctx, device, () => session, network);
    const naming = windowNaming(this.ctx, device, () => session, flow.inOrder, flow.rowsOf);
    const views = windowViews(device, () => session, sends.call, {
      recording: flow.recording,
      measuring: controls.measuring,
      latest: flow.latest,
    });
    const data = windowData(device, this.ctx.policy, () => session, {
      recording: flow.recording,
      measuring: controls.measuring,
      latest: flow.latest,
    });
    const design = windowDesign(this.ctx, device, () => session, {
      measuring: controls.measuring,
    });
    const sweep = windowSweep(device, () => session, sends.call, {
      recording: flow.recording,
      measuring: controls.measuring,
      hold: flow.holdAudits,
      restore: sends.restore,
      chosen: flow.baselineShown,
      // the pane's own choice of the file again, which judges the check shown against it as written
      judgeAgain: (file) => flow.onWindow({ op: 'control', name: 'auditBaseline', file }),
    });
    this.filming.set(serial, controls.filming);
    this.paths.set(serial, {
      ...goalSends(this.ctx, device, sends.call),
      measure: controls.measureFor,
      stop: controls.stopMeasure,
      record: flow.record,
      recording: flow.recording,
      front: () => ownInFront(device),
    });
    /** Each part takes what is its own, and the controls what is left. */
    const power = windowPower(this.ctx, () => session);
    const settings = windowSettings(() => session);
    const undo = windowUndo(() => session);
    const taken = windowTakeover(serial, () => session, this.ctx.person.clientNamed);
    const panes = [flow, sends, logs, network, timeline, naming, views, data, design, sweep];
    const parts = [...panes, power, settings, undo, taken];
    const session: MirrorSession = new MirrorSession({
      mirror: device.mirror,
      viewer: this.o.viewer?.(serial) ?? startViewer(this.o.headless, undefined, this.o.behind),
      look: {
        ...windowLook(hardware),
        ...((this.o.pair || this.pairing) && { pair: this.sides.length === 0 ? 'left' : 'right' }),
        ...(this.o.row && { row: this.o.row }),
      },
      press: controls.press,
      takeInput: (e) => this.pair?.input(serial, e) ?? false,
      onWindow: (m) => {
        const taken =
          this.pair?.control(m) || parts.some((p) => p.onWindow(m)) || controls.onWindow(m);
        // a press that came to nothing, with no word anywhere, is one a person cannot tell of
        if (taken || m.op !== 'control' || this.untaken.has(m.name)) return;
        this.untaken.add(m.name);
        this.o.log(`${serial}: the window sent "${m.name}", which nothing here takes`);
      },
      onInput: both(flow.input, timeline.input),
      options: this.o.options,
      title: serial,
      noInput: this.o.noInput,
      focus: this.o.focus,
      inputOnClick: this.o.inputOnClick,
      onDone: answerOf(serial),
      onChange: (status) => {
        if (this.o.record && status.state === 'live')
          this.movies.begin(serial, this.o.record, controls.movieTo);
        // a stop is the end of its file; a status written after would look like a mirror
        if (status.state !== 'stopped')
          keep({ ...file, status, ...(this.unseen.has(serial) && { kept: true }) });
        // what a window was told is gone with a viewer that came up again
        if (status.state === 'live' && !live) {
          this.pair?.again(serial);
          taken.again();
        }
        live = status.state === 'live';
        const line = describe(status);
        if (line !== said) {
          this.o.log(`${serial}: ${line}`);
          noteDevice(serial, line);
        }
        said = line;
        this.onStatus?.(serial, status);
      },
    });
    if (this.unseen.has(serial)) session.shown(false);
    this.sessions.set(serial, session);
    const watches = [
      answerWatches(serial, session),
      pausedWhenAsked(serial, session),
      movieWhenAsked(serial, () => session.status.state === 'live', controls.movieFor),
      taken.look,
    ];
    const unfollow = followDevice(serial, this.asksOf(serial, session), {
      each: () => {
        flow.follow();
        for (const watch of watches) watch();
      },
      heard: both(timeline.heard, controls.heard),
      appOf: this.ctx.person.clientApp,
    });
    this.done.set(
      serial,
      session.stopped.then(async (status) => {
        unfollow();
        if (taken.end() && !this.stopping) this.onHandedBack?.(serial);
        await flow.end();
        for (const part of [logs, timeline, views, data]) part.end();
        await design.end();
        const unstopped = await network.end();
        if (unstopped) this.o.log(`${serial}: the network capture did not stop: ${unstopped}`);
        this.pair?.end(serial);
        this.pair = undefined;
        this.sides.length = 0;
        await controls.end();
        for (const f of await sends.end()) this.o.log(`${serial}: not put back: ${f}`);
        removeMirrorFile(serial);
        device.close(true);
        this.sessions.delete(serial);
        this.paths.delete(serial);
        this.filming.delete(serial);
        if (status.state === 'stopped' && !this.stopping && status.why !== WINDOW_CLOSED)
          this.failed = true;
        return status;
      }),
    );
    await session.start();
    if (this.o.pair || this.pairing)
      this.standBeside({
        serial,
        name: hardware?.name ?? hardware?.model ?? serial,
        read: controls.read,
        session,
        press: controls.press,
        journey: controls.journey,
        stopMeasure: controls.stopMeasure,
      });
  }

  /** A side of a pair: the second begins it. */
  private standBeside(side: PairSide) {
    this.sides.push(side);
    const [one, other] = this.sides;
    if (one && other) {
      this.pair = pairWindows([one, other]);
      this.pair.begin();
    }
  }

  /** Asked once for each device; a failure is not kept. */
  private async hardware(serial: string, device: Device) {
    let known = this.hardwareOf.get(serial);
    if (!known) {
      known = device.hardware().catch(() => undefined);
      this.hardwareOf.set(serial, known);
    }
    const own = await known;
    if (!own && this.hardwareOf.get(serial) === known) this.hardwareOf.delete(serial);
    return own;
  }

  /** What a device's window is told of other processes: a question for a person on one out of sight is the room's too. */
  private asksOf(serial: string, session: MirrorSession): Pick<MirrorSession, 'tell'> {
    return {
      tell: (m) => {
        if ((m.op === 'banner' || m.op === 'approval') && m.id && this.unseen.has(serial))
          this.onAsk?.(serial);
        session.tell(m);
      },
    };
  }

  /**
   * Whether another hub, which only keeps the device ready, let go of it: for this one's window, or for a recorder where
   * its stream is at rest, as one that streams makes the movie itself.
   */
  private async given(running: MirrorFile) {
    const wanted = this.o.hub || (this.o.record && running.status.state !== 'live');
    return wanted && running.kept && running.pid !== process.pid ? handedOver(running) : false;
  }

  /** Whether the window that has the device's one stream makes this recorder's movie: no session of it opens here. */
  private async movieThere(window: MirrorFile) {
    if (!this.o.headless || !this.o.record || window.pid === process.pid) return false;
    const { over } = await this.movies.there(window, this.o.record);
    this.done.set(window.serial, over);
    return true;
  }

  /** Whether a window shows the device: out of sight, its session reads only its stream. */
  shown(serial: string, on: boolean) {
    if (on) this.unseen.delete(serial);
    else this.unseen.add(serial);
    this.sessions.get(serial)?.shown(on);
    // its file says so at once: a list of windows leaves out what is kept, and shows it again as it stands
    const f = liveMirror(serial);
    if (f?.pid === process.pid && !f.kept !== on) writeMirrorFile({ ...f, kept: !on || undefined });
  }

  /** A device left for long: its stream ends, and what its window runs, as a capture, goes on. */
  rest(serial: string) {
    void this.sessions.get(serial)?.rest();
  }

  /** One device's window, and all it holds, while the rest go on. */
  async close(serial: string, why: string) {
    await this.sessions.get(serial)?.stop(why);
    await this.done.get(serial);
  }

  /**
   * Another process asked for a window that stands here: the device it named alone, which the hub's window chooses as it
   * comes forward, or what is seen where it named none.
   */
  raise = () => {
    let named = false;
    for (const [serial, s] of this.sessions) {
      const asked = focusAsked(serial);
      if (!asked) continue;
      named = true;
      const kept = this.unseen.has(serial);
      if (asked === 'give' && kept && this.onGive?.(serial)) continue;
      if (kept) this.onAsk?.(serial);
      s.raise();
    }
    if (named) return;
    for (const [serial, s] of this.sessions) if (!this.unseen.has(serial)) s.raise();
  };

  async stopAll(why: string) {
    this.stopping = true;
    // a movie made in another process's window has no session here
    await Promise.all(
      [...new Set([...this.sessions.keys(), ...this.movies.serials])].map(async (serial) => {
        await this.movies.end(serial);
        await this.sessions.get(serial)?.stop(why);
      }),
    );
  }
}

const WINDOW_CLOSED = 'the window was closed';
