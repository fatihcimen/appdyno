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
import { type Adb, assertPkg } from './adb.js';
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
  new RegExp(`^package:${pkg.replace(/\./g, '\\.')} uid:(\\d+)`, 'm').exec(
    await adb.exec(serial, `pm list packages -U ${pkg}`),
  )?.[1];

/** What a long run's log keeps: lines past the newest `KEPT_LINES` go, but for marks. */
export function keepNewest(lines: string[], kept = KEPT_LINES) {
  if (lines.length <= kept * 2) return lines;
  const cut = lines.length - kept;
  return [...lines.slice(0, cut).filter((l) => l.includes(MARK)), ...lines.slice(cut)];
}

/**
 * The app's log from `fromMs` (the device's clock), by its user id: every process of it, whatever pid each had, and
 * from a stream, as a ring of a few MB does not hold a long run. A user id that comes later, or changes as the app is
 * installed again, is followed too, from the same time.
 */
async function followLog(
  adb: Adb,
  serial: string,
  pkg: string,
  fromMs: number,
): Promise<Following<LogsAnswer>> {
  assertPkg(pkg);
  let lines: string[] = [];
  const streams: Socket[] = [];
  const seen = new Set<string>();
  const follow = async (uid: string) => {
    seen.add(uid);
    const { socket, rest } = await adb.open(
      serial,
      `exec:logcat --uid=${uid} -v threadtime -v epoch -T ${(fromMs / 1000).toFixed(3)} '*:I'`,
    );
    streams.push(socket);
    let part = '';
    const take = (b: Buffer) => {
      const read = (part + b.toString('utf8')).split(/\r?\n/);
      part = read.pop() ?? '';
      lines.push(...read.filter((l) => l && !l.startsWith('--------- beginning of')));
      lines = keepNewest(lines);
    };
    if (rest.length) take(rest);
    socket.on('data', take);
    socket.on('error', () => undefined);
    socket.resume();
  };
  const look = async () => {
    const uid = await uidOf(adb, serial, pkg);
    if (uid && !seen.has(uid)) await follow(uid);
  };
  await look();
  const timer = setInterval(() => void look().catch(() => undefined), UID_LOOK_MS);
  timer.unref();
  return {
    stop: () => {
      clearInterval(timer);
      for (const s of streams) s.destroy();
      const placed = placedLines(messagesOf(lines));
      // two user ids' streams each in order, merged by time
      const order = placed.marks.map((m, i) => ({ m, i })).sort((a, b) => a.m.at - b.m.at);
      return Promise.resolve({
        lines: order.map((o) => placed.lines[o.i] ?? ''),
        marks: order.map((o) => o.m),
        source: `logcat --uid=${[...seen].join(',')}`,
        ...(seen.size === 0 && { note: `${pkg} was not installed while the run lasted` }),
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
