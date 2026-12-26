import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  LINE_END,
  must,
  stateDir,
  type CrashesAnswer,
  type CrashesQuery,
  type CrashReport,
  type ExitCount,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb, assertPkg, literal, shq, wholeAnswer } from './adb.js';
import { namedTombstone, shortFrame } from './tombstone.js';

/** Reasons that are the app's end as nobody asked for it; the rest (a user's stop, a new install) are left out. */
const DEATHS = /CRASH|ANR|LOW.?MEMORY|SIGNALED|EXCESSIVE|INITIALIZATION|FREEZER/i;

const TAGS = ['data_app_crash', 'data_app_native_crash', 'data_app_anr'];

/** What `dumpsys` gives its service: at the 10 s it gives unasked, a busy device cuts a record of some megabytes. */
const DUMP_S = 25;
const DUMPSYS = `dumpsys -t ${DUMP_S}`;
/** The limit of a call of so many dumps: past all of theirs, or it would end before the line that tells of a cut. */
const dumping = (dumps: number) => ({ timeoutMs: (dumps * DUMP_S + 5) * 1000 });
/** What a dump cut there ends with, its exit still 0: a report it lacks is no proof that there was none. */
const CUT = /^\*\*\* SERVICE '(\S+)' DUMP TIMEOUT \(\d+ms\) EXPIRED \*\*\*/m;
const CUT_NOTE =
  'the device was too busy to give its whole record, which was cut short: a crash may be missing';

type Exit = {
  at: string;
  time: number;
  pid?: string;
  reason: string;
  detail?: string;
  /** Who stopped it (`FORCE STOP`, `KILL BACKGROUND`): the reason alone says only a user asked. */
  subreason?: string;
  /** A signal's number, or the code it exited with. */
  status?: string;
  memory?: string;
};

/** A stamp of the system's, its local time read in this Mac's zone: `stampsAhead` says how far off that puts it. */
export const stampTime = (at: string) => new Date(at.replace(' ', 'T')).getTime();

/**
 * A dump's numbers in the digits a pattern here reads: the system prints them in the phone's language, as `٢٠٢٦-١١-٢٦`
 * on one in ar-EG. A script's ten digits stand in a row from its zero, and where several rows touch each is ten long.
 */
export const plainDigits = (text: string) =>
  text.replace(/[^\0-\x7f]/gu, (c) => {
    if (!/\p{Nd}/u.test(c)) return c;
    const at = must(c.codePointAt(0), 'a digit');
    let zero = at;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    return String((at - zero) % 10);
  });

/**
 * What follows the first `description=` up to ` state=`, ` trace=` or its line's end, as the pattern
 * `description=(.*?)(?: state=| trace=|$)` with the `m` flag takes it: in one pass, as that pattern is not where many
 * descriptions share a line.
 */
export function descriptionIn(block: string) {
  const at = block.indexOf('description=');
  if (at < 0) return undefined;
  const line = block.slice(at + 'description='.length).split(LINE_END)[0] ?? '';
  const ends = [line.indexOf(' state='), line.indexOf(' trace=')].filter((i) => i >= 0);
  return line.slice(0, Math.min(line.length, ...ends));
}

/**
 * Every exit in `dumpsys activity exit-info <pkg>`, newest first as printed. Shortcut: its times are the
 * device's local time read in the host's zone; a phone in another zone needs its offset. Most exits read
 * `pss=0.00`, so what memory it died with is given only where the system kept it.
 */
export function allExits(text: string): Exit[] {
  return plainDigits(text)
    .split(/ApplicationExitInfo #\d+:/)
    .slice(1)
    .flatMap((block) => {
      const at = /timestamp=(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?)/.exec(block)?.[1];
      const reason = /\breason=\d+ \((.*?)\) subreason=/.exec(block)?.[1];
      if (!at || !reason) return [];
      const description = descriptionIn(block)?.trim();
      const subreason = /\bsubreason=\d+ \((.*?)\)/.exec(block)?.[1];
      const status = /\bstatus=(\d+)/.exec(block)?.[1];
      const pid = /\bpid=(\d+)/.exec(block)?.[1];
      const [pss, rss] = [/\bpss=(\S+)/, /\brss=(\S+)/].map((re) => re.exec(block)?.[1]);
      return [
        {
          at,
          time: stampTime(at),
          ...(pid && { pid }),
          reason,
          ...(description && description !== 'null' && { detail: description }),
          ...(subreason && subreason !== 'UNKNOWN' && { subreason }),
          ...(status && status !== '0' && { status }),
          // in the phone's language: `0,00` on one in Turkish, `٠٫٠٠` on one in Arabic
          ...(pss && !/^0[.,٫]0+$/.test(pss) && { memory: `pss ${pss}, rss ${String(rss)}` }),
        },
      ];
    });
}

/** The exits that are an app's end as nobody asked for it. */
export const parseExitInfo = (text: string) => allExits(text).filter((e) => DEATHS.test(e.reason));

/** Exits by their reason in full, most frequent first: `SIGNALED status 9` is another end than an app's own. */
export function exitCounts(exits: Exit[]): ExitCount[] {
  const by = new Map<string, ExitCount>();
  for (const e of exits) {
    const reason = [e.reason, e.subreason, e.status && `status ${e.status}`]
      .filter(Boolean)
      .join(' ');
    const held = by.get(reason);
    if (held) held.count++;
    else by.set(reason, { reason, count: 1, newest: e.at, ...(e.memory && { memory: e.memory }) });
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

type Drop = { at: string; time: number; tag: string; text: string };

/** The entries of `dumpsys dropbox --print <tags>` that are about `app`: its processes (`app:push`), not `app.other`'s. */
export function parseDropbox(text: string, app: string): Drop[] {
  return text.split(/^={10,}\s*$/m).flatMap((block) => {
    // its time alone in plain digits: the entry stays as the system printed it
    const h = /^\s*(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (\w+) \(/.exec(plainDigits(block));
    const about = new RegExp(`^(Process|Package): ${literal(app)}(?=[:\\s]|$)`, 'm');
    if (!h || !about.test(block)) return [];
    const at = must(h[1], 'a time');
    return [{ at, time: stampTime(at), tag: must(h[2], 'a tag'), text: block.trim() }];
  });
}

/** The first lines of a dropbox entry's stack: a tombstone's signal and frames, else what is under its headers. */
const stackOf = (entry: string) => {
  const tombstone = entry.match(/^(signal .*|\s+#\d+ pc .*)$/gm);
  if (tombstone) return tombstone.slice(0, 6).map(shortFrame).join('\n');
  // an ANR says on its first lines what it was: what follows is every thread's stack
  const subject = /^Subject: .*$/m.exec(entry)?.[0];
  if (subject) return subject;
  return entry
    .split(/\n\s*\n/)
    .slice(1)
    .join('\n')
    .split('\n')
    .slice(0, 6)
    .join('\n')
    .trim();
};

/** Seen on API 34: of an app's native crashes in a few minutes, the first 6 left a tombstone and the rest none. */
const NO_TOMBSTONE =
  'a native crash here has no tombstone: one comes a moment after it, and Android keeps few of them, 6 of an app in some minutes on API 34';
const NOT_NATIVE = 'nothing to name: only a native crash leaves a tombstone';
/** The dropbox takes 6 reports of an app in 10 minutes, then one in 20: a crash past that leaves its exit and no stack. */
const NO_REPORT =
  'a crash here has no stack: the system kept no report of it, as it keeps few of an app, 6 in 10 minutes and then one in 20';

/** A report and the tombstone it came with: what `symbols` can name. `bare`: a Java crash's exit with no report. */
type Found = CrashReport & { tombstone?: string; bare?: true };
const NATIVE = 'data_app_native_crash';

/** Exits with the stack of the dropbox entry written within seconds of each; dropbox-only entries too. */
export function crashReports(exitInfo: string, dropbox: string, q: CrashesQuery): Found[] {
  const drops = parseDropbox(dropbox, q.app);
  const near = (t: number) => drops.find((d) => Math.abs(d.time - t) < 5_000);
  const fromExits = parseExitInfo(exitInfo).map((e) => {
    const stack = near(e.time);
    const detail = stack ? stackOf(stack.text) : e.detail;
    return {
      time: e.time,
      at: e.at,
      reason: e.reason,
      ...(detail && { detail }),
      ...(stack?.tag === NATIVE && { tombstone: stack.text }),
      ...(!stack &&
        e.reason.includes('CRASH') &&
        !e.reason.includes('NATIVE') && { bare: true as const }),
    };
  });
  const orphans = drops
    .filter((d) => !fromExits.some((e) => Math.abs(e.time - d.time) < 5_000))
    .map((d) => ({
      time: d.time,
      at: d.at,
      reason: d.tag,
      detail: stackOf(d.text),
      ...(d.tag === NATIVE && { tombstone: d.text }),
    }));
  return [...fromExits, ...orphans]
    .filter((r) => !q.since || r.time >= q.since)
    .sort((a, b) => b.time - a.time)
    .slice(0, q.limit)
    .map(({ time: _time, ...r }) => r);
}

/**
 * How far ahead of this Mac the device's stamps stand, read in this Mac's zone, taken as late as the answer can have
 * been: a phone's clock is some 100 ms off, and an end just after `since` was stamped before it and left out.
 */
async function stampsAheadOf(adb: Adb, serial: string) {
  const said = (await adb.exec(serial, `date '+%Y-%m-%d %H:%M:%S.%N'`)).trim();
  const at = stampTime(said.replace(/(\.\d{3})\d*$/, '$1'));
  return Number.isNaN(at) ? 0 : at - Date.now();
}

/** One app's crash reads kept on this Mac: each copy holds the device's whole exit record, megabytes where it crashed often. */
export const COPIES_KEPT = 20;

/** Past the newest `COPIES_KEPT` reads of `app` in `dir`, their copies go, symbolicated ones with them. */
export async function keepNewestCopies(dir: string, app: string) {
  const of = new RegExp(`^${literal(app)}-(\\d+)(?:-\\d+\\.symbolicated)?\\.txt$`);
  const copies = (await readdir(dir)).flatMap((name) => {
    const m = of.exec(name);
    return m ? [{ name, ms: Number(m[1]) }] : [];
  });
  const old = new Set(
    [...new Set(copies.map((c) => c.ms))].sort((a, b) => b - a).slice(COPIES_KEPT),
  );
  await Promise.all(
    copies.filter((c) => old.has(c.ms)).map((c) => rm(join(dir, c.name), { force: true })),
  );
}

export async function androidCrashes(
  adb: Adb,
  serial: string,
  asked: CrashesQuery,
): Promise<CrashesAnswer> {
  const q = asked.since
    ? { ...asked, since: asked.since + (await stampsAheadOf(adb, serial)) }
    : asked;
  const exitInfo = await adb.exec(
    serial,
    `${DUMPSYS} activity exit-info ${shq(q.app)}`,
    dumping(1),
  );
  // one tag per command: given several, dumpsys dropbox looks for entries that are all of them
  const dropbox = await adb.exec(
    serial,
    TAGS.map((t) => `${DUMPSYS} dropbox --print ${t}`).join('; '),
    dumping(TAGS.length),
  );
  const reports = crashReports(exitInfo, dropbox, q);
  const cut = CUT.exec(`${exitInfo}\n${dropbox}`);
  if (cut && reports.length === 0)
    throw new DeviceError('TIMEOUT', `dumpsys ${cut[1] ?? ''}: ${CUT_NOTE}`, 'call again');
  const exits = exitCounts(allExits(exitInfo).filter((e) => !q.since || e.time >= q.since));
  if (reports.length === 0)
    return { reports, source: 'dumpsys activity exit-info, dumpsys dropbox', exits };
  const dir = join(stateDir(), 'crashes');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${q.app}-${Date.now()}.txt`);
  const about = parseDropbox(dropbox, q.app)
    .map((d) => d.text)
    .join('\n\n');
  await writeFile(file, `${exitInfo}\n\n${about}\n`, { mode: 0o600 });
  // a copy that cannot go leaves the read as it was
  await keepNewestCopies(dir, q.app).catch(() => undefined);
  const otherBuilds = new Set<string>();
  const named: CrashReport[] = [];
  for (const [i, { tombstone, bare: _bare, ...r }] of reports.entries()) {
    if (!tombstone || !q.symbols) {
      named.push({ ...r, file });
      continue;
    }
    const symbolicated = file.replace(/\.txt$/, `-${i}.symbolicated.txt`);
    const { detail, otherBuilds: other } = await namedTombstone(tombstone, q.symbols, symbolicated);
    other.forEach((b) => otherBuilds.add(b));
    named.push({ ...r, file, detail, symbolicated });
  }
  const notes = [
    ...otherBuilds,
    ...(q.symbols && reports.every((r) => !r.tombstone)
      ? [reports.some((r) => r.reason.includes('NATIVE')) ? NO_TOMBSTONE : NOT_NATIVE]
      : []),
    ...(reports.some((r) => r.bare) ? [NO_REPORT] : []),
    ...(cut ? [CUT_NOTE] : []),
  ];
  return {
    reports: named,
    source: 'dumpsys activity exit-info, dumpsys dropbox',
    exits,
    ...(notes.length > 0 && { note: notes.join('\n') }),
  };
}

/**
 * "keeps stopping", as a shell condition: the system marks the process crashing while its dialog is up (`crashing=true`
 * before API 31), and keeps it, dead, until the dialog is answered. The app's own process only, from its record to the
 * next: another of its processes (`pkg:push`) crashing leaves the app running.
 */
export const heldForDialog = (app: string) => {
  // as sed reads a pattern: what it takes for more than itself escaped, and the slash that ends the pattern
  const own = `[^ :]*:${assertPkg(app).replace(/[\\/.[*^$]/g, '\\$&')}\\/`;
  // what is written to a pipe grep has closed is said on stderr, which `exec:` gives with the answer
  return `{ dumpsys activity processes ${shq(app)} | sed -n '/ProcessRecord{[^ ]* ${own}/,/ProcessRecord{/p' | grep -qE '(mC|c)rashing=true'; } 2>/dev/null`;
};

/**
 * A shell step for before a start: a process held for its crash dialog takes none (`am start -W` waited 10 s on it, the
 * dialog still up), so it is stopped first, which takes the dialog with it, and the start is a new one.
 */
export const stopIfHeld = (app: string) => {
  const pkg = shq(assertPkg(app));
  return `pidof ${pkg} >/dev/null && ${heldForDialog(app)} && am force-stop ${pkg}`;
};

export async function androidCrashing(adb: Adb, serial: string, app: string) {
  return (await wholeAnswer(adb, serial, `${heldForDialog(app)} && echo held`)).trim() === 'held';
}

/** The app's live processes by pidof: none where its process is held for its crash dialog, dead until it is answered. */
export async function androidLive(adb: Adb, serial: string, app: string) {
  const pkg = shq(assertPkg(app));
  const live = `p=$(pidof ${pkg}) && ! ${heldForDialog(app)} && echo "$p"`;
  return (await wholeAnswer(adb, serial, live))
    .split(/\s+/)
    .filter((p) => /^\d+$/.test(p))
    .map(Number);
}

/** Whether the app has a process: one held for its crash dialog is no running app, dead until the dialog is answered. */
export const androidRunning = async (adb: Adb, serial: string, app: string) =>
  (await androidLive(adb, serial, app)).length > 0;
