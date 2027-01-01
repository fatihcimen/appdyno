import { accessSync, constants, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { pause, safeName, swipeThrough, SYSTEM_SWIPES } from '@appdyno/core';
import type {
  AppEntry,
  Device,
  DeviceHardware,
  MirrorSession,
  SystemSwipe,
  WindowControl,
} from '@appdyno/core';
import { checkApp, WINDOW, type ActivityLine, type Policy } from '@appdyno/ops';
import type { WindowMeasures } from './measures.js';
import { windowMovie } from './window-movie.js';
import { windowPerf } from './window-perf.js';

const SWIPES: Record<string, SystemSwipe> = SYSTEM_SWIPES;
/** What an agent's `manage_app` call does that puts an app on the device or takes one off. */
const APPS_CHANGE = new Set(['install', 'uninstall', 'build_and_run']);
/** A turn shows in the picture's shape by then, or the app in front refused it. */
const TURN_MS = 2_000;
const TURN_LOOK_MS = 100;

/** By the clock a person reads: a file's name is theirs, and it sorts as the ISO date does. */
export const stamp = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
    .toISOString()
    .replace(/\.\d+Z$/, '')
    .replace('T', ' ')
    .replace(/:/g, '.');

/** How a device looks on a window: its frame and the controls it has. */
export function windowLook(hardware: DeviceHardware | undefined) {
  const name = hardware?.name ?? hardware?.model;
  return {
    frame: { model: hardware?.model, platform: hardware?.platform, color: hardware?.color },
    controls: hardware?.controls ?? [],
    ...(name && { name }),
  };
}

export type WindowSession = Pick<
  MirrorSession,
  'send' | 'tell' | 'recording' | 'streamsItsOwn' | 'askAgain' | 'status'
>;

/**
 * A UI test's runner, appdyno's own among them, or a package of another app's tests: installed as a person's app is,
 * and never one of theirs, nor one to open.
 */
export const testRunner = (a: AppEntry) => a.test === true || a.id.endsWith('.xctrunner');

/** What is in front, whether it is a person's own app, and their apps, which tell it. */
export async function frontApp(device: Device) {
  const [app, listed] = await Promise.all([
    device.frontApp?.() ?? device.foreground(),
    device.apps.listApps(false),
  ]);
  const apps = listed.filter((a) => !testRunner(a));
  return { app, mine: !!app && apps.some((a) => a.id === app), apps };
}

/** The app in front where it is a person's own. */
export async function ownInFront(device: Device) {
  const front = await frontApp(device).catch(() => undefined);
  return front?.mine ? front.app : undefined;
}

/**
 * What a press came to, said once at the foot of its picture, with the file it wrote for Show in Finder: a `note`
 * says how the device stands, in its capsule, for seconds.
 */
export const toastOf = (text: string, file?: string) => ({
  op: 'toast' as const,
  text,
  ...(file && { file }),
});

/** A device's name, for a file. */
export const fileName = (device: Device, hardware: DeviceHardware | undefined) =>
  safeName(hardware?.name ?? hardware?.model ?? device.serial);

/** What the parts of a window's controls share. */
export type WindowParts = {
  device: Device;
  hardware: DeviceHardware | undefined;
  session: () => WindowSession;
  /** The device agent, started once for what is asked of the device past the stream: the window needs none of its own. */
  ready: () => Promise<unknown>;
  /** How the device stands, for the person, as a turn under way. */
  note: (text: string) => void;
  /** What a press came to, and the file it wrote. */
  result: (text: string, file?: string) => void;
  /** What is in front, and whether it is the person's own app. */
  frontApp: () => ReturnType<typeof frontApp>;
  /** A file's name for what is taken now: the device's, then the time. */
  stem: () => string;
};

/** Each turn of the picture, the first of which may start the device agent; `turned` hears of each that held. */
function windowTurns(
  { device, session, ready, note, result }: WindowParts,
  opened: () => boolean,
  turned: (rotation: 0 | 1 | 2 | 3) => void,
) {
  let rotation: 0 | 1 | 2 | 3 = 0;
  const sideways = () => {
    const { picture } = session().status;
    return picture && picture.w > picture.h;
  };
  let last: Promise<unknown> = Promise.resolve();
  const turn = async (by: 1 | 3) => {
    // a simulator's orientation has no way in but its runner, which a first turn may have to build
    note(opened() ? 'Rotating' : 'Rotating: the first time takes longer');
    await ready();
    const [was, shape] = [rotation, sideways()];
    rotation = ((rotation + by) % 4) as 0 | 1 | 2 | 3;
    await device.setOrientation(rotation);
    const end = Date.now() + TURN_MS;
    while (sideways() === shape && Date.now() < end) await pause(TURN_LOOK_MS);
    if (sideways() !== shape) {
      turned(rotation);
      return;
    }
    // an app that holds the screen as it is, such as a launcher: a turn left asked for would wait for the next app
    rotation = was;
    await device.setOrientation(was);
    result('The app in front does not turn');
  };
  // one at a time: a turn pressed while another waits for the picture would put back what that one asked for, and
  // leave the device turned under an app that does not turn. One that failed holds none back
  return (by: 1 | 3) => {
    const mine = last.catch(() => undefined).then(() => turn(by));
    last = mine;
    return mine;
  };
}

/**
 * The folder a person chose in Settings for screenshots, where it is one now: an absolute path to a folder there that
 * may be written to. It comes from a window, so nothing else is taken, and no folder is ever made for it.
 */
export function screenshotFolder(chosen: unknown): string | undefined {
  if (typeof chosen !== 'string' || !isAbsolute(chosen)) return undefined;
  try {
    if (!statSync(chosen).isDirectory()) return undefined;
    accessSync(chosen, constants.W_OK);
    return chosen;
  } catch {
    return undefined;
  }
}

/** Where a screenshot went, as its toast says it: the folder chosen, or the Desktop, and why where one was chosen. */
export function savedWords(chosen: unknown, folder: string | undefined, copied: boolean) {
  if (folder) return `Saved to ${basename(folder)}${copied ? ' and copied' : ''}`;
  const desktop = copied ? 'Saved to the Desktop and copied' : 'Saved to the Desktop';
  return chosen === undefined ? desktop : `${desktop}: ${SCREENSHOT_FOLDER_GONE}`;
}

/** Why a screenshot went to the Desktop where a person chose another folder. */
export const SCREENSHOT_FOLDER_GONE =
  'the folder chosen in Settings is gone or cannot be written to';

/**
 * A screenshot to the folder chosen in Settings, else the Desktop, as ⌘S saves, and to the pasteboard as well where
 * `alsoCopy`; or to the pasteboard only.
 */
async function screenshotOf(
  parts: WindowParts,
  copyOnly: boolean,
  alsoCopy = false,
  chosen?: unknown,
) {
  const { device, hardware, session, ready, result, stem } = parts;
  // no agent is started for what the device can answer without one
  const own = await device.mirror.screenshot?.('png');
  if (!own) await ready();
  const { data } = own ?? (await device.screenshot({ format: 'png' }));
  const folder = screenshotFolder(chosen);
  const file = copyOnly
    ? join(tmpdir(), `${fileName(device, hardware)}-${process.pid}.png`)
    : join(folder ?? join(homedir(), 'Desktop'), `${stem()}.png`);
  writeFileSync(file, data, { mode: 0o600 });
  if (copyOnly || alsoCopy) session().tell({ op: 'copied', file });
  if (!copyOnly) {
    result(savedWords(chosen, folder, alsoCopy), file);
    return;
  }
  // the file is gone in 2 s: nothing to show in Finder
  result('Copied');
  await pause(2_000);
  rmSync(file, { force: true });
}

/** The Apps pane: its list, and a launch, quit or removal of an app the policy allows. */
function windowApps({ device, hardware, session, ready }: WindowParts, policy: Policy) {
  /** The list, and what was just done to one of them, said with its name. */
  const listApps = async (done?: {
    id: string;
    what: (name: string) => string;
    caution?: boolean;
  }) => {
    // the person's own apps, as `manage_app list` names them, are told apart from the system's the device lists too
    const system = hardware?.systemApps === true;
    // and each with its icon, where the device's apps are on this Mac's disk: for the window, never an agent's list
    const [own, all, icons] = await Promise.all([
      device.apps.listApps(false),
      system ? device.apps.listApps(true) : undefined,
      device.apps.icons?.().catch(() => undefined),
    ]);
    const mine = new Set(own.map((a) => a.id));
    const apps = (all ?? own)
      .filter((a) => !testRunner(a))
      .map((a) => ({
        ...a,
        ...(mine.has(a.id) && { own: true }),
        ...(icons?.[a.id] && { icon: icons[a.id] }),
      }));
    const name = done ? (apps.find((a) => a.id === done.id)?.name ?? done.id) : undefined;
    session().tell({
      op: 'apps',
      apps,
      // on a person's phone, where nothing brings back what an app keeps, the pane asks before it removes one
      ...(device.virtual && { virtual: true }),
      ...(done && name && { note: done.what(name), ...(done.caution && { caution: true }) }),
    });
  };
  const actions: Record<string, (id: string) => Promise<unknown>> = {
    launch: async (id) => {
      checkApp(policy, id);
      await ready();
      await device.launch(id);
      // a launch answers once the process began, and one that ended as it started launched nothing
      const runs = await device.appRunning(id).catch(() => true);
      await listApps({
        id,
        what: (n) => (runs ? `Launched ${n}` : `${n} closed as it started`),
        caution: !runs,
      });
    },
    quit: async (id) => {
      checkApp(policy, id);
      await ready();
      await device.terminate(id);
      await listApps({ id, what: (n) => `Quit ${n}` });
    },
    remove: async (id) => {
      checkApp(policy, id);
      await device.apps.uninstall(id);
      await listApps();
    },
  };
  return { listApps, actions };
}

/**
 * What a window's controls do that is not one key to one device: gestures, captures and the Apps pane, which keeps to
 * `policy`'s apps as the Links and Push panes do. `turned` hears of each turn of the device that held.
 */
/** A shake, as an emulator's accelerometer reads one: only what its driver can shake offers it. */
async function shaken(device: Device, result: (text: string) => void) {
  if (!device.shake) throw new Error(NOT_SHAKEN);
  const said = await device.shake();
  result(said ? `Shaken: ${said}` : 'Shaken');
}

/** Said where a device has no shake of its own, as a simulator has none a tool can send. */
export const NOT_SHAKEN = 'Only an Android emulator can be shaken from here';

export function windowControls(
  device: Device,
  hardware: DeviceHardware | undefined,
  session: () => WindowSession,
  measures: WindowMeasures,
  policy: Policy,
  turned: (rotation: 0 | 1 | 2 | 3) => void = () => undefined,
  /** A stopped window's Try Again: its device's session opened anew, as choosing the device does. */
  again?: () => Promise<unknown>,
) {
  let opened: Promise<unknown> | undefined;
  const note = (text: string) => session().tell({ op: 'note', text });
  const result = (text: string, file?: string) => session().tell(toastOf(text, file));
  const trying = (work: () => Promise<unknown>) =>
    void work().catch((e: unknown) => note(e instanceof Error ? e.message : String(e)));
  const parts: WindowParts = {
    device,
    hardware,
    session,
    ready: () =>
      (opened ??= device.open().catch((e: unknown) => {
        opened = undefined;
        throw e;
      })),
    note,
    result,
    frontApp: () => frontApp(device),
    stem: () => `${fileName(device, hardware)} ${stamp()}`,
  };
  const rotate = windowTurns(parts, () => opened !== undefined, turned);
  const presses: Record<string, () => Promise<void>> = {
    rotateLeft: () => rotate(1),
    rotateRight: () => rotate(3),
  };
  const movie = windowMovie(parts);
  const perf = windowPerf(parts, measures);
  const apps = windowApps(parts, policy);

  return {
    /** A measure runs: what reads the screen stays out of its numbers. */
    measuring: perf.measuring,

    movieTo: movie.movieTo,
    movieFor: movie.movieFor,
    filming: movie.filming,

    /** A press of what is more than a key; `false` leaves it to the device's own. */
    press: (button: string) => {
      const swiped = SWIPES[button];
      if (swiped) trying(() => swipeThrough(swiped, (e) => session().send(e)));
      else if (presses[button]) trying(presses[button]);
      else return false;
      return true;
    },

    journey: perf.journey,
    measureFor: perf.goal,
    stopMeasure: perf.stop,

    /** What is on the screen, by the device agent, which starts for it. */
    read: async () => {
      await parts.ready();
      return device.tree();
    },

    /** An agent's call on this device: one that installed or removed an app lists the apps again, for the Apps pane. */
    heard: ({ tool, ok, args, client }: ActivityLine) => {
      const { action } = (args ?? {}) as { action?: unknown };
      if (ok && client !== WINDOW && tool === 'manage_app' && APPS_CHANGE.has(String(action)))
        trying(() => apps.listApps());
    },

    /** A control of the window that is no input: a person's, however input is set; false: nothing here takes it. */
    onWindow(m: WindowControl): boolean {
      if (m.op === 'perfWatch') {
        trying(() => perf.want(m.on, m.network === true));
        return true;
      }
      if (m.op === 'app') {
        // an action the window has and this side does not lists the apps, as a list does
        const act = m.action === 'list' ? undefined : apps.actions[m.action];
        trying(act && m.action !== 'list' ? () => act(m.id) : () => apps.listApps());
        return true;
      }
      if (m.op !== 'control') return false;
      // a stopped session asks nothing of its device again: what stopped it opens anew
      if (m.name === 'reconnect')
        if (session().status.state === 'stopped' && again) trying(again);
        else session().askAgain();
      else if (m.name === 'record') trying(movie.record);
      else if (m.name === 'measureLaunch') trying(() => perf.measure(measures.launch));
      else if (m.name === 'measureScroll') trying(() => perf.measure(measures.scroll));
      else if (m.name === 'journey') trying(() => perf.journey(m.file));
      else if (m.name === 'measureAgain') trying(perf.again);
      else if (m.name === 'measureStop') perf.stop();
      else if (m.name === 'dashboard') trying(measures.dashboard);
      else if (m.name === 'screenshot')
        trying(() => screenshotOf(parts, false, m.copy === true, m.folder));
      else if (m.name === 'copy') trying(() => screenshotOf(parts, true));
      else if (m.name === 'shake') trying(() => shaken(device, result));
      else return false;
      return true;
    },

    /** A movie still being made ends with the window, and keeps what it has. */
    async end() {
      await perf.end();
      await movie.end();
    },
  };
}
