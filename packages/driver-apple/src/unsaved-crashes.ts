import { callSignal, run, type CrashesQuery, type CrashReport } from '@appdyno/core';
import { localTime } from './logs.js';

/**
 * The crashes of a simulator's app that macOS wrote no report of. It keeps some 25 reports a day of one crash of one
 * process and refuses the next ("Log limit exceeded"), by a count of its own: one was refused with 14 of the app's in
 * the folder. Its crash reporter still logs each crash, with the app, the simulator and what the app said as it ended.
 */

const REPORTER = 'process == "ReportCrash"';
const [BEGINS, SAID, WHOSE, ENDS] = [
  'Parsing corpse data for',
  'ASI found',
  'loadStoreInfo',
  'client log create',
] as const;
const REFUSED = 'Log limit exceeded';

/** A report's file says the same of it: an uncaught exception's reason, or Swift's. */
export const SAYS_WHY = /exception|fatal error/i;

const LOG_MS = 10_000;
const LOG_BYTES = 64 * 1024 * 1024;

/** An hour of it took 1.6 s to read and ten minutes 1.1 s, most of that `log` itself as it starts. */
export const reporterLogArgs = (from: number) => [
  'show',
  '--style',
  'ndjson',
  '--start',
  localTime(from),
  '--predicate',
  `${REPORTER} AND (${[BEGINS, SAID, WHOSE, ENDS].map((m) => `eventMessage BEGINSWITH "${m}"`).join(' OR ')})`,
];

/** What this Mac's crash reporter logged from `from` on. Only an administrator's `log` may read it. */
export async function reporterLog(from: number) {
  const signal = callSignal();
  const { stdout } = await run('/usr/bin/log', reporterLogArgs(from), {
    timeout: LOG_MS,
    maxBuffer: LOG_BYTES,
    ...(signal && { signal }),
  });
  return stdout;
}

type Line = { timestamp: string; threadID: number; eventMessage: string };

const lineOf = (text: string): Line | undefined => {
  try {
    const line = JSON.parse(text) as Partial<Line>;
    return line.eventMessage && line.timestamp ? (line as Line) : undefined;
  } catch {
    return undefined;
  }
};

/** `2027-01-01 04:58:07.556754+0300` as a report's own time is written. */
const timeOf = (stamp: string) => stamp.replace(/^(.{23})\d*([+-]\d{4})$/, '$1 $2');

/** The crashes of `q.app` on simulator `udid` in `log` whose report was refused, oldest first. */
export function unsavedCrashes(
  log: string,
  udid: string,
  q: Pick<CrashesQuery, 'app' | 'own'>,
): CrashReport[] {
  const out: CrashReport[] = [];
  // the reporter takes each crash on a thread, and several at once
  const open = new Map<number, { at: string; lines: string[] }>();
  for (const text of log.split('\n')) {
    const line = lineOf(text);
    if (!line) continue;
    const { eventMessage: said, threadID } = line;
    if (said.startsWith(BEGINS)) open.set(threadID, { at: timeOf(line.timestamp), lines: [] });
    const crash = open.get(threadID);
    if (!crash) continue;
    crash.lines.push(said);
    if (!said.startsWith(ENDS)) continue;
    open.delete(threadID);
    if (!said.includes(REFUSED) || !crash.lines.some((l) => l.includes(udid))) continue;
    const whose = crash.lines.find((l) => l.startsWith(WHOSE));
    const bundle = /^loadStoreInfo \[[^\]]*\] (\S+) from /.exec(whose ?? '')?.[1] ?? '';
    const own = bundle === q.app;
    if (!own && (q.own || !bundle.startsWith(`${q.app}.`))) continue;
    const why = crash.lines
      .filter((l) => l.startsWith(SAID))
      .map((l) => /'([^]*)'$/.exec(l)?.[1]?.trim())
      .find((l) => l && SAYS_WHY.test(l));
    const reason = why ?? 'it crashed, and the log does not say why';
    out.push({
      at: crash.at,
      reason: own ? reason : `${reason}, in its extension ${bundle}`,
      unkept: true,
    });
  }
  return out;
}
