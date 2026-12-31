import {
  type DeviceHardware,
  inCall,
  nativeFile,
  viewerBinary,
  ViewerProcess,
  type ViewerLink,
  type ViewerHubAsk,
  type ViewerMessage,
  type ViewerOrder,
  type ViewerSaid,
} from '@appdyno/core';
import { deviceStarts, ownerOf } from './device-starts.js';
import { hubApps } from './hub-apps.js';
import { hubFeatures } from './hub-features.js';
import { hubChoices, HubList, NOTHING_MADE, problemOf } from './hub-list.js';
import { handedBack } from './hub-marks.js';
import { hubPaths } from './hub-paths.js';
import { HubRoom } from './hub-room.js';
import { Parent } from './parent.js';
import {
  checkCreate,
  FOCUS_SIGNAL,
  handBack,
  noteDevice,
  noticesOn,
  askFirstOn,
  otherAppsOn,
  type ServerContext,
} from '@appdyno/ops';
import { settingsAsked } from './settings.js';
import { HAR_STAGE, harWindow } from './window-har.js';

export type HubRun = {
  /** A person asked for the keyboard. */
  focus: boolean;
  /** Kept off every screen, and what it opens with it. */
  behind?: boolean;
  appearance?: string;
  log: (line: string) => void;
  /** Makes its window, where a caller does; again if one dies. */
  viewer?: () => ViewerLink;
  /** What its AI Clients and Help ask of this Mac, from a package this one may not import. */
  services?: HubServices;
};

export type HubServices = {
  act(m: Record<string, unknown>, say: (said: Record<string, unknown>) => void): unknown;
  /** The hub is closing: what it started goes with it. */
  end(): Promise<void>;
};

/** What a stage's session listens with, and whether the window has its stage: one it made at an attach until it quit. */
export type Stage = {
  message: (m: ViewerMessage) => void;
  exit: (tail: string) => void;
  standing?: boolean;
};
type HubAsk = ViewerSaid<'hub'>;

/** What a person presses to have a device, and to give it back. */
const TURNS = new Set(['takeOver', 'handBack']);

const POLL_MS = 2_000;
/** A window that keeps dying is not brought back for ever. */
const MAX_DEATHS = 3;
const DEATHS_MS = 60_000;

/** The stage of one device in the hub's window, as a session sees a viewer. */
export function stageLink(
  link: () => ViewerLink,
  stage: string,
  heard: Map<string, Stage>,
  windowGone: () => boolean,
  leaving: Map<string, Stage[]>,
): ViewerLink {
  const own: Stage = { message: () => undefined, exit: () => undefined };
  heard.set(stage, own);
  // a stage is its device's name: once the device is chosen again it is the new stream's, and an old one's late quit,
  // as its limit sends where the window had no stage to close and said nothing, would close the new one's
  const mine = () => heard.get(stage) === own;
  const send = (m: ViewerOrder) => {
    if (!mine()) return;
    if (m.op === 'attach') own.standing = true;
    // its goodbye is this one's, however soon the device is chosen again
    if (m.op === 'quit' && own.standing) {
      own.standing = false;
      leaving.set(stage, [...(leaving.get(stage) ?? []), own]);
    }
    link().send({ ...m, stage });
  };
  return {
    send,
    onMessage: (listener) => {
      own.message = listener;
    },
    onExit: (listener) => {
      own.exit = listener;
      // once, however it ended: what waits for a stage whose window has gone would wait out its limit for nothing
      if (windowGone()) listener('');
    },
    kill: () => send({ op: 'quit' }),
  };
}

/**
 * What the window says of a stage, to the session whose stage it is. It answers in order, so until the goodbye of one
 * told to quit has come, what it says of that name is the one's that is leaving.
 */
export function stageHeard(
  m: ViewerMessage,
  stage: string,
  heard: Map<string, Stage>,
  leaving: Map<string, Stage[]>,
) {
  const left = leaving.get(stage);
  const to = left?.[0] ?? heard.get(stage);
  if (m.op === 'closed') {
    if (left?.shift() && !left.length) leaving.delete(stage);
    if (to) to.standing = false;
    to?.exit('');
  }
  to?.message(m);
}

/** What the hub's own viewer is started with: the app's switches show as they are, each time the window starts. */
export const hubArgs = (o: Pick<HubRun, 'focus' | 'behind' | 'appearance'>) => [
  '--hub',
  ...(o.focus ? ['--focus'] : []),
  ...(noticesOn() ? [] : ['--notices-off']),
  ...(otherAppsOn() ? [] : ['--other-apps-off']),
  ...(askFirstOn() ? ['--ask-first-on'] : []),
  ...(o.behind ? ['--behind'] : []),
  ...(o.appearance ? ['--appearance', o.appearance] : []),
];

/**
 * The same, with the pictures it shows: the tile the Dock gives the window, which has none of its own where no app's
 * bundle holds the viewer, and the dragon of the first launch's welcome. The viewer's sources carry both.
 */
export const windowArgs = (o: Parameters<typeof hubArgs>[0]) => [
  ...hubArgs(o),
  '--tile',
  nativeFile('viewer', 'tile.png'),
  '--welcome',
  nativeFile('viewer', 'welcome.mov'),
];

/** The Mac sleeps and wakes for every device at once, and the window says it once: each stream ends and comes back. */
function sleepHeard(m: ViewerMessage, stages: Map<string, Stage>, room: HubRoom) {
  if (m.op !== 'sleep' && m.op !== 'wake') return;
  for (const stage of stages.values()) stage.message(m);
  noteDevice(undefined, m.op === 'sleep' ? 'asleep' : 'awake');
  if (m.op === 'wake') for (const serial of stages.keys()) room.looked(serial);
}

/** How the hub's window is made: by the caller, or a viewer of its own. */
async function windowMaker(o: HubRun) {
  if (o.viewer) return o.viewer;
  const binary = await viewerBinary();
  return () => new ViewerProcess(binary, windowArgs(o));
}

/**
 * The hub's window and what it asks for. It holds nothing of a device: each window is an `appdyno mirror` of its
 * own, so a crash here costs no window, and a window's crash costs that window.
 */
export async function runHub(ctx: ServerContext, o: HubRun): Promise<number> {
  const start = await windowMaker(o);
  let link: ViewerLink;
  const stages = new Map<string, Stage>();
  const quitting = new Map<string, Stage[]>();
  const parent = new Parent(ctx, {
    serials: [],
    hub: true,
    max: 2,
    options: { quality: 'auto' },
    headless: false,
    ...(o.behind && { behind: true }),
    viewer: (serial) => () =>
      Promise.resolve(
        stageLink(
          () => link,
          serial,
          stages,
          () => windowGone,
          quitting,
        ),
      ),
    noInput: false,
    focus: false,
    inputOnClick: false,
    log: o.log,
    nameOf: (serial): string | undefined => list.nameOf(serial),
    knownAs: (serial): DeviceHardware | undefined => list.knownAs(serial),
  });
  const note = (e: Error) => {
    const { said, fix } = problemOf(e);
    link.send({ op: 'note', text: said, ...(fix && { fix }) });
  };
  // the sidebar's list is made next, and asked once a device is left
  const room: HubRoom = new HubRoom(ctx, parent, o.behind === true, note, (serial) =>
    list.kindOf(serial),
  );
  const list = new HubList(ctx, {
    showing: () => room.first,
    windowUp: (serial) => room.windowUp(serial),
    listed: (ready) => room.listed(ready),
    tell: (m) => link.send(m),
  });
  parent.onHandedBack = (serial) =>
    link.send({ op: 'toast', text: handedBack(serial, list.nameOf(serial)) });
  const paths = hubPaths(
    ctx,
    (m) => link.send(m),
    (serial) => parent.paths.get(serial),
  );
  const places = (said: Record<string, unknown>) => {
    link.send({ op: 'clients', ...said });
  };
  const apps = hubApps((serial) => ctx.deviceFor(serial), places);
  /** What is being made now, to stop, by the window's name for each, or its kind where it gave none. */
  const makings = new Map<string, AbortController>();
  const starts = deviceStarts();
  const file = harWindow(ctx.policy, (m) => link.send(m));
  const acts: { [A in HubAsk['action']]: (m: ViewerHubAsk<A>) => unknown } = {
    // the device chosen is the one whose goal the window shows
    select: (m) => Promise.all([room.select(m), paths.watch(m.serial)]),
    open: (m) => room.open(m),
    pair: (m) => room.pair(m),
    side: (m) => room.side(m),
    close: (m) => room.close(m),
    handBack: (m) => handBack(m.serial),
    start: (m) => starts.start(m.id, () => ownerOf(ctx, m.id)),
    // a device still starting stops starting: the window's Stop beside its wait sends this
    stop: (m) => starts.stop(m.id, () => ownerOf(ctx, m.id)),
    choices: async (m) =>
      link.send({ op: 'hub', choices: { [m.kind]: await hubChoices(ctx, m.kind) } }),
    features: async (m) => link.send({ op: 'hub', features: await hubFeatures(ctx, m) }),
    // the sheet, or the row of one whose system downloads, hears what failed or stopped, and one made is started
    new: async (m) => {
      const key = m.ask ?? m.kind;
      const named = { kind: m.kind, ...(m.ask && { ask: m.ask }) };
      const made = (said: Record<string, unknown>) => {
        link.send({ op: 'hub', made: { ...named, ...said } });
      };
      const driver = ctx.providers.find((p) => p.virtual?.kind === m.kind)?.virtual;
      let id: string | undefined;
      // what its download says reaches the sheet, which shows how far along it is
      const making = (said: string, done?: number) => {
        link.send({
          op: 'hub',
          making: { ...named, said, ...(done !== undefined && { done }) },
        });
      };
      // a Cancel or a Stop ends it, download and all: one left to go on was made and started
      const stop = new AbortController();
      makings.set(key, stop);
      try {
        checkCreate(ctx.policy);
        id = await inCall({ progress: making, signal: stop.signal }, async () =>
          driver?.create?.(m),
        );
      } catch (e) {
        // a stop asked for is no failure, and is said as what it is
        made(stop.signal.aborted ? { stopped: true } : { problem: problemOf(e) });
        return;
      } finally {
        makings.delete(key);
      }
      if (!driver || !id) {
        made({ problem: { said: NOTHING_MADE } });
        return;
      }
      made({ id });
      // listed first, as the window chooses what was made by its row: a Stop meanwhile is its start's
      return starts.start(id, async () => {
        await list.refresh();
        return driver;
      });
    },
    cancel: (m) => makings.get(m.ask ?? m.kind)?.abort(),
    // a device's apps are the hub's to read; all else a place asks is its services'
    clients: (m) => (m.do === 'apps' ? apps(m.device ?? '') : o.services?.act(m, places)),
    // Settings' asks, each answered with how things stand after it
    notices: (m) => settingsAsked(m, (told) => link.send(told)),
    otherApps: (m) => settingsAsked(m, (told) => link.send(told)),
    askFirst: (m) => settingsAsked(m, (told) => link.send(told)),
    figma: (m) => settingsAsked(m, (told) => link.send(told)),
    path: (m) => paths.ask(m),
  };
  let leaving = false;
  let windowGone = false;
  let ended: () => void = () => undefined;
  let deaths: number[] = [];
  const heard = (m: ViewerMessage) => {
    if (m.stage === HAR_STAGE) {
      file.heard(m);
      return;
    }
    if (typeof m.stage === 'string') {
      stageHeard(m, m.stage, stages, quitting);
      if (m.op === 'sight' && m.on) room.looked(m.stage);
      // its row says who has the device at once, and not at the list's next look
      if (m.op === 'control' && TURNS.has(m.name)) void list.refresh().catch(() => undefined);
      return;
    }
    if (m.op === 'closed') leaving = true;
    sleepHeard(m, stages, room);
    if (m.op !== 'hub') return;
    Promise.resolve()
      // one table of every action, each of its own: a call by one name takes what that name gives
      .then(() => (acts[m.action] as ((ask: HubAsk) => unknown) | undefined)?.(m))
      .then(() => list.refresh())
      .catch(note);
  };
  /** A viewer that dies with no word took every device in it: a new one, and each session comes up in it by itself. */
  const listen = (fresh: ViewerLink) => {
    link = fresh;
    fresh.onMessage(heard);
    fresh.onExit((tail) => {
      deaths = [...deaths.filter((t) => Date.now() - t < DEATHS_MS), Date.now()];
      if (leaving || deaths.length > MAX_DEATHS) {
        windowGone = true;
        ended();
        return;
      }
      o.log(`the window ended, and comes back: ${tail.slice(-200)}`);
      list.forgetTold();
      file.end();
      listen(start());
      // a new window has no stage, and says goodbye of none
      quitting.clear();
      for (const stage of stages.values()) {
        stage.standing = false;
        stage.exit(tail);
      }
      void list.refresh().catch(() => undefined);
    });
  };
  listen(start());
  const onStop = () => {
    leaving = true;
    link.kill();
  };
  process.on('SIGINT', onStop);
  process.on('SIGTERM', onStop);
  // what stands here has its file in this pid's name, and with no handler this signal ends the process
  process.on(FOCUS_SIGNAL, parent.raise);
  const timer = setInterval(() => {
    void list.refresh().catch(() => undefined);
    void paths.refresh().catch(() => undefined);
  }, POLL_MS);
  // before the first listing, which a phone slow to answer holds up for seconds: a stop then ended nothing, for good
  const closed = new Promise<void>((done) => {
    ended = done;
  });
  noteDevice(undefined, `the window opened, appdyno ${ctx.options.version ?? 'unknown'}`);
  await list.refresh().catch((e: unknown) => o.log(e instanceof Error ? e.message : String(e)));
  await closed;
  clearInterval(timer);
  noteDevice(undefined, 'the window closed');
  room.closed();
  await Promise.all([o.services?.end(), parent.stopAll('the hub closed')]);
  await Promise.all(parent.done.values());
  process.off('SIGINT', onStop);
  process.off('SIGTERM', onStop);
  process.off(FOCUS_SIGNAL, parent.raise);
  return 0;
}
