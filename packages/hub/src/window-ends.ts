import { pause, type Device, type WindowControl } from '@appdyno/core';
import { checkApp, redactLog, type ActivityLine, type ServerContext } from '@appdyno/ops';
import { testRunner, type WindowSession } from './controls.js';
import { crashWhy } from './crash-why.js';
import { deviceClock } from './device-clock.js';
import { timed } from './window-logs.js';

/** When a person's touches are over, and an app that went under them is gone from the screen. */
const SETTLED_MS = 1_500;
/** An app left for another is looked at a while yet: it may end on its way out. */
const LEFT_MS = 20_000;
/**
 * The waits before each look for an ended app's report: written within moments, or up to a minute after. Past the first
 * ones a look may take a second of this Mac's log, as macOS writes no report of some crashes.
 */
const LOOKS_MS = [0, 1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const QUICK_LOOKS = 3;
/** How many crashes of one app are told by one look: it can end again before the report of the time before is there. */
const AT_ONCE = 3;
/** A report can be stamped a moment before the host's clock says so. */
const SLACK_MS = 2_000;

/** An app of a person's that was in front: its process, where the device can say it, and when it was last seen there. */
type Seen = { pid: string | undefined; at: number };

/**
 * The crashes a window's timeline marks, each as it happens: an app that ended under an agent's call, under a person's
 * own touch, or by itself while the lanes stand open, and whose report says that it crashed. One a person closed leaves
 * no report, and no mark. Nothing is asked of the device while a person only looks at it, nor of one out of sight but
 * where a call says that its app ended.
 */
export function windowEnds(
  ctx: ServerContext,
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
) {
  let shows = false;
  let inSight = true;
  let over = false;
  let settling: NodeJS.Timeout | undefined;
  const seen = new Map<string, Seen>();
  /** The ended apps whose report is looked for, and since when; and the last crash of each that is marked. */
  const sought = new Map<string, { since: number }>();
  const marked = new Map<string, number>();

  const isOver = () => over;
  const watches = () => shows && !over;
  const own = async (id: string) =>
    (await device.apps.listApps(false).catch(() => [])).find((a) => a.id === id && !testRunner(a));

  /** What the reports written since say of its crashes, those marked before left out, oldest first. */
  const reportsOf = async (app: string, since: number, quick: boolean) => {
    const q = { app, since: since - SLACK_MS, limit: AT_ONCE, own: true, ...(quick && { quick }) };
    const read = await device.crashes(q).catch(() => undefined);
    return (read?.reports ?? [])
      .map((r) => ({ ...r, at: timed(r.at).time ?? since }))
      .filter(({ at }) => at > (marked.get(app) ?? 0))
      .sort((one, next) => one.at - next.at);
  };

  /** The reports of an app that ended since, looked for until one is there, and told a mark each. */
  const seek = async (id: string, since: number, pid?: string) => {
    if (isOver()) return;
    try {
      checkApp(ctx.policy, id);
    } catch {
      return;
    }
    // ended again while the time before is still looked for: these looks are for both, and begin anew
    const mine = { since: Math.min(since, sought.get(id)?.since ?? since) };
    sought.set(id, mine);
    for (const [look, ms] of LOOKS_MS.entries()) {
      await pause(ms);
      if (isOver() || sought.get(id) !== mine) return;
      const reports = await reportsOf(id, mine.since, look < QUICK_LOOKS);
      if (sought.get(id) !== mine) return;
      const last = reports.at(-1);
      if (!last) continue;
      marked.set(id, last.at);
      const app = (await own(id))?.name ?? id;
      for (const report of reports) {
        const reason = redactLog(ctx.policy, await crashWhy(device, id, report, pid));
        const at = await deviceClock(device).stamp(report.at);
        session().tell({ op: 'timeline', crash: { at, app, reason } });
      }
      break;
    }
    if (sought.get(id) === mine) sought.delete(id);
  };

  /** Whether an app no longer runs as it did: none, or in a process the system began since. */
  const hasEnded = async (id: string, was: Seen, front: string) => {
    if (device.appPid) return (await device.appPid(id).catch(() => was.pid)) !== was.pid;
    return id !== front && !(await device.appRunning(id).catch(() => true));
  };

  const held = async (id: string) => (await device.appCrashing?.(id).catch(() => false)) ?? false;

  /** What is in front now, by its id: whatever was before and has ended since is looked into. */
  const look = async (front: string) => {
    const now = Date.now();
    for (const [id, was] of [...seen]) {
      if (await hasEnded(id, was, front)) {
        seen.delete(id);
        void seek(id, was.at, was.pid);
      } else if (id === front) was.at = now;
      // Android holds the process of an app that crashed until a person answers its dialog, and writes no report before
      else if (now - was.at > LEFT_MS && !(await held(id))) seen.delete(id);
    }
    if (!front || seen.has(front) || !(await own(front))) return;
    seen.set(front, { pid: await device.appPid?.(front).catch(() => undefined), at: now });
  };
  let looking = Promise.resolve();
  const saw = (front: string) => {
    if (watches()) looking = looking.then(() => look(front)).catch(() => undefined);
  };
  const ask = () =>
    void device
      .foreground()
      .then((id) => saw(id ?? ''))
      .catch(() => undefined);

  return {
    saw,

    /** A person touched or typed: what is in front as they begin, and once they are done. */
    input() {
      if (!watches() || !inSight) return;
      if (seen.size === 0 && !settling) ask();
      clearTimeout(settling);
      settling = setTimeout(() => {
        settling = undefined;
        ask();
      }, SETTLED_MS).unref();
    },

    heard(line: ActivityLine) {
      if (line.died) void seek(line.died, line.at, seen.get(line.died)?.pid);
    },

    onWindow(m: WindowControl) {
      if (m.op === 'sight') inSight = m.on;
      if (m.op === 'paneWatch' && m.pane === 'timeline') shows = m.on;
    },

    end() {
      over = true;
      clearTimeout(settling);
    },
  };
}
