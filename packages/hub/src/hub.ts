import {
  inCall,
  nativeFile,
  viewerBinary,
  ViewerProcess,
  type ViewerLink,
  type ViewerHubAsk,
  type ViewerMessage,
  type ViewerSaid,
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

/** What a stage's session listens with. */
type Stage = { message: (m: ViewerMessage) => void; exit: (tail: string) => void };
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

/** The stage of one device in the hub's window, as a session sees a viewer. */
export function stageLink(
  link: () => ViewerLink,
  stage: string,
  heard: Map<string, Stage>,
  windowGone: () => boolean,
): ViewerLink {
  const own: Stage = { message: () => undefined, exit: () => undefined };
  heard.set(stage, own);
  return {
    send: (m) => link().send({ ...m, stage }),
    onMessage: (listener) => {
      own.message = listener;
    },
    onExit: (listener) => {
      own.exit = listener;
      // once, however it ended: what waits for a stage whose window has gone would wait out its limit for nothing
      if (windowGone()) listener('');
    },
    kill: () => link().send({ op: 'quit', stage }),
  };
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
        ),
      ),
    noInput: false,
    focus: false,
    inputOnClick: false,
    log: o.log,
    nameOf: (serial): string | undefined => list.nameOf(serial),
  });
  const note = (e: Error) => link.send({ op: 'note', text: e.message });
  const room = new HubRoom(ctx, parent, o.behind === true, note);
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
  /** What each kind's sheet is making now, to stop. */
  const makings = new Map<string, AbortController>();
  const acts: { [A in HubAsk['action']]: (m: ViewerHubAsk<A>) => unknown } = {
    // the device chosen is the one whose goal the window shows
    select: (m) => Promise.all([room.select(m), paths.watch(m.serial)]),
    open: (m) => room.open(m),
    pair: (m) => room.pair(m),
    side: (m) => room.side(m),
    close: (m) => room.close(m),
    start: async (m) => (await ownerOf(ctx, m.id)).boot(m.id),
    stop: async (m) => (await ownerOf(ctx, m.id)).shutdown(m.id),
    choices: async (m) =>
      link.send({ op: 'hub', choices: { [m.kind]: await hubChoices(ctx, m.kind) } }),
    // the sheet stays until it hears: its own words say what failed, and one made is chosen and started
    new: async (m) => {
      const made = (said: Record<string, unknown>) => {
        link.send({ op: 'hub', made: { kind: m.kind, ...said } });
      };
      const driver = ctx.providers.find((p) => p.virtual?.kind === m.kind)?.virtual;
      let id: string | undefined;
      // what its download says reaches the sheet, which shows how far along it is
      const making = (said: string, done?: number) => {
        link.send({
          op: 'hub',
          making: { kind: m.kind, said, ...(done !== undefined && { done }) },
        });
      };
      // the sheet's Cancel stops it, download and all: one left to go on was made and started
      const stop = new AbortController();
      makings.set(m.kind, stop);
      try {
        checkCreate(ctx.policy);
        id = await inCall({ progress: making, signal: stop.signal }, async () =>
          driver?.create?.(m),
        );
      } catch (e) {
        made({ problem: problemOf(e) });
        return;
      } finally {
        makings.delete(m.kind);
      }
      if (!driver || !id) {
        made({ problem: { said: NOTHING_MADE } });
        return;
      }
      made({ id });
      await list.refresh();
      return driver.boot(id);
    },
    cancel: (m) => makings.get(m.kind)?.abort(),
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
      if (m.op === 'closed') stages.get(m.stage)?.exit('');
      stages.get(m.stage)?.message(m);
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
      for (const stage of stages.values()) stage.exit(tail);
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
