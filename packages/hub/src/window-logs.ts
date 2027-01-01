import {
  pause,
  type Device,
  type LogLevel,
  type ViewerTold,
  type WindowControl,
} from '@appdyno/core';
import { checkApp, redact, redactLog, type Policy, type ServerContext } from '@appdyno/ops';
import { testRunner, type WindowSession } from './controls.js';
import { deviceClock } from './device-clock.js';

/** Between one read of the log and the next, once the first has answered: `log show` may take seconds. */
const LOG_LOOK_MS = 2_000;
/** How often what is in front is asked again, as the Performance pane asks. */
const APP_LOOK_MS = 5_000;
/** What the first read brings, as the `read_logs` tool's default, and how long a line may be, as it cuts one. */
const MOST_LINES = 200;
const LONGEST = 2_000;
/**
 * What a read after it brings at most: as many as the pane keeps, so that a busy app's lines between two reads all
 * show. Past it what the pane would let go at once is not sent.
 */
const KEPT_LINES = 2_000;
/** Each platform's rank of a line, by the letters its log prints it with. */
const RANKS: Record<string, LogLevel> = {
  V: 'verbose',
  D: 'debug',
  Db: 'debug',
  I: 'info',
  Df: 'info',
  W: 'warn',
  E: 'error',
  F: 'error',
  Fa: 'error',
  A: 'error',
};

/** A tag of logcat's shorter than eight characters, which it fills up to them. */
const PADDED = /^(\s*\d+\s+\d+\s+[VDIWEFA]\s+\S+) +: /;

/**
 * A line as a person reads it: its rank, and what the app said. Logcat's process, thread and rank go, as a simulator's
 * rank and the app's own process do; the tag, and the subsystem, stay. A line of another shape is left as it is.
 */
export function shapedLine(text: string): { text: string; level?: LogLevel } {
  const m =
    /^\s*\d+\s+\d+\s+([VDIWEFA])\s+([\s\S]*)$/.exec(text.replace(PADDED, '$1: ')) ??
    /^(Df|Db|Fa|[IEFA])\s+\S+\[\d+:[0-9a-f]+\]\s+([\s\S]*)$/.exec(text);
  const level = m?.[1] ? RANKS[m[1]] : undefined;
  return level && m?.[2] !== undefined ? { text: m[2], level } : { text };
}
/** When a crash was, in ms, where its platform's words for it read as a time: where it stands on the timeline. */
export const timed = (at: string): { time?: number } => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? {} : { time };
};
/** When each of a device's crashes was, by this Mac's clock. */
async function timesOf(device: Device, reports: readonly { at: string }[]) {
  const times: (number | undefined)[] = [];
  for (const { at } of reports) {
    const { time } = timed(at);
    times.push(time === undefined ? undefined : await deviceClock(device).stamp(time));
  }
  return times;
}
const CRASHES = 5;
const LEVELS: readonly LogLevel[] = ['verbose', 'debug', 'info', 'warn', 'error'];
export const OPEN_AN_APP = 'Open an app of yours to read its log';
/** What an iPhone's driver tells an agent where it cannot follow an app's log, its commands and tool names left out. */
export const NO_PHONE_LOG =
  "An iPhone gives this Mac no log of an app while it runs. Its crash reports are under Crashes, and Console on this Mac shows the phone's own log.";
/** What the pane says beside the log of an app that its info and debug lines slow, as an iPhone's: whether they are read. */
export const FINE_LINES = {
  off: "This app's info and debug lines are not here, as they slow it down. Debug and above brings them.",
  on: 'Info and debug lines slow this app down, until 2 minutes after you choose another level or leave this pane.',
};
export const logNoteSaid = (said: string) =>
  said.startsWith("devicectl cannot read a running app's log") ? NO_PHONE_LOG : said;

type Front = { id?: string; name?: string; why?: string };

/** The app in front, where it is a person's own and the server may read it; else why not. */
async function frontOf(device: Device, policy: Policy): Promise<Front | undefined> {
  const id = await (device.frontApp?.() ?? device.foreground()).catch(() => null);
  // a device that cannot say now says later: what was followed stays
  if (id === null) return undefined;
  const known = id ? await device.apps.listApps(false).catch(() => []) : [];
  const own = known.find((a) => a.id === id && !testRunner(a));
  if (!own) return { why: OPEN_AN_APP };
  try {
    checkApp(policy, own.id);
  } catch (e) {
    return { name: own.name, why: (e as Error).message };
  }
  return { id: own.id, name: own.name };
}

/**
 * A window's Logs pane: the log of the app in front, read as `read_logs` reads it, redacted as it redacts, and its crash
 * reports as its `source: crashes` gives them. Nothing is read while the pane does not show, and nothing is cleared on the
 * device. `saw`: told what is in front at each look, a person's own app by its id.
 */
export function windowLogs(
  ctx: ServerContext,
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
  saw: (front: string) => void = () => undefined,
) {
  let shown = false;
  /** Whether a person can see the window: covered or minimised, the pane stands as it is and nothing is read for it. */
  let inSight = true;
  /** The timeline's lanes stand open under the device: its warnings and errors are read for them, the pane shown or not. */
  let lanes = false;
  const wanted = () => (shown || lanes) && inSight;
  let level: LogLevel = 'info';
  let running: Promise<void> | undefined;
  let app: Front | undefined;
  let looked = 0;
  let crashesDue = false;
  /** Where the last read ended: the newest line's time, and the lines of that time, which the next read gives again. */
  let since: number | undefined;
  let atSince = new Set<string>();
  /** What a read began under: one that answers after the app or the level changed is of what no longer shows. */
  let turn = 0;
  let said = '';
  let beside = '';
  /** The device said it gives no log of a running app: so for each app in front, until a read gives one. */
  let noLog = false;

  const tell = (m: ViewerTold<'logs'>) => session().tell({ op: 'logs', ...m });
  /** A note under the pane's controls, said once until it changes. */
  const note = (text: string) => {
    if (text === said) return {};
    said = text;
    return { note: text };
  };

  /** What stands beside a log with nothing wrong with it, said once until it changes. */
  const aside = (fine: boolean | undefined) => {
    const text = fine === undefined ? '' : fine ? FINE_LINES.on : FINE_LINES.off;
    if (text === beside) return {};
    beside = text;
    return { aside: text };
  };

  const startOver = () => {
    turn++;
    since = undefined;
    atSince = new Set();
    // a device that gives no log gives none for the next app either: its note stands, and what works on a log stays hidden;
    // no app to read hides it too, where an empty log's card stood under the note
    tell({
      reset: true,
      ...(app?.name && { app: app.name }),
      ...(noLog ? {} : { ...note(app?.why ?? ''), ...(app?.why && { none: true }) }),
    });
  };

  const follow = async () => {
    if (app && Date.now() - looked < APP_LOOK_MS) return;
    looked = Date.now();
    const now = await frontOf(device, ctx.policy);
    if (now) saw(now.id ?? '');
    if (!now || (app && now.id === app.id && now.why === app.why)) return;
    // what an app wrote as it crashed came after the last read: the lanes keep it, where the pane begins a log anew
    if (lanes) await read().catch(() => undefined);
    app = now;
    crashesDue = true;
    startOver();
  };

  /** The app's crash reports, as `read_logs` with `source: crashes` gives them: its reason and the head of each, redacted. */
  const crashes = async () => {
    const id = app?.id;
    if (!id) {
      session().tell({ op: 'crashes', reports: [] });
      return;
    }
    const r = await device
      .crashes({ app: id, limit: CRASHES })
      .catch((e: unknown) => ({ reports: [], note: (e as Error).message }));
    const times = await timesOf(device, r.reports);
    if (app?.id !== id) return;
    session().tell({
      op: 'crashes',
      ...(app.name && { app: app.name }),
      reports: r.reports.map((c, i) => ({
        at: c.at,
        ...(times[i] !== undefined && { time: times[i] }),
        reason: redact(ctx.policy, c.reason),
        ...(c.detail && { detail: redactLog(ctx.policy, c.detail).slice(0, 1_000) }),
        ...(c.file && { file: c.file }),
        ...(c.symbolicated && { symbolicated: c.symbolicated }),
      })),
      ...(r.note && { note: r.note }),
    });
  };

  /** What came since the last read: a line of the same time as the last one shown comes again, and is left out. */
  const read = async () => {
    const id = app?.id;
    if (!id) return;
    const began = turn;
    // what is asked and kept of the log stays by the device's own clock
    const ahead = await deviceClock(device).ahead();
    const r = await device.logs({
      app: id,
      level,
      maxLines: MOST_LINES,
      timed: true,
      ...(since !== undefined && { since }),
    });
    if (turn !== began) return;
    const was = since;
    // a line with no time is new only on the first read: past that, nothing tells it from one already shown
    const fresh = r.lines
      .map((text, i) => ({ text, mark: r.marks?.[i], system: r.system?.[i] }))
      .filter(({ text, mark }) =>
        mark
          ? was === undefined || mark.at > was || (mark.at === was && !atSince.has(text))
          : !atSince.has(text),
      )
      .slice(-KEPT_LINES);
    const last = fresh.at(-1)?.mark?.at;
    if (last !== undefined) {
      if (last !== since) atSince = new Set();
      since = last;
    }
    for (const l of fresh) if (!l.mark || l.mark.at === last) atSince.add(l.text);
    const lines = fresh.map(({ text, mark, system }) => {
      const shaped = shapedLine(text);
      const level = mark?.level ?? shaped.level;
      return {
        text: redactLog(ctx.policy, shaped.text).slice(0, LONGEST),
        ...(level && { level }),
        ...(mark && { at: mark.at - ahead }),
        ...(system && { system }),
      };
    });
    const why = logNoteSaid(r.note ?? '');
    // an iPhone's log relay that could not be followed once may be at the next read
    noLog = why === NO_PHONE_LOG;
    const noted = { ...note(why), ...aside(r.fine) };
    // `none`: no log comes here at all, so the pane hides what works on one
    if (lines.length || 'note' in noted || 'aside' in noted)
      tell({ lines, ...noted, ...(noted.note === NO_PHONE_LOG && { none: true }) });
  };

  const loop = async () => {
    while (wanted()) {
      await follow().catch(() => undefined);
      if (crashesDue) {
        crashesDue = false;
        void crashes();
      }
      await read().catch((e: unknown) => {
        const noted = note((e as Error).message);
        if ('note' in noted) tell(noted);
      });
      await pause(LOG_LOOK_MS);
    }
    running = undefined;
  };

  return {
    /** The pane shows, or not, at a level; false: the message is another's. */
    onWindow(m: WindowControl): boolean {
      if (m.op === 'sight') {
        inSight = m.on;
        if (wanted()) running ??= loop();
        return false;
      }
      if (m.op === 'paneWatch' && m.pane === 'timeline') {
        const open = m.on && m.level === 'lanes';
        if (open && !lanes) crashesDue = true;
        lanes = open;
        if (wanted()) running ??= loop();
        return false;
      }
      if (m.op !== 'paneWatch' || m.pane !== 'logs') return false;
      const asked = LEVELS.find((l) => l === m.level) ?? level;
      if (asked !== level) {
        level = asked;
        if (app) startOver();
      }
      const { on } = m;
      // shown again, its reports may be new; a pause takes up where it stopped
      if (on && !shown) crashesDue = true;
      shown = on;
      if (wanted()) running ??= loop();
      return true;
    },

    /** The window closed. */
    end() {
      shown = lanes = false;
    },
  };
}
