import { spawn } from 'node:child_process';
import {
  refreshMsOf,
  type FrameMark,
  type Following,
  type FrameMarks,
  type LogsAnswer,
  type PassiveSource,
} from '@appdyno/core';
import { SETTLE_DEFAULT } from '@appdyno/protocol';
import { simulatorLogs } from './logs.js';
import { assertUdid, type Simctl, xcodeEnv } from './simctl.js';
import { helperBinary } from './simhelper.js';

/** Changes closer than the settle's quiet window are one stretch of drawing: a frame lasts until the next. */
const QUIET_MS = SETTLE_DEFAULT.quietMs;
/** What a log keeps of a long run, as a phone's log relay does. */
const KEPT_LINES = 20_000;
const HELPER_ENDS_MS = 2_000;

export const PRESENTS_LIMITS =
  "The simulator's screen, each time it changed: what draws over the app, as the status bar's clock or a blinking cursor, is counted too, and input is not seen.";

const UNTIMED =
  'a simulator says when its screen changed, not how long a frame took: a frozen frame reads as a screen held still';

/**
 * The screen's presents as frames: one lasts until the next where they come closer than the quiet window, and the first
 * of a stretch a refresh, as the change it shows was drawn in the one before.
 */
export function presentsAsFrames(times: number[]): FrameMarks {
  const refresh = refreshMsOf(times);
  const frames: FrameMark[] = times.map((at, i) => {
    const gap = i === 0 ? Infinity : at - (times[i - 1] ?? at);
    const ms = gap < QUIET_MS ? gap : refresh;
    return { at: at - ms, ms };
  });
  return { frames, limits: PRESENTS_LIMITS, untimed: UNTIMED };
}

/** Each present of the simulator's screen from now until stopped, by a helper on this Mac: nothing starts in the simulator. */
async function followPresents(udid: string): Promise<Following<FrameMarks | { why: string }>> {
  const bin = await helperBinary('SimPresents');
  const child = spawn(bin, [assertUdid(udid)], { env: xcodeEnv() });
  const times: number[] = [];
  let part = '';
  let said = '';
  child.stdout.on('data', (b: Buffer) => {
    const lines = (part + b.toString('utf8')).split('\n');
    part = lines.pop() ?? '';
    for (const l of lines) if (l) times.push(Number(l));
  });
  child.stderr.on('data', (b: Buffer) => (said = (said + String(b)).slice(-300)));
  child.stdin.on('error', () => undefined);
  const ended = new Promise<number | null>((r) => child.on('close', r));
  child.on('error', (e) => (said = e.message));
  return {
    stop: async () => {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), HELPER_ENDS_MS);
      const code = await ended;
      clearTimeout(timer);
      // one that ended by itself with its reason saw nothing to count from
      if (code !== 0 && code !== null && times.length === 0)
        return { why: `the screen could not be followed: ${said.trim() || `exit ${code}`}` };
      return presentsAsFrames(times.filter(Number.isFinite));
    },
  };
}

/** The app's log of the run, read at its end from the simulator's own store, which keeps every process of it. */
function followLog(simctl: Simctl, udid: string, app: string): Following<LogsAnswer> {
  const since = Date.now();
  return {
    stop: () =>
      simulatorLogs(simctl, udid, {
        app,
        since,
        level: 'info',
        maxLines: KEPT_LINES,
        timed: true,
      }).catch((e: unknown) => ({
        lines: [],
        source: 'simctl spawn log show',
        note: e instanceof Error ? e.message : String(e),
      })),
  };
}

const envOf = async (simctl: Simctl, udid: string, name: string) =>
  (await simctl.exec(['getenv', udid, name]).catch(() => '')).trim() || 'unknown';

/** A simulator read from this Mac: its screen's presents, its log, and its clock, which is this Mac's. */
export function simulatorPassive(udid: string, simctl: Simctl): PassiveSource {
  return {
    wallClock: () => Promise.resolve(Date.now()),
    about: async () => ({
      model: await envOf(simctl, udid, 'SIMULATOR_MODEL_IDENTIFIER'),
      osVersion: await envOf(simctl, udid, 'SIMULATOR_RUNTIME_VERSION'),
    }),
    frames: () => followPresents(udid),
    log: (app) => Promise.resolve(followLog(simctl, udid, app)),
  };
}
