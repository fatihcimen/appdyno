import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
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
import { type FlowStep, type Recording, stepLine } from '@appdyno/flows';
import { windowSteps } from './window-steps.js';
import { fileName, frontApp, stamp, type WindowSession } from './controls.js';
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

/** A save in the bar's capsule, which has room for few words: none to look at is no news. */
const savedNote = (where: string, steps: number, notes: number) =>
  `Saved ${where}: ${steps} steps${notes ? `, ${notes} to look at` : ''}`;

/**
 * Where what the window recorded is saved: a goal reproducing a bug on the device takes it as its `repro.flow`, while
 * it has none; else the Desktop, by the device's name. What a window `ending` stopped is no goal's: it may be half.
 */
function savedTo(device: Device, hardware: DeviceHardware | undefined, ending: boolean) {
  const open = pathOn(device.serial);
  const goal = !ending && open?.path === 'reproduce_bug' ? join(open.dir, REPRO_FLOW) : undefined;
  if (goal && !existsSync(goal)) return { file: goal, where: "in the goal's folder" };
  const name = `${fileName(device, hardware)} ${stamp()}.flow`;
  return { file: join(homedir(), 'Desktop', name), where: 'to the Desktop' };
}

/** The orientation a window's turn left the device in, as `set_device` names it: what a recording writes of it. */
const turnStep = (device: Device, rotation: 0 | 1 | 2 | 3) => {
  const own = device.hello?.screen;
  const value = ORIENTATIONS.find((o) => rotationOf(o, device.platform, own) === rotation);
  return value && stepOf('setting', {}, { name: 'orientation', value });
};

/** What the pane shows of the recording. */
const flowShown = (r: Recording | undefined, on: boolean, starting: boolean) => ({
  op: 'flow' as const,
  on,
  starting,
  lines: r?.state.steps.map(stepLine) ?? [],
  look: r ? flagged(r.flow()) : [],
});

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
    failed: (e) => {
      if (failing !== e.message) say(`The screen could not be read: ${e.message}`);
      failing = e.message;
    },
  });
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
  const { serial } = device;
  const own = windowContext(ctx, device);
  let reader: Session | undefined;
  let recording = false;
  let starting = false;
  let stopping = false;
  let inspecting = false;
  let auditing = false;
  /** The panes that read again as the screen settles, which want the follower while they show. */
  const following = new Set<string>();
  let ours = false;

  const say = (text: string) => session().tell({ op: 'note', text });
  const readerSession = async () => (reader ??= await own.session());

  const follow = windowFollower(
    async () => (await readerSession()).look(),
    () => session().status.state === 'live' && !measuring(),
    say,
  );
  const wanted = () => follow.want(recording || inspecting || auditing || following.size > 0);
  const sizeOf = (screen: Screen) => shownSize(device.hello?.screen, screen.window);

  const tellFlow = (r: Recording | undefined, extra: Record<string, unknown> = {}) =>
    session().tell({ ...flowShown(r, recording, starting), ...extra });

  const steps = windowSteps({
    seen: follow.seen,
    keyOf: (usage) => device.mirror.keyOf(usage),
    fresh: async () => (await readerSession()).look().catch(() => follow.latest()),
    sizeOf,
    keyboardOf: (screen) => device.platformScreen.keyboardArea(screen.tree),
    recording: () => loadRecording(own, serial),
    say,
    wrote: (r) => tellFlow(r),
  });

  const inspector = windowInspector({
    device,
    fileName: () => `${fileName(device, hardware)} ${stamp()}`,
    latest: follow.latest,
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

  const start = async () => {
    starting = true;
    tellFlow(undefined);
    try {
      const s = await readerSession();
      const { app, mine } = await frontApp(device);
      if (mine) s.select(app);
      const first = await follow.first();
      startRecording(own, serial, mine ? app : undefined, s.owner, undefined, first);
      const r = must(loadRecording(own, serial), 'the recording');
      // to the front if it runs: on another device, the way to where this one is
      if (mine) addSteps(r, stepOf('launch', {}));
      else say(frontNote(app));
      recording = ours = true;
      wanted();
      tellFlow(r);
    } catch (e) {
      say(`No recording: ${(e as Error).message}`);
    } finally {
      starting = false;
      tellFlow(loadRecording(own, serial));
    }
  };

  const stop = async (ending = false) => {
    stopping = true;
    await steps.finish().finally(() => (stopping = false));
    recording = ours = false;
    wanted();
    const r = loadRecording(own, serial);
    if (!r) {
      tellFlow(undefined);
      return;
    }
    r.state.running = false;
    keepRecording(r);
    if (!r.state.steps.some((st) => st.action !== 'launch')) {
      say('Nothing was recorded');
      tellFlow(undefined);
      return;
    }
    const { file, where } = savedTo(device, hardware, ending);
    const notes = saveRecording(r, file, false, follow.latest());
    say(savedNote(where, r.state.steps.length, notes.length));
    tellFlow(r, { file, look: notes });
  };

  const trying = (work: () => Promise<void>) =>
    void work().catch((e: unknown) => say(e instanceof Error ? e.message : String(e)));

  return {
    /** A person's input, gone to the device already. */
    input: (e: InputEvent) => {
      if (recording) steps.input(e, Date.now());
      follow.touched(e);
    },

    /** A recording runs: a step that restarts the app is refused by name. */
    recording: () => recording,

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
      const accessibility = m.op === 'paneWatch' && m.pane === 'accessibility';
      if (m.op === 'inspect' || accessibility) {
        if (accessibility) auditing = m.on;
        else inspecting = m.on;
        inspector.audits(auditing);
        if (m.on) trying(() => readerSession().then(() => undefined));
        wanted();
        return true;
      }
      // the Views and Data panes read again as each screen settles, which the follower reads while one shows
      if (m.op === 'paneWatch' && (m.pane === 'views' || m.pane === 'data')) {
        if (m.on) following.add(m.pane);
        else following.delete(m.pane);
        wanted();
        return false;
      }
      if (inspector.control(m)) return true;
      if (m.op === 'hover') {
        inspector.hover({ x: m.x, y: m.y });
        return true;
      }
      if (m.op === 'pick') {
        inspector.pick(m);
        return true;
      }
      if (m.op === 'control' && m.name === 'recordFlow') {
        if (!starting && !stopping) trying(recording ? () => stop() : start);
        return true;
      }
      if (recording && m.op === 'control' && m.name.startsWith('measure')) {
        say('A measure restarts the app: stop the recording first');
        return true;
      }
      if (recording && m.op === 'app') {
        const step = fromPane(m);
        if (step) steps.add(step);
      }
      return false;
    },

    /** A recording may start or stop elsewhere: its file says. */
    follow() {
      if (starting || recording === !!activeRecording(own, serial)) return;
      recording = !recording;
      ours = false;
      wanted();
      tellFlow(loadRecording(own, serial));
    },

    /** The window closed: what was recorded in it is kept, as a movie is. */
    async end() {
      inspector.end();
      if (ours) await stop(true).catch(() => undefined);
      inspecting = recording = auditing = false;
      following.clear();
      wanted();
    },
  };
}
