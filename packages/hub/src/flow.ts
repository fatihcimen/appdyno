import { accessSync, constants, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  must,
  ORIENTATIONS,
  rotationOf,
  type Device,
  type DeviceHardware,
  type InputEvent,
  type Screen,
  type ViewerSaid,
  type WindowControl,
} from '@appdyno/core';
import { type Flow, type FlowStep, type Recording, stepLine } from '@appdyno/flows';
import { windowSteps } from './window-steps.js';
import { endNote, recordedSteps, SAVED_WHERE } from './flow-words.js';
import { REPLAY_RUNS, windowReplay } from './window-replay.js';
import { fileName, frontApp, stamp, toastOf, type WindowSession } from './controls.js';
import { windowInspector } from './inspect.js';
import { windowContext } from './measures.js';
import { pathOn } from './path-state.js';
import { followScreen } from './screen-follow.js';
import {
  activeRecording,
  addSteps,
  flagged,
  keepRecording,
  loadRecording,
  saveRecording,
  REPRO_FLOW,
  type ServerContext,
  type Session,
  shownSize,
  startRecording,
  stepOf,
  unrecorded,
} from '@appdyno/ops';

type FlowSession = Pick<WindowSession, 'tell' | 'status'>;

/** Where a replay of a recording begun on another device must start. */
const frontNote = (app: string | undefined) =>
  app
    ? `${app} is in front: a replay must start there`
    : 'What is in front has no name: a replay must start there';

/** A save as the toast at the picture's foot says it, with the file a click away: none to look at is no news. */
const savedNote = (where: string, steps: number, notes: number) =>
  `Saved ${where}: ${steps} steps${notes ? `, ${notes} to look at` : ''}`;

/** The folder of a person's tests, as a recording begun in Tests finds it: made where it is not there yet. */
function testsFolder(folder: string) {
  const at = resolve(folder);
  try {
    mkdirSync(at, { recursive: true });
    accessSync(at, constants.W_OK);
  } catch {
    throw new Error('nothing can be saved in the folder of your tests. Choose another in Tests.');
  }
  return at;
}

/**
 * Where what the window recorded is saved: the folder of a person's `tests`, where it was begun for it; a goal
 * reproducing a bug on the device takes it as its `repro.flow`, while it has none; else the Desktop, by the device's
 * name. What a window `ending` stopped is no goal's: it may be half.
 */
function savedTo(
  device: Device,
  hardware: DeviceHardware | undefined,
  ending: boolean,
  tests: string | undefined,
) {
  const name = `${fileName(device, hardware)} ${stamp()}.flow`;
  if (tests) return { file: join(tests, name), where: SAVED_WHERE.tests };
  const open = pathOn(device.serial);
  const goal = !ending && open?.path === 'reproduce_bug' ? join(open.dir, REPRO_FLOW) : undefined;
  if (goal && !existsSync(goal)) return { file: goal, where: SAVED_WHERE.goal };
  return { file: join(homedir(), 'Desktop', name), where: SAVED_WHERE.desktop };
}

/** The orientation a window's turn left the device in, as `set_device` names it: what a recording writes of it. */
const turnStep = (device: Device, rotation: 0 | 1 | 2 | 3) => {
  const own = device.hello?.screen;
  const value = ORIENTATIONS.find((o) => rotationOf(o, device.platform, own) === rotation);
  return value && stepOf('setting', {}, { name: 'orientation', value });
};

/**
 * What the pane shows of the recording: its lines, and its steps in a person's words with when each was written; while
 * it records, since when, and where Stop will save it, said before it does.
 */
const flowShown = (
  r: Recording | undefined,
  on: boolean,
  starting: boolean,
  known: ReturnType<typeof recordedSteps>,
  device: Device,
  hardware: DeviceHardware | undefined,
  tests: string | undefined,
) => ({
  op: 'flow' as const,
  on,
  starting,
  ...(on && { since: known.began(), saves: savedTo(device, hardware, false, tests).where }),
  ...(tests && { folder: tests }),
  lines: r?.state.steps.map(stepLine) ?? [],
  look: r ? flagged(r.flow()) : [],
  steps: r ? known.rows(r.flow(), true) : [],
});

/**
 * A recording stopped, kept, and saved where the window saves: what is said of it and what the pane shows of it; none
 * where nothing but the app's start was recorded, unless a goal takes it: a bug may be there as the app starts.
 */
function savedRecording(
  r: Recording,
  device: Device,
  hardware: DeviceHardware | undefined,
  ending: boolean,
  latest: Screen | undefined,
  tests: string | undefined,
) {
  r.state.running = false;
  keepRecording(r);
  const { file, where } = savedTo(device, hardware, ending, tests);
  if (where !== SAVED_WHERE.goal && !r.state.steps.some((st) => st.action !== 'launch'))
    return undefined;
  const notes = saveRecording(r, file, false, latest);
  const end = endNote(notes);
  return {
    said: savedNote(where, r.state.steps.length, notes.length),
    shown: { file, look: notes, ...(end && { end }) },
  };
}

/** A step from the window that is no input. */
function fromPane(m: ViewerSaid<'app'>): FlowStep | undefined {
  if (m.action === 'launch') return stepOf('launch', {}, { app: m.id });
  if (m.action === 'quit') return stepOf('stop', {}, { app: m.id });
  if (m.action === 'remove') return unrecorded(`removing ${m.id}`);
  return undefined;
}

/** A window's follower of its screen: read while `may` says, and a failure said once until a read goes again. */
function windowFollower(
  read: () => Promise<Screen>,
  may: () => boolean,
  closely: () => boolean,
  say: (text: string) => void,
) {
  let failing: string | undefined;
  return followScreen({
    read: async () => {
      const screen = await read();
      failing = undefined;
      return screen;
    },
    may,
    closely,
    failed: (e) => {
      if (failing !== e.message) say(`The screen could not be read: ${e.message}`);
      failing = e.message;
    },
  });
}

/**
 * What of a window wants its screen read. A covered or minimised window shows no one what it reads, but a recording
 * takes what an agent does under it.
 */
function windowReads(want: (on: boolean) => void) {
  const shown = new Set<string>();
  let recording = false;
  let inSight = true;
  const tell = () => want(recording || (inSight && shown.size > 0));
  return {
    recording(on: boolean) {
      recording = on;
      tell();
    },
    sight(on: boolean) {
      inSight = on;
      tell();
    },
    /** A pane that shows the screen's elements, or the pointer's: each wants it read while it shows. */
    pane(name: string, on: boolean) {
      if (on) shown.add(name);
      else shown.delete(name);
      tell();
    },
    end() {
      shown.clear();
      recording = false;
      tell();
    },
  };
}

/**
 * A window's flow: what a person does on it, written as a flow's steps, and what is under the pointer. It reads the
 * screen only while one of them is in use, as a read costs the device. The recording is the one `run_flow` keeps, on disk,
 * so that an agent's `run_flow record` takes a person's clicks too, and a window's takes an agent's calls.
 */
export function windowFlow(
  ctx: ServerContext,
  device: Device,
  hardware: DeviceHardware | undefined,
  session: () => FlowSession,
  measuring: () => boolean,
) {
  const own = windowContext(ctx, device);
  let reader: Session | undefined;
  let recording = false;
  let starting = false;
  let stopping = false;
  let auditing = false;
  let ours = false;
  /** The folder of a person's tests, where the recording was begun for it. */
  let tests: string | undefined;

  const say = (text: string) => session().tell({ op: 'note', text });
  const readerSession = async () => (reader ??= await own.session());
  const known = recordedSteps();

  const follow = windowFollower(
    async () => {
      const screen = await (await readerSession()).look();
      if (recording) known.seen(screen.list);
      // what is under the pointer is told anew of the screen a click made
      setImmediate(() => inspector.again());
      return screen;
    },
    () => session().status.state === 'live' && !measuring(),
    () => recording,
    say,
  );
  const reads = windowReads((on) => follow.want(on));
  const sizeOf = (screen: Screen) => shownSize(device.hello?.screen, screen.window);

  const tellFlow = (r: Recording | undefined, extra: Record<string, unknown> = {}) =>
    session().tell({
      ...flowShown(r, recording, starting, known, device, hardware, tests),
      ...extra,
    });
  const replays = windowReplay(ctx, device, known.names, (m) => session().tell(m));

  const steps = windowSteps({
    seen: follow.seen,
    keyOf: (usage) => device.mirror.keyOf(usage),
    fresh: async () => (await readerSession()).look().catch(() => follow.latest()),
    sizeOf,
    keyboardOf: (screen) => device.platformScreen.keyboardArea(screen.tree),
    recording: () => loadRecording(own, device.serial),
    say,
    wrote: (r, at) => {
      if (at !== undefined) known.doneAt(at);
      tellFlow(r);
    },
  });

  const inspector = windowInspector({
    device,
    fileName: () => `${fileName(device, hardware)} ${stamp()}`,
    latest: follow.latest,
    latestAt: follow.latestAt,
    moved: () => follow.changed(),
    sizeOf,
    tell: (m) => session().tell(m),
    say,
    assert: (step, aim) => {
      if (!recording) return false;
      steps.add(step, aim);
      return true;
    },
    recording: () => recording,
    may: () => session().status.state === 'live' && !measuring(),
    policy: ctx.policy,
  });

  const begin = async (folder?: string) => {
    starting = true;
    tests = undefined;
    tellFlow(undefined);
    try {
      const into = folder && testsFolder(folder);
      const s = await readerSession();
      const { app, mine } = await frontApp(device);
      if (mine) s.select(app);
      const first = await follow.first();
      known.begin(first.list);
      startRecording(own, device.serial, mine ? app : undefined, s.owner, undefined, first);
      const r = must(loadRecording(own, device.serial), 'the recording');
      // to the front if it runs: on another device, the way to where this one is
      if (mine) addSteps(r, stepOf('launch', {}));
      else say(frontNote(app));
      recording = ours = true;
      if (into) tests = into;
      reads.recording(true);
      tellFlow(r);
    } finally {
      starting = false;
      tellFlow(loadRecording(own, device.serial));
    }
  };
  const start = (folder?: string) =>
    begin(folder).catch((e: unknown) =>
      say(`No recording: ${e instanceof Error ? e.message : String(e)}`),
    );

  const stop = async (ending = false) => {
    stopping = true;
    await steps.finish().finally(() => (stopping = false));
    recording = ours = false;
    reads.recording(false);
    inspector.again(true);
    const r = loadRecording(own, device.serial);
    const saved = r && savedRecording(r, device, hardware, ending, follow.latest(), tests);
    if (r) session().tell(toastOf(saved?.said ?? 'Nothing was recorded', saved?.shown.file));
    tellFlow(saved ? r : undefined, saved?.shown);
    tests = undefined;
  };

  const trying = (work: () => Promise<void>) =>
    void work().catch((e: unknown) => say(e instanceof Error ? e.message : String(e)));

  return {
    /** A person's input, gone to the device already. */
    input: (e: InputEvent) => {
      if (recording) steps.input(e, Date.now());
      follow.touched(e);
    },

    /** A flow's steps as the pane lists them, with their times where they are the recording's. */
    rowsOf: (flow: Flow, recorded: boolean) => known.rows(flow, recorded),

    /** A recording runs: a step that restarts the app is refused by name. */
    recording: () => recording,

    /** The pane's Record as a goal's step presses it: settled once it records, or once it is saved, or why it is not. */
    record: async () => {
      if (replays.running()) throw new Error(REPLAY_RUNS);
      if (!starting && !stopping) await (recording ? stop() : begin());
    },

    /** A pane's action whose op writes its own step, as the Push pane's send: in turn with a recording's steps. */
    inOrder: <T>(work: () => Promise<T>) => (recording ? steps.act(work) : work()),

    /** The window turned the device, and the turn held: the screen is read anew, and a recording writes where it turned to. */
    turned(rotation: 0 | 1 | 2 | 3) {
      follow.changed();
      const step = recording && turnStep(device, rotation);
      if (step) steps.add(step);
    },

    /** A check with settings runs: the window audits none of the screens it makes. */
    holdAudits: inspector.hold,
    /** The screen as the follower last read it, while something wants it read. */
    latest: follow.latest,
    /** The baseline file the open panel chose for the app of the check shown: a check with settings takes no other. */
    baselineShown: inspector.baselineShown,

    /** What is the flow's of what the window says; false: it is another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op === 'sight') {
        reads.sight(m.on);
        return false;
      }
      const accessibility = m.op === 'paneWatch' && m.pane === 'accessibility';
      if (m.op === 'inspect' || accessibility) {
        if (accessibility) auditing = m.on;
        else inspector.pointing(m.on);
        inspector.audits(auditing);
        if (m.on) trying(() => readerSession().then(() => undefined));
        reads.pane(accessibility ? 'accessibility' : 'inspect', m.on);
        return true;
      }
      // the Views and Data panes read again as each screen settles, which the follower reads while one shows
      if (m.op === 'paneWatch' && (m.pane === 'views' || m.pane === 'data')) {
        reads.pane(m.pane, m.on);
        return false;
      }
      if (inspector.control(m)) return true;
      if (m.op === 'hover') inspector.hover({ x: m.x, y: m.y });
      else if (m.op === 'pick') inspector.pick(m);
      if (m.op === 'hover' || m.op === 'pick') return true;
      // a replay's own, and a recording that waits for it to end
      if (replays.control(m, recording || starting, say)) return true;
      if (m.op === 'control' && m.name === 'recordFlow') {
        // one begun in Tests goes on: only the control itself stops it
        if (!starting && !stopping && !(recording && m.folder))
          trying(recording ? () => stop() : () => start(m.folder));
        return true;
      }
      if (recording && m.op === 'control' && m.name.startsWith('measure')) {
        say('A measure restarts the app: stop the recording first');
        return true;
      }
      const step = recording && m.op === 'app' && fromPane(m);
      if (step) steps.add(step);
      return false;
    },

    /** A recording may start or stop elsewhere: its file says. */
    follow() {
      if (starting || recording === !!activeRecording(own, device.serial)) return;
      recording = !recording;
      ours = false;
      tests = undefined;
      if (recording) known.begin();
      reads.recording(recording);
      tellFlow(loadRecording(own, device.serial));
    },

    /** The window closed: what was recorded in it is kept, as a movie is. */
    async end() {
      replays.stop();
      inspector.end();
      if (ours) await stop(true).catch(() => undefined);
      recording = auditing = false;
      reads.end();
    },
  };
}
