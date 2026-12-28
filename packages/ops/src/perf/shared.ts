import {
  Cannot,
  type Capability,
  type CpuProfile,
  type ProfileEntry,
  type MeasureSource,
  type Measured,
  must,
  pause,
  type ScreenElement,
} from '@appdyno/core';
import { type MeasureId, store } from '@appdyno/perf';
import { DeviceError, SETTLE_DEFAULT, type Point } from '@appdyno/protocol';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { checkApp, checkLaunch, noApp, type Policy } from '../policy.js';
import type { Session } from '../session.js';
import { swipeLine } from '../gesture-paths.js';
import { scrollArea, strokeCentre } from '../scrollables.js';
import { ToolError } from '../tool.js';
import { readInside } from '../writes.js';
import { xcodeFolder } from '../builds-found.js';
import {
  keepRefusal,
  keepRun,
  type KeptRun,
  measuredLast,
  pruneWhenDue,
  rewriteDashboard,
} from './keep-run.js';
import { runnerOnly } from '../runner-only.js';

/** What each mark of a less sure number means, as an answer says it. */
const NOISE_WORDS: Record<string, string | undefined> = {
  'high-host-load': 'this Mac was loaded',
  'high-device-load': 'the device was busy',
  'hot-device': 'the device was hot',
  'debuggable-build': 'a debug build, slower than a release build',
  mirrored: "the device's screen was mirrored",
  'device-state-unread': "the device's load and heat could not be read",
  'host-load-unread':
    'this Mac is a virtual machine, whose load average says nothing of how busy it is',
};

/** Two reads of one screen: nine in ten of the elements of either are in the other, by their refs. */
const sameScreen = (a: ScreenElement[], b: ScreenElement[]) => {
  const refs = new Set(a.map((e) => e.ref));
  return (
    a.length > 0 && b.filter((e) => refs.has(e.ref)).length >= 0.9 * Math.max(a.length, b.length)
  );
};

/** What to do after the frame probe's relaunch, which left the app on its first screen. */
export const PROBE_HINT =
  "open the screen to measure again and call once more: the probe stays in this tool's launches of the app";

export { App } from '../step-schemas.js';

export const Scenario = z
  .string()
  .regex(/^[\w.-]{1,60}$/)
  .optional()
  .describe('kept under this name');

/**
 * What an answer says where the caller turned the probe off and its frames are the probe's all the same: `probe: false`
 * puts none in, and one a launch by this tool holds in the app measures as before.
 */
export const byHeldProbe = (s: Session, probe: boolean | undefined) =>
  probe === false && s.device.measure.framesByProbe
    ? [
        'probe: false put no probe in and relaunched nothing: these frames are by the probe the app runs under already, held in its launches by this tool',
      ]
    : [];

export const Probe = z
  .boolean()
  .optional()
  .describe(
    'iOS simulator: scroll and frames put the frame probe in the app (false: not), launch with true; it restarts the app once: open the screen again and call again',
  );

export const Dsym = z.string().max(1_000).optional().describe('a .dSYM or folder of them');

/** A dSYM's path as the driver takes it; on Android simpleperf reads what the device holds, and one would do nothing. */
export const symbolsOf = (policy: Policy, s: Session, dsym?: string) => {
  if (dsym && !s.device.measure.symbolFiles)
    throw new ToolError(
      'dsym is for iOS: on Android the names come from the device',
      'UNSUPPORTED',
      'leave out dsym',
    );
  // a dSYM where a tool reads, or one Xcode keeps: its names go into the answer
  if (dsym) readInside(policy, dsym, xcodeFolder());
  return dsym ? { dsym } : undefined;
};

/** The row of the table a refusal of this measure answers. What is about a part of a row (threads, a profile) has none. */
export const ROW_OF: Partial<Record<Capability, MeasureId>> = {
  cpu: 'cpu',
  memory: 'memory',
  anonMemory: 'memory',
  heap: 'leaks',
  frames: 'frames',
  framesDuring: 'frames',
  resetFrames: 'frames',
  frameTrace: 'frames',
  attachProbe: 'frames',
  hangs: 'stalls',
  launch: 'launch',
  network: 'network',
  energy: 'energy',
  battery: 'battery',
  exits: 'crashes',
  startInfo: 'launch-why',
  size: 'size',
};

/** What measures the like where a device has no way of giving a measure: by a tool's name, which a driver does not say. */
const INSTEAD: Partial<Record<Capability, string>> = {
  hangs: "measure_performance frames with what: frames reads the main thread's stalls here",
  xctMetrics:
    'measure_performance frames with what: frames times the frames here, and measure_performance launch the starts',
};

export const kb = (n?: number) => (n === undefined ? '?' : `${(n / 1024).toFixed(1)} MB`);

/** A kernel address simpleperf could not name, on a device that hides the kernel's names: no function of the app. */
export const inKernel = (e: ProfileEntry) => e.symbol.startsWith('[kernel.kallsyms]');

/** What a profile names as the app's top function: what the app ran, past the kernel's time, and whether that came first. */
export function appTopOf(p: CpuProfile) {
  const top = p.appTop?.[0] ?? p.top.find((e) => !inKernel(e));
  const first = p.appTop?.length ? undefined : p.top[0];
  return { top, afterKernel: !!first && inKernel(first) };
}

/** Why a count of frames left rows out, as an emulator times some to end years on. */
export const BAD_ROWS = 'left out: timed to end after they were read, they cannot be real';

/** How far a measure that records during a scroll swipes. */
export const SCROLLER_SWIPES = 4;

/** A measure the platform may lack: its answer, or nothing when it says UNSUPPORTED, in whatever words. */
export const unlessUnsupported = async <T>(p: Promise<T>): Promise<T | undefined> =>
  p.catch((e: unknown) => {
    if ((e as { code?: string }).code !== 'UNSUPPORTED') throw e;
    return undefined;
  });

export function perfTools(ctx: ServerContext) {
  /**
   * The device's measure. A refusal goes through here and is kept as that row's answer on this kind of device; `row:
   * false` for one that says nothing of the device (the caller chose it). What a device has no way of measuring says
   * so by its name, and is no row's answer: a row may have another way, and a survey says it of the row.
   */
  const measure = <K extends Capability>(
    s: Session,
    k: K,
    row: MeasureId | false = ROW_OF[k] ?? false,
  ): MeasureSource[K] => {
    const source = s.device.measure;
    const f = source[k] as (...a: unknown[]) => Promise<unknown>;
    const run = async (...a: unknown[]) =>
      f.apply(source, a).catch(async (e: unknown) => {
        if (e instanceof Cannot)
          throw new ToolError(
            `${s.device.serial} ${e.message}`,
            'UNSUPPORTED',
            e.hint ?? INSTEAD[k],
          );
        if (row && e instanceof DeviceError && e.code === 'UNSUPPORTED') {
          await keepRefusal(ctx, s, a[0] as string, row, e.message);
          await rewriteDashboard(ctx);
        }
        throw e;
      });
    return run as unknown as MeasureSource[K];
  };
  /** The app a measure is of, which it may start anew: the next action asks for its process again. */
  const measuredApp = (s: Session, app?: string) => {
    runnerOnly(s, 'measure_performance');
    s.forgetProcess();
    const pkg = checkLaunch(ctx.policy, checkApp(ctx.policy, app ?? s.appId ?? ''));
    if (!pkg) throw noApp();
    // one that is not watched may come to the front by its measure
    if (pkg !== s.watchedApp) s.leftTheApp();
    return pkg;
  };
  const virtualNote = (s: Session) =>
    s.device.virtual
      ? ' (virtual device: relative, compare only with the same kind of device)'
      : '';
  const save = async (kind: string, m: Measured<unknown>[], value: unknown) => {
    const saved = await store(
      ctx.measurementsDir,
      kind,
      value,
      m.map((x) => `## ${x.at}\n${x.raw}`).join('\n\n'),
    );
    await pruneWhenDue(ctx);
    return saved;
  };
  const keep = async (s: Session, run: KeptRun) => {
    const noise = await keepRun(ctx, s, run);
    measuredLast.set(ctx, { app: run.app, scenario: run.scenario });
    return noise;
  };
  const noisy = (noise: string[]) =>
    noise.length ? [`noise: ${noise.map((n) => NOISE_WORDS[n] ?? n).join('; ')}`] : [];
  /**
   * Frames on a simulator come through the probe unless told otherwise. Its relaunch leaves the app on its first screen,
   * which is measured where it is the screen read before it; another is not the screen asked for, and no way back to it
   * is sure, so the call stops there.
   */
  const withProbe = async (s: Session, pkg: string, probe = s.device.measure.framesByProbe) => {
    if (!probe) return;
    const was = await s.current();
    if (!(await measure(s, 'attachProbe')(pkg))) return;
    s.acted();
    const { screen } = await s.settle(SETTLE_DEFAULT.quietMs, SETTLE_DEFAULT.maxMs);
    if (sameScreen(was.list, screen.list)) return;
    throw new ToolError(
      `${pkg} was relaunched with the frame probe in it, and shows its first screen: nothing was measured`,
      'CHECK_FAILED',
      PROBE_HINT,
    );
  };
  /** Swipes after `waitMs`, for a measure that records during a scroll. */
  const scroller = async (
    s: Session,
    direction: 'up' | 'down',
    waitMs: number,
    swipes = SCROLLER_SWIPES,
    at?: Point,
  ) => {
    const h = must(s.device.hello, "the agent's hello");
    const screen = await s.current();
    const size = screen.window ?? { w: h.screen.w, h: h.screen.h };
    // the list under a point, through its middle, as a scroll to an element strokes it: a split view's other pane moves nothing
    const box = at && scrollArea(screen, at, size, true);
    const { from, to } = box
      ? swipeLine(size, { direction, ...strokeCentre(box, at, true), distance: box.height * 0.4 })
      : swipeLine(size, { direction, distance: size.h * 0.4 });
    const swipeAll = async (times = swipes) => {
      await pause(waitMs);
      for (let i = 0; i < times; i++) await s.device.swipe(from, to, 300, { settle: false });
    };
    // where it swiped, for a refusal of swipes that moved nothing
    return Object.assign(swipeAll, { from });
  };

  return { measure, measuredApp, virtualNote, save, keep, noisy, withProbe, scroller };
}
