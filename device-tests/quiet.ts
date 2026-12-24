// The wait for a quiet Mac after a device booted, by what ran in the last minute alone. The suites that time a window
// or an app by a clock of their own take it; one whose measure appdyno's own gate judges takes helpers.ts's quietHost, as
// that gate reads the kernel's mean, and has it fall.
import { cpus, loadavg } from 'node:os';

/** The kernel counts what runs each 5 s, and keeps e^(-5/60) of its mean of a minute at each count. */
const COUNT_MS = 5_000;
const KEPT = Math.exp(-5 / 60);
/** A minute of counts. */
const MINUTE = 12;

/** This Mac, or a test's in its place. */
const HERE = {
  cores: cpus().length,
  load: () => loadavg()[0] ?? 0,
  now: () => Date.now(),
  pause: (ms: number) => new Promise<unknown>((r) => setTimeout(r, ms)),
};

/**
 * Waits for a load under 0.7 a core, up to `maxMs`: whether it came. At once where the load is under it, as quietHost.
 * Else by the last minute's own load. The load average holds what ran before that minute too: after a boot at 300 it
 * reads over 7 for four minutes on a Mac that does nothing. What it held a minute ago is known, and how much of that is
 * left in it, so the rest is that minute's own mean. This is no looser: the average lets by a minute of 1.6 times the
 * limit where little ran before it, and this none over the limit.
 */
export async function quietNow(maxMs = 5 * 60_000, mac = HERE) {
  const limit = mac.cores * 0.7;
  const end = mac.now() + maxMs;
  /** Each change of the load as it was seen, a count or more after the one before it. */
  const seen: { at: number; load: number }[] = [];
  let last = mac.load();
  while (last > limit) {
    if (mac.now() >= end) return false;
    await mac.pause(500);
    const load = mac.load();
    if (load === last) continue;
    last = load;
    const at = mac.now();
    // by the time between them, as a count that changed nothing is not seen
    const counts = (from: number) => Math.round((at - from) / COUNT_MS);
    const start = seen.findLast((s) => counts(s.at) >= MINUTE);
    seen.push({ at, load });
    if (!start) continue;
    const left = KEPT ** counts(start.at);
    if ((load - start.load * left) / (1 - left) <= limit) return true;
  }
  return true;
}
