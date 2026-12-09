import {
  inCall,
  nativeFile,
  stoppable,
  viewerBinary,
  ViewerProcess,
  type ViewerLink,
  type ViewerHubAsk,
  type ViewerMessage,
  type ViewerOrder,
  type ViewerSaid,
  type VirtualDevices,
} from '@appdyno/core';
import { hubChoices, HubList, NOTHING_MADE, problemOf } from './hub-list.js';
import { hubPaths } from './hub-paths.js';
import { HubRoom } from './hub-room.js';
import { Parent } from './parent.js';
import {
  checkCreate,
  FOCUS_SIGNAL,
  noticesOn,
  setNotices,
  type ServerContext,
  ToolError,
} from '@appdyno/ops';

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

const POLL_MS = 2_000;
/** A window that keeps dying is not brought back for ever. */
const MAX_DEATHS = 3;
const DEATHS_MS = 60_000;

/** The driver a virtual device belongs to. */
async function ownerOf(ctx: ServerContext, id: string) {
  for (const { virtual } of ctx.providers) {
    if (!virtual) continue;
    const found = await virtual.startable().catch(() => []);
    if (found.some((d) => d.id === id)) return virtual;
  }
  throw new ToolError(`no such device: ${id}`, 'NOT_FOUND');
}

type Start = { stop: AbortController; ended: Promise<void>; by?: VirtualDevices };

/**
 * The starts of virtual devices under way, by each device's id, which the window's Stop ends: the device is then shut
 * down by the driver that started it, whatever its start left of it, and is no device half started.
 */
export function deviceStarts() {
  const under = new Map<string, Start>();
  return {
    /** `id` started by the driver `owner` finds, after all it does first: a stop of it is no failure. */
    start(id: string, owner: () => Promise<VirtualDevices>) {
      const stop = new AbortController();
      const start: Start = { stop, ended: Promise.resolve() };
      under.set(id, start);
      start.ended = (async () => {
        try {
          await stoppable(stop.signal, async () => {
            start.by = await owner();
            await start.by.boot(id);
          });
        } catch (e) {
          if (!stop.signal.aborted) throw e;
        } finally {
          if (under.get(id) === start) under.delete(id);
        }
      })();
      return start.ended;
    },

    /**
     * `id` shut down, its start ended first where one is under way: a simulator's boot cut short may still be on its
     * way, and an emulator still starting is no serial yet, which only its driver can end.
     */
    async stop(id: string, owner: () => Promise<VirtualDevices>) {
      const start = under.get(id);
      start?.stop.abort();
      await start?.ended.catch(() => undefined);
      await (start?.by ?? (await owner())).shutdown(id);
    },
  };
}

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

/** What the hub's own viewer is started with: the app's switch shows as it is, each time the window starts. */
export const hubArgs = (o: Pick<HubRun, 'focus' | 'behind' | 'appearance'>) => [
  '--hub',
  ...(o.focus ? ['--focus'] : []),
  ...(noticesOn() ? [] : ['--notices-off']),
  ...(o.behind ? ['--behind'] : []),
  ...(o.appearance ? ['--appearance', o.appearance] : []),
];

/** How the hub's window is made: by the caller, or a viewer of its own. */
async function windowMaker(o: HubRun) {
  if (o.viewer) return o.viewer;
  const binary = await viewerBinary();
  return () =>
    new ViewerProcess(binary, [
      ...hubArgs(o),
      // the dragon of the first launch's welcome, which the viewer's sources carry
      '--welcome',
      nativeFile('viewer', 'welcome.mov'),
    ]);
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
  });
  const note = (e: Error) => link.send({ op: 'note', text: e.message });
  // the sidebar's list is made next, and asked once a device is left
  const room: HubRoom = new HubRoom(ctx, parent, o.behind === true, note, (serial) =>
    list.kindOf(serial),
  );
  const list = new HubList(ctx, {
    showing: () => room.first,
    windowUp: (serial) => room.windowUp(serial),
    tell: (m) => link.send(m),
  });
  const paths = hubPaths(
    ctx,
    (m) => link.send(m),
    (serial) => parent.paths.get(serial),
  );
  /** What is being made now, to stop, by the window's name for each, or its kind where it gave none. */
  const makings = new Map<string, AbortController>();
  const starts = deviceStarts();
  const acts: { [A in HubAsk['action']]: (m: ViewerHubAsk<A>) => unknown } = {
    // the device chosen is the one whose goal the window shows
    select: (m) => Promise.all([room.select(m), paths.watch(m.serial)]),
    open: (m) => room.open(m),
    pair: (m) => room.pair(m),
    side: (m) => room.side(m),
    close: (m) => room.close(m),
    start: (m) => starts.start(m.id, () => ownerOf(ctx, m.id)),
    // a device still starting stops starting: the window's Stop beside its wait sends this
    stop: (m) => starts.stop(m.id, () => ownerOf(ctx, m.id)),
    choices: async (m) =>
      link.send({ op: 'hub', choices: { [m.kind]: await hubChoices(ctx, m.kind) } }),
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
    clients: (m) => o.services?.act(m, (said) => link.send({ op: 'clients', ...said })),
    notices: (m) => setNotices(m.on),
    path: (m) => paths.ask(m),
  };
  let leaving = false;
  let windowGone = false;
  let ended: () => void = () => undefined;
  let deaths: number[] = [];
  const heard = (m: ViewerMessage) => {
    if (typeof m.stage === 'string') {
      stageHeard(m, m.stage, stages, quitting);
      return;
    }
    if (m.op === 'closed') leaving = true;
    // the Mac sleeps and wakes for every device at once, and the window says it once: each stream ends and comes back
    if (m.op === 'sleep' || m.op === 'wake') for (const stage of stages.values()) stage.message(m);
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
  await list.refresh().catch((e: unknown) => o.log(e instanceof Error ? e.message : String(e)));
  await closed;
  clearInterval(timer);
  await Promise.all([o.services?.end(), parent.stopAll('the hub closed')]);
  await Promise.all(parent.done.values());
  process.off('SIGINT', onStop);
  process.off('SIGTERM', onStop);
  process.off(FOCUS_SIGNAL, parent.raise);
  return 0;
}
