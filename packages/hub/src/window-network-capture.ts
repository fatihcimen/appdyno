import type { Device, NetworkEntry, NetworkPath, NetworkVia, ViewerTold } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import {
  byOwnProxy,
  captures,
  pairedNow,
  takesRules,
  wayOf,
  wentWrong,
  type Capture,
} from '@appdyno/ops';
import { capturedApart } from './window-network-apart.js';
import { madeBy, type heldBy, type Named } from './window-network-rules.js';
import { frontApp } from './controls.js';
import type { windowSends } from './window-sends.js';

type Called = Awaited<ReturnType<ReturnType<typeof windowSends>['call']>>;

/** How often a probe's or appdyno's proxy's requests are read while the pane shows: each writes them to a file on this Mac. */
const PROBE_LOOK_MS = 3_000;
/** And while a rule holds what it takes: a person sees a held request with most of its time left to edit it. */
const HOLD_LOOK_MS = 1_000;
/** Whether a capture's rules hold what they take, by their lines. */
const holding = (c: Capture | undefined) =>
  c?.rules?.some((l) => /(^| )hold( |=|$)/.test(l)) === true;
/** The ways that list requests; the others count bytes. */
const REQUESTS: readonly NetworkVia[] = ['probe', 'proxy', 'trace', 'dart'];
export const IPHONE_NEEDS =
  "An iPhone's requests show here by a trace, for an app signed for development, or through appdyno's own proxy once iPhone over Wi-Fi below pairs it. This window changes no setting on a phone.";
export const ANDROID_NEEDS =
  'Requests show only through an HTTP proxy you run, set on this device. This window changes no proxy: without one it counts what the app sends and receives.';
export const PROBE_WHILE =
  'In-app capture restarts the app: stop the recording first, or wait for the measure to end';
const NO_APP = 'Open an app of yours to capture its requests';
/** A driver's note on a capture as the pane says it: the probe it names is a person's in-app capture. */
export const capturedNote = (note: unknown) =>
  typeof note === 'string'
    ? note
        .replace('since the probe went in', 'since in-app capture began')
        .replace('the probe stays in the app', 'in-app capture stays in the app')
        .replace('a process the probe is not in', 'a process in-app capture is not in')
    : note;
/**
 * A build the probe cannot go into, said to a person by the app's name with what they can do: the driver's words name it
 * by its id and point an agent at another way by its op's name.
 */
export const NOT_DEBUGGABLE = {
  said: ' is not a debuggable build: the probe goes into one alone',
  only: "%@'s requests show only from a debuggable build: install one of yours to see them here.",
  bytes:
    "%@'s requests show only from a debuggable build: install one of yours to see them here, or choose Data Totals to count what this one sends and receives.",
};
const PACKETS_LATER = 'Packets are counted when the capture stops';
const TRACE_LATER = 'Requests are listed when the capture stops: the trace is read then';

/**
 * Each request with where it stands since the capture began, which the next read keeps as the oldest go: a window keeps
 * the one a person chose by it, where its place in the list moves. The probe numbers its own, and a request's headers
 * and bodies are asked for by that.
 */
/** How many requests the capture holds that ended: those a read lists, and the older it left out to list those. */
const totalOf = (data: Record<string, unknown>) =>
  Number(data.dropped ?? 0) + ((data.entries as unknown[] | undefined)?.length ?? 0);

const numbered = (data: Record<string, unknown>) =>
  ((data.entries as Record<string, unknown>[] | undefined) ?? []).map((e, i) => ({
    ...e,
    id: typeof e.id === 'number' ? e.id : Number(data.dropped ?? 0) + i,
  }));

/**
 * What the op is asked for a person's words, past the latest the list holds: `#12` is that request, a status or a class
 * of one is its status, and the first other word a part of its address. `exact` where that is all the words say.
 */
export function soughtOf(words: string) {
  const asked: { id?: number; status?: string; contains?: string } = {};
  let exact = true;
  for (const word of words.trim().split(/\s+/).filter(Boolean)) {
    const id = /^#(\d+)$/.exec(word)?.[1];
    if (id !== undefined && asked.id === undefined) asked.id = Number(id);
    else if (/^[1-5](\d\d|xx)$/i.test(word) && asked.status === undefined)
      asked.status = word.toLowerCase();
    else if (asked.contains === undefined) asked.contains = word;
    else exact = false;
  }
  return { asked, exact };
}

/** A capture by appdyno's own proxy, which takes rules, a throttle and bodies as the probe's does, is said to be. */
const owned = (c: Capture | undefined) => (byOwnProxy(c) ? { own: true } : {});

/** A refusal as a person reads it, where the op's own words were an agent's. */
async function refused(
  device: Device,
  said: Called['answer'],
  front: Awaited<ReturnType<typeof frontApp>> | undefined,
) {
  if (!said.text.endsWith(NOT_DEBUGGABLE.said)) return said;
  const name = front?.apps.find((a) => a.id === front.app)?.name ?? front?.app ?? '';
  const { ways } = await waysOf(device);
  const text = ways.includes('bytes') ? NOT_DEBUGGABLE.bytes : NOT_DEBUGGABLE.only;
  return { ok: false, text: text.replace('%@', name) };
}

/** What a device can see, read from it alone: listing them opens no session, and starts no agent. */
async function waysOf(device: Device) {
  const own: NetworkPath[] = (await device.network?.paths().catch(() => [])) ?? [];
  // a device whose proxy this tool has no switch for is one a person points, as an iPhone in its Wi-Fi settings; one
  // that could not be asked is no such device
  const held = await device.settings
    .get('proxy')
    .catch((e: unknown) =>
      e instanceof DeviceError && e.code === 'UNSUPPORTED' ? undefined : 'none',
    );
  const proxy = held ?? 'none';
  // an iPhone its card paired goes through appdyno's own, first; else the device's own, those that list requests
  // before those that count: a proxy the Mac or the device goes through is a person's, and is offered last
  const paired = held === undefined && pairedNow(device.serial) !== undefined;
  const usable = [
    ...(paired ? (['proxy'] as const) : []),
    ...own
      .filter((p) => !p.refused)
      .map((p) => p.via)
      .sort((a, b) => Number(REQUESTS.includes(b)) - Number(REQUESTS.includes(a))),
    ...(proxy === 'none' ? [] : (['proxy'] as const)),
  ];
  // an iPhone is told both its ways, as is a device with no way of its own; an Android that only counts, what it lacks
  const needs =
    held === undefined
      ? paired
        ? undefined
        : IPHONE_NEEDS
      : // a Flutter app's own profile lists only a Flutter build's: what an app of another kind needs is still said
        usable.some((v) => REQUESTS.includes(v) && v !== 'dart')
        ? undefined
        : device.network
          ? ANDROID_NEEDS
          : IPHONE_NEEDS;
  return {
    ways: usable,
    platform: device.platform,
    ...(proxy !== 'none' && { proxy }),
    ...(needs && { needs }),
  };
}

/**
 * What a person's words or the scope of what failed find of the whole capture, by the op: the latest of them, past those
 * the list holds, from where a person cleared it, and how many match where the op was asked all the words say. None
 * while neither is on.
 */
async function finding(
  op: (args: Record<string, unknown>) => Promise<Called>,
  sought: { words?: string; failed?: boolean },
  cleared: number | undefined,
  data: Record<string, unknown>,
) {
  const { words, failed } = sought;
  const counts = data.counts as { failed?: number } | undefined;
  const failing = failed ? ((data.failing as NetworkEntry[] | undefined) ?? []) : [];
  if (!words) return failed ? { found: failing, matched: counts?.failed } : {};
  const { asked, exact } = soughtOf(words);
  const { data: hit } = await op({
    action: 'read',
    ...asked,
    ...(cleared !== undefined && { after: cleared }),
  });
  const listed = (hit?.entries as NetworkEntry[] | undefined) ?? [];
  // the op's latest with the words may hold none that failed, so what failed goes with them: the window matches the
  // words in it by itself
  const hits = listed.filter((e) => typeof e.id === 'number' && (!failed || wentWrong(e)));
  const found = [...new Map([...failing, ...hits].map((e) => [e.id, e])).values()];
  const all = asked.id === undefined ? Number(hit?.dropped ?? 0) + listed.length : listed.length;
  return { found, ...(exact && !failed && { matched: all }) };
}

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

/** What the stop wrote and listed, told before the pane is. */
type Saved = (data: Record<string, unknown>, entries: NetworkEntry[]) => Promise<void>;

/**
 * The capture as the Network pane shows it: read by the op an agent reads it with, from where a person cleared the
 * list; started and stopped for a person, and read again while a probe's requests come in and the pane shows.
 */
export function paneCapture(
  device: Device,
  held: ReturnType<typeof heldBy>,
  tell: (m: ViewerTold<'network'>) => void,
  answer: (m: Record<string, unknown>) => void,
  op: (args: Record<string, unknown>) => Promise<Called>,
  o: { wanted(): boolean; recording(): boolean; measuring(): boolean; named?: Named },
) {
  const { serial } = device;
  let ours = false;
  /** The capture the pane was last told runs: one that went meanwhile, by an agent's stop, is told as ended. */
  let shown: Capture | undefined;
  let reading = false;
  /** A read asked for while one was under way: it runs once that one ends, with what was asked meanwhile. */
  let again = false;
  /** What a person looks for, by words or by what failed, which the op is asked for past the latest. */
  let sought: { words?: string; failed?: boolean } = {};
  /** The last request a person cleared the list to: a read gives what came after it. */
  let cleared: number | undefined;
  let looking: NodeJS.Timeout | undefined;
  /** Counts the starts and stops: a read begun before one says nothing once it ends, of a capture it did not read. */
  let turn = 0;
  /** How often it is read while the pane shows: faster while a rule holds requests. */
  let every = PROBE_LOOK_MS;

  const ways = () => waysOf(device);

  /** What the capture has seen so far, by the op an agent reads it with. */
  const read = async () => {
    const c = captures.read(serial);
    if (!c) {
      // stopped elsewhere: the list the pane read stays, as after its own stop, and Start is offered again
      const was = shown;
      shown = undefined;
      if (was) tell({ capturing: false, was: was.via, ...owned(was), ...(await ways()) });
      return;
    }
    // a trace has nothing to read until it stops, and a read would refuse
    if (c.via === 'trace') {
      tell({ capturing: c.via, since: c.since, entries: [], note: TRACE_LATER });
      shown = c;
      return;
    }
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    const at = turn;
    try {
      const { answer: said, data } = await op({
        action: 'read',
        ...(cleared !== undefined && { after: cleared }),
      });
      if (!data) {
        answer(said);
        return;
      }
      const list = listOf(c, data, madeBy(c.by, o.named));
      // what this read looked for, said with what it found: the window's search is done once it hears its own
      const asked = sought;
      const found = await finding(op, asked, cleared, data);
      const holds = takesRules(c) ? await held.now(list.entries as NetworkEntry[]) : {};
      // a start or a stop came while this was read: it read a capture the pane no longer shows, so it is read again
      if (at !== turn) again = true;
      else {
        const echo = asked.words !== undefined || asked.failed === true ? { sought: asked } : {};
        tell({ ...list, ...found, ...holds, ...echo, ...capturedApart(serial, c, list, found) });
        shown = c;
        // a hold rule set or taken out since the pane began to look changes how often it is read
        const want = holding(c) ? HOLD_LOOK_MS : PROBE_LOOK_MS;
        if (looking && want !== every) {
          clearInterval(looking);
          every = want;
          looking = setInterval(() => void read(), every);
        }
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
    clearInterval(looking);
    looking = undefined;
    const c = captures.read(serial);
    if (!c) {
      tell({ capturing: false, ...(await ways()) });
      return;
    }
    tell({ capturing: c.via, ...owned(c), since: c.since });
    await read();
    // a Flutter app's own profile is read again as the probe's file is
    every = holding(c) ? HOLD_LOOK_MS : PROBE_LOOK_MS;
    if ((takesRules(c) || c.via === 'dart') && o.wanted())
      looking = setInterval(() => void read(), every);
  };

  const start = async (via: NetworkVia, bodies = false) => {
    if (via === 'probe' && (o.recording() || o.measuring())) {
      answer({ ok: false, text: PROBE_WHILE });
      return;
    }
    const front = await frontApp(device).catch(() => undefined);
    const app = front?.mine ? front.app : undefined;
    if (!app && via !== 'proxy') {
      answer({ ok: false, text: NO_APP });
      return;
    }
    answer({ line: via === 'probe' ? 'Restarting the app for in-app capture' : 'Starting' });
    const { answer: said } = await op({
      action: 'start',
      via,
      ...(app && { app }),
      ...(bodies && (via === 'probe' || via === 'dart' || via === 'proxy') && { bodies }),
    });
    // what the op says it sees is the pane's to say, in its own words
    answer(said.ok ? { ok: true, text: 'Capture started' } : await refused(device, said, front));
    if (said.ok) ours = true;
    // a new capture numbers its requests from the start, holds nothing yet for anyone to have changed, and is looked
    // in for what the pane asks of it
    cleared = undefined;
    sought = {};
    held.forget();
    turn += 1;
    await look();
  };

  /** The capture ended: with `save`, written as a HAR first, as its bodies end with it, and told to `saved`. */
  const stop = async (save?: string, saved?: Saved) => {
    const was = captures.read(serial);
    const { answer: said, data } = await op({
      action: 'stop',
      ...(save && { save, overwrite: true }),
    });
    ours = false;
    shown = undefined;
    turn += 1;
    // a stop refused once it took all back, or one that could not read the log: the capture has ended, and the list
    // the pane holds stays as it was read, with why there is no more of it
    const unread = typeof data?.unread === 'string' ? data.unread : undefined;
    if (!data || unread) {
      answer(unread ? { ok: false, text: unread } : said);
      if (was && !captures.read(serial))
        tell({ capturing: false, was: was.via, ...owned(was), ...(await ways()) });
      return data;
    }
    if (!save) answer({ ok: true, text: 'Capture stopped' });
    const entries = numbered(data) as NetworkEntry[];
    await saved?.(data, entries);
    const able = await ways();
    // the next capture began while this one was put away: the pane has that one, which this one's end would hide
    if (captures.read(serial)) return data;
    tell({
      capturing: false,
      ...(was && { was: was.via, ...owned(was) }),
      ...capturedApart(serial, was, { entries }),
      total: totalOf(data),
      ...(data.counts ? { counts: data.counts } : {}),
      ...(data.note ? { note: capturedNote(data.note) } : {}),
      ...able,
    });
    return data;
  };

  /** The list emptied for a person: what the capture holds stays, and a read gives what comes after. */
  const clear = async () => {
    const c = captures.read(serial);
    const all =
      c &&
      (await wayOf({ device }, c)
        ?.read(c.handle ?? {})
        .catch(() => undefined));
    cleared = all?.entries.at(-1)?.id ?? cleared;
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
      sought = { ...(words?.trim() && { words }), ...(failed && { failed }) };
      return read();
    },
    /** The probe's requests are read no more: the pane hid, or the window closed. */
    quiet: () => {
      clearInterval(looking);
      looking = undefined;
    },
    /** Whether this window started the capture there is, which it stops as it closes. */
    ours: () => ours,
  };
}
