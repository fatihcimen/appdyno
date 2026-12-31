import {
  dropLeft,
  leavesFolder,
  readsFolder,
  type Device,
  type NetworkEntry,
  type NetworkVia,
  type ViewerTold,
} from '@appdyno/core';
import { captures, endings, takesRules, wayOf, type Capture } from '@appdyno/ops';
import { capturedApart } from './window-network-apart.js';
import { endedMeanwhile } from './window-network-ended.js';
import type { paneFind } from './window-network-find.js';
import { withMore, type keptRequests, type Listed } from './window-network-keep.js';
import { clearedList, logMark, pace } from './window-network-pace.js';
import { madeBy, type heldBy, type Named } from './window-network-rules.js';
import { goneOf, owned, refused, startOf, startsIn, waysOf } from './window-network-ways.js';
import type { windowSends } from './window-sends.js';

type Called = Awaited<ReturnType<ReturnType<typeof windowSends>['call']>>;
type Op = (args: Record<string, unknown>) => Promise<Called>;

/** A driver's note on a capture as the pane says it: the probe it names is a person's in-app capture. */
export const capturedNote = (note: unknown) =>
  typeof note === 'string'
    ? note
        .replace('since the probe went in', 'since in-app capture began')
        .replace('the probe stays in the app', 'in-app capture stays in the app')
        .replace('a process the probe is not in', 'a process in-app capture is not in')
    : note;
const PACKETS_LATER = 'Packets are counted when the capture stops';
const TRACE_LATER = 'Requests are listed when the capture stops: the trace is read then';

/**
 * How many requests the capture holds that ended, as the op counts them for a window; else those a read lists, a socket
 * still open among them left out, and the older it left out to list those.
 */
const totalOf = (data: Record<string, unknown>) =>
  (data.counts as { total?: number } | undefined)?.total ??
  Number(data.dropped ?? 0) +
    ((data.entries as { inFlight?: boolean }[] | undefined) ?? []).filter((e) => !e.inFlight)
      .length;

/**
 * Each request with where it stands since the capture began, which the next read keeps as the oldest go: a window keeps
 * the one a person chose by it, where its place in the list moves. The probe numbers its own, and a request's headers
 * and bodies are asked for by that.
 */
const numbered = (data: Record<string, unknown>) =>
  ((data.entries as Record<string, unknown>[] | undefined) ?? []).map((e, i) => ({
    ...e,
    id: typeof e.id === 'number' ? e.id : Number(data.dropped ?? 0) + i,
  }));

/** The requests that ended as an answer lists them, how many there are in all, and those counted. */
const listedAt = (data: Record<string, unknown>) => ({
  entries: numbered(data) as Listed[],
  total: totalOf(data),
  ...(data.counts ? { counts: data.counts } : {}),
});

/** What the pane is told of a capture it read: its list, what is still under way among it, each by its own id. */
function listOf(c: Capture, data: Record<string, unknown>, by: string | undefined) {
  const entries = [...numbered(data), ...((data.inFlight as unknown[] | undefined) ?? [])];
  const note = c.via === 'packets' && !entries.length ? PACKETS_LATER : capturedNote(data.note);
  return {
    capturing: c.via,
    ...owned(c),
    since: c.since,
    bodies: c.bodies === true,
    entries,
    total: totalOf(data),
    ...(note ? { note } : {}),
    ...(data.unseen ? { unseen: data.unseen } : {}),
    ...(data.counts ? { counts: data.counts } : {}),
    ...(by && { by }),
  };
}

/**
 * The app a capture's requests are of, by its own name, for the window's title; by its id where the device gives none,
 * and nothing for a capture of the whole device. Each is asked of the device once.
 */
function appNames(device: Device) {
  const names = new Map<string, Promise<string>>();
  return async (c: Capture) => {
    const id = c.handle?.app;
    if (typeof id !== 'string') return {};
    const asked =
      names.get(id) ??
      device.apps.listApps(false).then(
        (apps) => apps.find((a) => a.id === id)?.name ?? id,
        () => {
          // asked again with the next read
          names.delete(id);
          return id;
        },
      );
    names.set(id, asked);
    return { app: await asked };
  };
}

/** The number of the last request a capture holds; none where there is none, or it could not be read. */
async function newestOf(device: Device, c: Capture | undefined) {
  const way = c && wayOf({ device }, c);
  const all = await way?.read(c?.handle ?? {}).catch(() => undefined);
  return all?.entries.at(-1)?.id;
}

/** What a stop lists: the whole capture, or what came `since` a person cleared the list, up to the last it then held. */
function endedAt(
  data: Record<string, unknown>,
  since: Record<string, unknown> | undefined,
  cleared: number | undefined,
) {
  const all = listedAt(data);
  if (!since) return all;
  return withMore(
    listedAt(since),
    all.entries.filter((e) => Number(e.id) > Number(cleared)),
  );
}

/** All a capture held at its end, as the op answers a stop, and what of it came `since` a person cleared the list. */
type Left = { data: Record<string, unknown>; since?: Record<string, unknown> };

/** What the stop wrote and listed, told before the pane is. */
type Saved = (data: Record<string, unknown>, entries: NetworkEntry[]) => Promise<void>;

/** How the window stands as the capture is read: whether its pane shows, and what else goes on in it. */
type PaneNow = {
  wanted(): boolean;
  recording(): boolean;
  measuring(): boolean;
  /** Another number once a call on the device is heard that the list is to say. */
  heard(): number;
  named?: Named;
  /** The capture this window just started: what its person has set is set in it. Why some of it was not. */
  begun(): Promise<string | undefined>;
  /** A capture another ended, kept in the window as one it stopped itself: what its end left, none where nothing was. */
  left(was: Capture, after: number | undefined): Promise<Left | undefined>;
};

/** The window's own stop, by the op: what it answers, and what came `after` a person cleared the list, where they did. */
async function stopOf(op: Op, was: Capture | undefined, after?: number, save?: string) {
  leavesFolder(was?.handle);
  // a stop lists the whole capture: what came since the clear is counted before it goes
  const since = after === undefined ? undefined : (await op({ action: 'read', after })).data;
  const { answer: said, data } = await op({
    action: 'stop',
    ...(save && { save, overwrite: true }),
  });
  // a read that ran beside the stop may have asked for it once more
  dropLeft(was?.handle);
  return { said, data, since };
}

/** How the pane is told that a capture ended: by this window's own stop, or by another. */
function captureEnds(
  device: Device,
  keeps: ReturnType<typeof keptRequests>,
  cleared: ReturnType<typeof clearedList>,
  tell: (m: ViewerTold<'network'>) => void,
  o: Pick<PaneNow, 'left' | 'named'>,
) {
  const { serial } = device;

  /** A capture that ended, told with the whole of what its end answered: what came `since` a clear, where one was made. */
  const closed = async (
    was: Capture | undefined,
    { data, since }: Left,
    more: Partial<ViewerTold<'network'>> = {},
  ) => {
    const able = await waysOf(device);
    // the next capture began while this one was put away: the pane has that one, which this one's end would hide
    if (captures.read(serial)) return;
    const { entries: told, ...counts } = endedAt(data, since, cleared.to(was?.since));
    keeps.begin(was?.since);
    await keeps.refresh(told);
    tell(
      keeps.joined({
        capturing: false,
        ...(was && { was: was.via, ...owned(was) }),
        ...counts,
        ...capturedApart(serial, was, { entries: told }),
        ...(data.note ? { note: capturedNote(data.note) } : {}),
        ...able,
        ...more,
      }),
    );
  };

  /**
   * A capture another ended: its requests stay whole, as after the window's own stop, where its end left them; else the
   * list the pane read stays, with who ended it.
   */
  const byOther = async (was: Capture) => {
    const ending = endings.read(serial);
    const endedBy = ending?.since === was.since ? madeBy(ending.by, o.named) : undefined;
    const by = endedBy ? { endedBy } : {};
    const left = await o.left(was, cleared.to(was.since));
    if (left) await closed(was, left, by);
    else if (!captures.read(serial)) tell({ ...(await goneOf(device, was)), ...by });
  };

  return { closed, byOther };
}

/**
 * The capture as the Network pane shows it: read by the op an agent reads it with, from where a person cleared the
 * list; started and stopped for a person, and read again while a probe's requests come in and the pane shows.
 */
export function paneCapture(
  device: Device,
  held: ReturnType<typeof heldBy>,
  finds: ReturnType<typeof paneFind>,
  keeps: ReturnType<typeof keptRequests>,
  tell: (m: ViewerTold<'network'>) => void,
  answer: (m: Record<string, unknown>) => void,
  op: Op,
  o: PaneNow,
) {
  const { serial } = device;
  const appOf = appNames(device);
  /** When the capture this window started began: one an agent began since is not this window's to stop. */
  let mine: number | undefined;
  /** The capture the pane was last told runs: one that went meanwhile, by an agent's stop, is told as ended. */
  let shown: Capture | undefined;
  let reading = false;
  /** A read asked for while one was under way: it runs once that one ends, with what was asked meanwhile. */
  let again = false;
  const cleared = clearedList(keeps);
  /** When the capture this window stopped last began. */
  let stopped: number | undefined;
  /** The window has closed: what ends from then on is left to nobody here. */
  let over = false;
  /** Counts the starts and stops: a read begun before one says nothing once it ends, of a capture it did not read. */
  let turn = 0;
  const looks = pace(
    () => read(),
    () => [logMark(captures.read(serial)), o.heard()].join(' '),
  );

  const ends = captureEnds(device, keeps, cleared, tell, o);

  /** The capture the pane showed was ended by another. False where the pane showed none. */
  const gone = async () => {
    const was = shown;
    shown = undefined;
    if (!was) return false;
    stopped = was.since;
    await ends.byOther(was);
    return true;
  };

  /** What the capture has seen so far, by the op an agent reads it with. */
  const read = async () => {
    const c = captures.read(serial);
    if (!c) {
      await gone();
      return;
    }
    // the one shown before went unseen, and this one's list takes its place
    if (shown && shown.since !== c.since) dropLeft(shown.handle);
    // whoever ends it leaves it to this window, which shows it from here on
    if (!over) readsFolder(c.handle);
    keeps.begin(c.since);
    // a trace has nothing to read until it stops, and a read would refuse
    if (c.via === 'trace') {
      const told = { capturing: c.via, since: c.since, entries: [], note: TRACE_LATER };
      tell({ ...told, ...(await appOf(c)) });
      shown = c;
      return;
    }
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    const at = turn;
    const after = cleared.to(c.since);
    try {
      const { answer: said, data } = await op({
        action: 'read',
        ...(after !== undefined && { after }),
      });
      if (!data) {
        if (!(await endedMeanwhile(serial))) answer(said);
        return;
      }
      const list = listOf(c, data, madeBy(c.by, o.named));
      // what this read looked for is said with what it found: the window's search is done once it hears its own
      const found = {
        ...(await appOf(c)),
        ...(await finds.among(c, data, cleared.lists(c.since))),
      };
      const holds = takesRules(c) ? await held.now(list.entries as NetworkEntry[]) : {};
      await keeps.refresh(list.entries as Listed[]);
      // a start or a stop came while this was read: it read a capture the pane no longer shows, so it is read again
      if (at !== turn) again = true;
      else {
        tell(
          keeps.joined({ ...list, ...found, ...holds, ...capturedApart(serial, c, list, found) }),
        );
        // some of it is still to be looked in: at once, not when the list is next read
        if (found.searching) again = true;
        shown = c;
      }
    } finally {
      reading = false;
    }
    if (again) {
      again = false;
      await read();
    }
  };

  const look = async () => {
    looks.quiet();
    const c = captures.read(serial);
    if (!c) {
      if (!(await gone())) tell({ capturing: false, ...(await waysOf(device)) });
      return;
    }
    tell({ capturing: c.via, ...owned(c), since: c.since, platform: device.platform });
    await read();
    // a Flutter app's own profile is read again as the probe's file is
    if ((takesRules(c) || c.via === 'dart') && o.wanted()) looks.begin();
  };

  /** `more` goes with the answer of a start that was made. */
  const start = async (via: NetworkVia, bodies = false, more?: () => object) => {
    const busy = o.recording() || o.measuring();
    const { no, front, app } = await startsIn(device, via, busy);
    if (no) {
      answer({ ok: false, text: no });
      return;
    }
    answer({ line: via === 'probe' ? 'Restarting the app for in-app capture' : 'Starting' });
    const { answer: said } = await op(startOf(via, app, bodies));
    if (said.ok) mine = captures.read(serial)?.since;
    // a new capture numbers its requests from the start, holds nothing yet for anyone to have changed, and is looked
    // in for what the pane asks of it
    cleared.forget();
    finds.forget();
    held.forget();
    turn += 1;
    const unset = said.ok ? await o.begun() : undefined;
    // what the op says it sees is the pane's to say, in its own words
    const began = () => ({ ok: true, text: 'Capture started', ...more?.() });
    answer(said.ok ? began() : await refused(device, said, front));
    if (unset) answer({ ok: false, text: `One of your rules was not set: ${unset}` });
    await look();
  };

  /** The capture ended: with `save`, written as a HAR first, as its bodies end with it, and told to `saved`. */
  const stop = async (save?: string, saved?: Saved) => {
    const was = captures.read(serial);
    const { said, data, since } = await stopOf(op, was, cleared.to(was?.since), save);
    mine = shown = undefined;
    stopped = was?.since;
    turn += 1;
    // a stop refused once it took all back, or one that could not read the log: the capture has ended, and the list
    // the pane holds stays as it was read, with why there is no more of it
    const unread = typeof data?.unread === 'string' ? data.unread : undefined;
    if (!data || unread) {
      answer(unread ? { ok: false, text: unread } : said);
      if (was && !captures.read(serial)) tell(await goneOf(device, was));
      return data;
    }
    if (!save) answer({ ok: true, text: 'Capture stopped' });
    const entries = numbered(data) as NetworkEntry[];
    await saved?.(data, entries);
    await ends.closed(was, { data, ...(since && { since }) });
    return data;
  };

  /** The list emptied for a person: what the capture holds stays, and a read gives what comes after. */
  const clear = async () => {
    const c = captures.read(serial);
    // nothing comes after one that ended: what a person kept is all that is left of it
    const id = c ? ((await newestOf(device, c)) ?? cleared.to(c.since)) : Infinity;
    if (id !== undefined) cleared.at(c ? c.since : stopped, id);
    await read();
  };

  return {
    read,
    look,
    start,
    stop,
    clear,
    /** What a person now looks for: the list is read again for it at once. */
    find: (words: string | undefined, failed: boolean | undefined) => {
      finds.ask(words, failed);
      return read();
    },
    /** The probe's requests are read no more: the pane hid, or the window closed. */
    quiet: looks.quiet,
    /** The window closes: a capture that runs on, or that another ended, is left to it no more. */
    leave: () => {
      over = true;
      leavesFolder(captures.read(serial)?.handle);
      dropLeft(shown?.handle);
    },
    /** Whether a request of the capture this window stopped is one its list had. */
    listed: (id: number) => cleared.lists(stopped)(id),
    /** Whether this window started the capture there is, which it stops as it closes. */
    ours: () => mine !== undefined && captures.read(serial)?.since === mine,
  };
}
