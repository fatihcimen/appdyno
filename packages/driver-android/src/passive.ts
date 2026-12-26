import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import {
  pause,
  tracesDir,
  type Following,
  type FrameMarks,
  type LogsAnswer,
  type PassiveSource,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type Adb, assertPkg, literal } from './adb.js';
import { messagesOf, placedLines } from './logs.js';
import { frameSources, marksIn } from './perf/frame-marks.js';
import { REMOTE_TRACES } from './perf/perfetto.js';
import { traceProcessor } from './tools.js';

/** Perfetto's frame timeline came with Android 12. */
const FRAMES_SDK = 31;
/**
 * One trace for a whole run, written into its file every few seconds: a ring would come round over a long run's start.
 * shortcut: past this a run's last frames are not in it; a longer one would take a second trace.
 */
const TRACE_HOURS = 3;
const TRACE_ENDS_MS = 30_000;
const PULL_MS = 300_000;
/** How often a log looks for the app's user id: a runner may install the app after the run began, or again. */
const UID_LOOK_MS = 5_000;
/** What a log keeps of a long run: the newest lines, and every mark whatever its age. */
const KEPT_LINES = 20_000;
const MARK = 'APPDYNO_MARK';

const traceConfig = (pkg: string) => [
  'buffers { size_kb: 16384 fill_policy: RING_BUFFER }',
  'write_into_file: true',
  'file_write_period_ms: 2500',
  `duration_ms: ${TRACE_HOURS * 3_600_000}`,
  ...frameSources(pkg),
];

const sdkOf = async (adb: Adb, serial: string) =>
  Number((await adb.exec(serial, 'getprop ro.build.version.sdk')).trim());

/** The app's frames and input from Perfetto, recorded from now until stopped, with no agent and nothing in the app. */
async function followFrames(
  adb: Adb,
  serial: string,
  pkg: string,
): Promise<Following<FrameMarks | { why: string }>> {
  assertPkg(pkg);
  if ((await sdkOf(adb, serial)) < FRAMES_SDK)
    return { stop: () => Promise.resolve({ why: 'its frames are traced from Android 12 on' }) };
  const remote = `${REMOTE_TRACES}/appdyno-passive-${randomBytes(4).toString('hex')}.pftrace`;
  const started = await adb.exec(
    serial,
    `echo '${traceConfig(pkg).join('\n')}' | perfetto --txt -c - -o ${remote} --background-wait 2>&1`,
    { timeoutMs: 45_000 },
  );
  const pid = Number(/^(\d+)\s*$/m.exec(started)?.[1]);
  if (!pid)
    return {
      stop: () =>
        Promise.resolve({ why: `perfetto did not start: ${started.trim().slice(0, 200)}` }),
    };
  const up = async () => (await adb.exec(serial, `[ -d /proc/${pid} ] && echo up`)).includes('up');
  return {
    stop: async () => {
      try {
        await adb.exec(serial, `kill -TERM ${pid}`);
        for (const end = Date.now() + TRACE_ENDS_MS; Date.now() < end && (await up());)
          await pause(300);
        const dir = tracesDir();
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const file = join(dir, `${pkg}-passive-${Date.now()}.pftrace`);
        await adb.run(['-s', serial, 'pull', remote, file], PULL_MS);
        await traceProcessor();
        return (await marksIn(file, pkg)).value;
      } catch (e) {
        return { why: e instanceof Error ? e.message : String(e) };
      } finally {
        await adb.exec(serial, `rm -f ${remote}`).catch(() => undefined);
      }
    },
  };
}

/** The app's own: pm lists every package whose name holds `pkg`, as its `.debug` twin. */
const uidOf = async (adb: Adb, serial: string, pkg: string) =>
  new RegExp(`^package:${literal(pkg)} uid:(\\d+)`, 'm').exec(
    await adb.exec(serial, `pm list packages -U ${pkg}`),
  )?.[1];

/** What a long run's log keeps: lines past the newest `KEPT_LINES` go, but for marks. */
export function keepNewest(lines: string[], kept = KEPT_LINES) {
  if (lines.length <= kept * 2) return lines;
  const cut = lines.length - kept;
  return [...lines.slice(0, cut).filter((l) => l.includes(MARK)), ...lines.slice(cut)];
}

/** Where a user id's log has come to: the time of its newest line, as logcat writes it, and the lines of that moment. */
type Reached = {
  time: string;
  last: string[];
  open: boolean;
  /** The time it broke off at, where none of `last` came once more as it was followed again: the device had dropped them. */
  gap?: string | undefined;
};

/**
 * What a log followed lacks, so that no count of its errors is taken for the whole run's. A stream opened again gives
 * the last line once more where the device still holds it, and then nothing between was lost.
 */
function lackOf({ time, last, open, gap }: Reached) {
  const broke = (at: string) => `it broke off after ${new Date(Number(at) * 1000).toISOString()}`;
  if (!open)
    return `${last.length > 0 ? broke(time) : 'it broke off before its first line'} and could not be followed again: errors after that are not in it`;
  return gap === undefined
    ? undefined
    : `${broke(gap)}, and the device had dropped lines by the time it was followed again: errors may be missing`;
}

/**
 * The app's log from `fromMs` (the device's clock), by its user id: every process of it, whatever pid each had, and
 * from a stream, as a ring of a few MB does not hold a long run. A user id that comes later, or changes as the app is
 * installed again, is followed too, from the same time; and a stream that ends, as its cable is pulled or the adb
 * server restarts, is opened again from its last line.
 */
async function followLog(
  adb: Adb,
  serial: string,
  pkg: string,
  fromMs: number,
): Promise<Following<LogsAnswer>> {
  assertPkg(pkg);
  let lines: string[] = [];
  const streams = new Set<Socket>();
  const followed = new Map<string, Reached>();
  let stopped = false;
  const follow = async (uid: string) => {
    const at: Reached = followed.get(uid) ?? {
      time: (fromMs / 1000).toFixed(3),
      last: [],
      open: false,
    };
    const { socket, rest } = await adb.open(
      serial,
      `exec:logcat --uid=${uid} -v threadtime -v epoch -T ${at.time} '*:I'`,
    );
    if (stopped) {
      socket.destroy();
      return;
    }
    streams.add(socket);
    followed.set(uid, at);
    at.open = true;
    const from = at.time;
    const again = new Set(at.last);
    if (again.size > 0) at.gap ??= at.time;
    const isNew = (l: string) => {
      if (again.has(l)) {
        if (at.gap === from) at.gap = undefined;
        return false;
      }
      const time = /^\s*(\d+\.\d{3})\s/.exec(l)?.[1];
      if (time === at.time) at.last.push(l);
      else if (time !== undefined && Number(time) > Number(at.time))
        Object.assign(at, { time, last: [l] });
      return true;
    };
    let part = '';
    const take = (b: Buffer) => {
      const read = (part + b.toString('utf8')).split(/\r?\n/);
      part = read.pop() ?? '';
      lines.push(...read.filter((l) => l && !l.startsWith('--------- beginning of') && isNew(l)));
      lines = keepNewest(lines);
    };
    socket.on('data', take);
    socket.on('error', () => undefined);
    socket.on('close', () => {
      streams.delete(socket);
      at.open = false;
    });
    if (rest.length) take(rest);
    socket.resume();
  };
  let newest: string | undefined;
  const look = async () => {
    const uid = await uidOf(adb, serial, pkg);
    if (!uid) return;
    newest = uid;
    if (!followed.get(uid)?.open) await follow(uid);
  };
  await look();
  let looking = false;
  const timer = setInterval(() => {
    // a look at a device that answers late is not joined by the next one, which would open a second stream
    if (looking) return;
    looking = true;
    void look()
      .catch(() => undefined)
      .finally(() => (looking = false));
  }, UID_LOOK_MS);
  timer.unref();
  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      const at = newest === undefined ? undefined : followed.get(newest);
      const note =
        newest === undefined
          ? `${pkg} was not installed while the run lasted`
          : at
            ? lackOf(at)
            : 'it could not be followed: no error of the app is in it';
      for (const s of streams) s.destroy();
      const placed = placedLines(messagesOf(lines));
      // two user ids' streams each in order, merged by time
      const order = placed.marks.map((m, i) => ({ m, i })).sort((a, b) => a.m.at - b.m.at);
      return Promise.resolve({
        lines: order.map((o) => placed.lines[o.i] ?? ''),
        marks: order.map((o) => o.m),
        source: `logcat --uid=${[...followed.keys()].join(',')}`,
        ...(note && { note }),
      });
    },
  };
}

/**
 * The app's anonymous memory and its swap, from its process's status: `dumpsys meminfo` has the app dump its own memory,
 * on its own threads, and every 5 s that put the p95 frame time of a list scrolled under it from 22 ms to 38 ms.
 */
async function anonMemoryKb(adb: Adb, serial: string, pkg: string) {
  assertPkg(pkg);
  const raw = await adb.exec(
    serial,
    `pid=$(pidof ${pkg}) && grep -E '^(RssAnon|VmSwap):' /proc/\${pid%% *}/status`,
  );
  const anon = /^RssAnon:\s*(\d+)/m.exec(raw)?.[1];
  if (anon === undefined)
    throw new DeviceError('APP_NOT_RUNNING', `${pkg} is not running`, 'launch it, then ask again');
  const swap = /^VmSwap:\s*(\d+)/m.exec(raw)?.[1] ?? '0';
  return Number(anon) + Number(swap);
}

/** An Android device read from this Mac by adb alone: no agent, and nothing put into the app. */
export function androidPassive(adb: Adb, serial: string): PassiveSource {
  const wallClock = async () => {
    const ms = Number((await adb.exec(serial, 'date +%s%3N')).trim());
    if (!Number.isFinite(ms))
      throw new DeviceError('UNSUPPORTED', `${serial} does not tell its clock to the ms`);
    return ms;
  };
  return {
    wallClock,
    async about() {
      const [model = 'unknown', osVersion = 'unknown'] = (
        await adb.exec(serial, 'getprop ro.product.model; getprop ro.build.version.release')
      )
        .trim()
        .split(/\r?\n/)
        .map((s) => s.trim());
      return { model, osVersion };
    },
    frames: (app) => followFrames(adb, serial, app),
    memoryKb: (app) => anonMemoryKb(adb, serial, app),
    log: async (app) => followLog(adb, serial, app, await wallClock()),
  };
}
