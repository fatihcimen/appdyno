import {
  must,
  notRunningLog,
  type LogLevel,
  type LogMark,
  type LogsAnswer,
  type LogsQuery,
} from '@appdyno/core';
import { type Adb, shq } from './adb.js';
import { parseExitInfo } from './crashes.js';

/** What an app posted, read beside its log. */
export { androidNotifications } from './notifications.js';

const LEVEL: Record<LogLevel, string> = {
  verbose: 'V',
  debug: 'D',
  info: 'I',
  warn: 'W',
  error: 'E',
};

/**
 * The `logcat` command of a query. `since` is held against the device's clock: shortcut: an untimed query gives the
 * host's, which a phone may be seconds off; a timed one has measured the difference and gives the device's own.
 */
export const logcatCommand = (
  pid: string,
  q: Pick<LogsQuery, 'since' | 'level' | 'maxLines' | 'timed'>,
) =>
  `logcat -d --pid=${pid} -v threadtime${q.timed ? ' -v epoch' : ''} ${q.since ? `-t ${(q.since / 1000).toFixed(3)}` : `-t ${q.maxLines}`} '*:${LEVEL[q.level]}'`;

const RANK: Record<string, LogMark['level']> = { W: 'warn', E: 'error', F: 'error' };

/** `1793841365.998  6178  6178 I Choreographer: …`, as `-v epoch` prints a line; a line of no such shape has no place. */
export const markOfLine = (line: string): LogMark | undefined => {
  const m = /^\s*(\d+)\.(\d{3})\s+\d+\s+\d+\s+([VDIWEFA])\s/.exec(line);
  if (!m) return undefined;
  const level = RANK[must(m[3], 'a level')];
  return { at: Number(m[1]) * 1000 + Number(m[2]), ...(level && { level }) };
};

/** A line's head as logcat prints it, its time to the millisecond, process, thread, rank and tag: `… E Tag: `. */
const HEAD = /^\s*\S+(?: \S+)?\s+\d+\s+\d+ [VDIWEFA] .*?: /;

/**
 * How many more lines logcat is asked for than a count wants: a count can begin inside a message, and the oldest of
 * those read, that one among them, are then left out.
 */
const PAST = 200;

/** Each message whole: logcat prints every line of one with its head, and those after the first are joined without. */
export function messagesOf(lines: string[]) {
  const out: string[] = [];
  let last: string | undefined;
  for (const line of lines) {
    const head = HEAD.exec(line)?.[0];
    if (head !== undefined && head === last)
      out.push(`${out.pop() ?? ''}\n${line.slice(head.length)}`);
    else out.push(line);
    last = head;
  }
  return out;
}

/** Tags the system's own libraries and a phone maker's write under in every app's process, whatever it does. */
const LIBRARIES =
  /^(?:libc|MESA|chromium|cr_\w+|FrameTracker|InteractionJankMonitor|ResourcesManager|RemoteInputConnectionImpl|WindowOnBackDispatcher\w*|ConsumerBase|RippleDrawable|\w+HalHidl|ViewRootImpl\w*|Miui\w*|Zygote|ashmem|FramePredict|DynamicRefreshRate.*|LB|QT|lib[A-Z]\w+|EGL_\w+|OpenGLRenderer|HWUI|Adreno\S*|\w*[Gg]ralloc\w*|B(?:uffer|LASTBuffer)Queue\w*|SurfaceControl|nativeloader|ziparchive)$/;

/** The process's name as the system keeps it, its last 15 characters: a line written with no tag of its own has it. */
const COMM_CHARS = 15;
/** What the runtime says under it, where an app with an id as short as that may have taken it for a tag of its own. */
const BY_RUNTIME =
  /GC freed|CollectorType|Invalid resource ID|hiddenapi|[Hh]idden (?:method|field)|^Compiler alloc/;
/** What a library passes on from the app: the signal that ended it, and the console of a page it shows. */
const OF_THE_APP = /^Fatal signal |:CONSOLE\b/;

/** Whether a line is one of the system's libraries, by its tag: the app's own have a tag the app chose. */
function ofLibrary(line: string, app: string) {
  const [, tag, said = ''] =
    /^\s*\S+(?: \S+)?\s+\d+\s+\d+ [VDIWEFA] (.*?)\s*: ([^]*)/.exec(line) ?? [];
  if (tag === undefined) return false;
  const comm = app.slice(-COMM_CHARS);
  if (tag === comm) return comm !== app || BY_RUNTIME.test(said);
  return LIBRARIES.test(tag) && !OF_THE_APP.test(said);
}

export async function androidLogs(adb: Adb, serial: string, q: LogsQuery): Promise<LogsAnswer> {
  const live = q.pid ?? (await adb.exec(serial, `pidof ${shq(q.app)}`)).trim().split(/\s+/)[0];
  // a phone ends a crashed process at once, where an emulator's dialog holds it, and may start the app anew: what it
  // wrote as it died is under the pid that died
  const died = q.pid
    ? undefined
    : parseExitInfo(await adb.exec(serial, `dumpsys activity exit-info ${shq(q.app)}`))[0]?.pid;
  const ended = died !== live ? died : undefined;
  if (!live && !ended)
    return {
      lines: [],
      source: 'logcat',
      note: notRunningLog(q.app, false),
    };
  // shortcut: an ended pid the system gave another process is left out only while that one runs; `since` keeps the
  // rest to the time after the last action
  const asked = { ...q, maxLines: q.maxLines + PAST };
  const out = await adb.exec(
    serial,
    [
      ...(ended ? [`[ -e /proc/${ended} ] || ${logcatCommand(ended, asked)}`] : []),
      ...(live ? [logcatCommand(live, asked)] : []),
    ].join('; '),
  );
  const source = `logcat --pid=${[ended, live].filter(Boolean).join(',')}`;
  const note = live ? undefined : notRunningLog(q.app, true);
  const printed = out.split(/\r?\n/).filter((l) => l && !l.startsWith('--------- beginning of'));
  const messages = messagesOf(printed);
  // the newest as many as asked, of more read: a message the count began inside is among those left out. shortcut: one
  // of more than PAST lines, that the count began inside, is given from where the count began
  const lines = q.since ? messages : messages.slice(-q.maxLines);
  const given = q.timed ? lines.filter(markOfLine) : lines;
  const system = given.map((l) => ofLibrary(l, q.app));
  const told = q.timed ? placedLines(given) : { lines };
  return { ...told, system, source, ...(note && { note }) };
}

/** Messages as `-v epoch` prints them, each with its time; one of no such shape has no place, and is left out. */
export function placedLines(messages: string[]): Required<Pick<LogsAnswer, 'lines' | 'marks'>> {
  const placed = messages.flatMap((line) => {
    const mark = markOfLine(line);
    // its time is in its mark, and stands on the page's clock: here it would be a long number to read past
    return mark ? [{ line: line.replace(/^\s*\d+\.\d{3}\s+/, ''), mark }] : [];
  });
  return { lines: placed.map((p) => p.line), marks: placed.map((p) => p.mark) };
}
