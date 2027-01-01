import { resolve } from 'node:path';
import { kindOf, type Device, type PathAsk, type PathTold } from '@appdyno/core';
import { ToolError, type ServerContext } from '@appdyno/ops';
import { ownInFront } from './controls.js';
import { folderFor } from './goal.js';
import { PATH_IDS, type OpenPath, type PathId } from './path-checks.js';
import { goalSteps } from './goal-steps.js';
import { comparing, measureOf } from './path-compare.js';
import { BEGINS, stepsOf, type PathWindow } from './path-run.js';
import { lookOf, notePath, openPath, pathOn, pathState, viewOf } from './path-state.js';
import { deviceKind, type DeviceKind } from './path-verified.js';
import { pathOf } from './paths.js';

const isPath = (id: string | undefined): id is PathId =>
  (PATH_IDS as readonly (string | undefined)[]).includes(id);

/**
 * The goals of the hub's window: one opened on a device, closed, a step asked for, and where the one on the device the
 * window shows stands, told as it comes to show it and again whenever that changed. Every tick is read from the device and the goal's folder:
 * none is a click. A step asked for is done through the device's window, `windowOf`, one at a time on each device.
 */
export function hubPaths(
  ctx: ServerContext,
  tell: (m: PathTold) => void,
  windowOf: (serial: string) => PathWindow | undefined = () => undefined,
) {
  /** The device whose goal the window shows, and what it was last told of it. */
  let watched: string | undefined;
  let told = '';
  const devices = new Map<string, Device>();
  const kinds = new Map<string, DeviceKind>();

  const deviceOf = (serial: string) => {
    const known = devices.get(serial) ?? ctx.deviceFor(serial);
    devices.set(serial, known);
    return known;
  };

  /** The kind of device a run of what a step names is looked up by: listed once, as it does not change. */
  const kindOn = async (serial: string) => {
    if (kinds.has(serial)) return kinds.get(serial);
    const listed = (await ctx.devices()).find((d) => d.serial === serial);
    const kind = listed && deviceKind(kindOf(listed), deviceOf(serial).platform);
    if (kind) kinds.set(serial, kind);
    return kind;
  };

  const look = (serial: string) => lookOf({ device: deviceOf(serial) });

  /**
   * The app in front, where it is the person's own: what a goal the window opens names none for. It is read by a device
   * of its own, let go of at once: an Android names its apps by its agent, and a connection to that kept while the goal is
   * open would keep the device's one UI automation from Measure While I Test and any other runner. What the goal's ticks
   * are read by asks no agent.
   */
  const front = async (serial: string) => {
    const device = ctx.deviceFor(serial);
    try {
      return await ownInFront(device);
    } finally {
      device.close(true);
    }
  };

  /** A device with no goal open is not asked anything, nor opened: its own window may be on its way; nor one that measures. */
  const stateOf = (serial: string) =>
    pathState(serial, {
      ...(pathOn(serial) && !steps.measures(serial) && { look: look(serial) }),
      measurements: ctx.measurementsDir,
      perfDir: ctx.perfDir,
    });

  const standing = async (serial: string, other?: string): Promise<PathTold> => {
    const s = await stateOf(serial);
    const view = s && viewOf(s, await kindOn(serial), steps.now(serial));
    return { op: 'path', serial, ...(view && { view }), ...(other && { other }) };
  };

  const say = async (serial: string, other?: string) => {
    const m = await standing(serial, other);
    if (serial === watched) told = JSON.stringify(m);
    tell(m);
  };

  /** The goal of that name on the device, where every step it needs is done: asked for again, it is begun anew. */
  const over = async (serial: string, path: PathId) => {
    const was = pathOn(serial);
    const s = was?.path === path ? await stateOf(serial) : undefined;
    return s && viewOf(s).steps.every((st) => st.done || st.optional) ? was : undefined;
  };

  /**
   * A goal opened, or gone on with; the goal open there instead, by its name, where it is another. `perf`: the baselines
   * the last one was held to, which an agent's server may keep in its project.
   */
  const openAs = async (
    m: PathAsk & { path: PathId },
    perf?: string,
    builds?: NonNullable<OpenPath['builds']>,
  ) => {
    const opened = await openPath(
      m.serial,
      {
        path: m.path,
        dir: folderFor(ctx, pathOf(m.path).out),
        ...(perf && { perf }),
        ...(m.app && { app: m.app }),
        ...(m.flow && { flow: resolve(m.flow) }),
        ...(m.measure && { measure: measureOf(m) }),
        ...(builds && { builds }),
      },
      { look: look(m.serial), ...(!m.app && { app: await front(m.serial) }) },
    );
    return 'other' in opened ? opened.other.path : undefined;
  };
  const open = async (m: PathAsk) => {
    const { serial, path } = m;
    if (!isPath(path)) throw new ToolError(`no goal ${String(path)}`, 'INVALID_ARGUMENT');
    const done = await over(serial, path);
    if (done) await steps.close(serial);
    return openAs({ ...m, path }, done?.perf);
  };

  const steps = goalSteps({ stateOf, say, windowOf, isShown: (serial) => serial === watched });
  const compare = comparing({ steps, deviceOf, look, openAs });

  /** The device the window shows now, or none: its goal is told at once, and on each `refresh` where it changed. */
  const watch = (serial: string | undefined) => {
    watched = serial;
    told = '';
    return serial ? say(serial) : Promise.resolve();
  };

  /** A read still out, as a phone's can be slow: the next waits for the one after it. */
  let reading = false;

  /**
   * Whether the goal of that name open there is begun anew, in a folder of its own: one of another app, or measured by
   * something else; a bug whose steps are saved; and a comparison, unless it goes on from a step, as the build that is
   * there now is the old one of the next.
   */
  const anew = async (m: PathAsk, was: { path: PathId; app?: string; measure?: string }) => {
    const others = m.app !== undefined && was.app !== undefined && m.app !== was.app;
    if (was.path === 'check_slowdown')
      return others || !m.step || (m.measure !== undefined && measureOf(m) !== was.measure);
    const s = await stateOf(m.serial);
    return s?.flow?.parsed !== undefined || (others && !s?.recording);
  };

  /**
   * A goal opened by its own button in Tests, and the steps that button promises done, or those from `step` on; pressed
   * again meanwhile, nothing more.
   */
  const begin = async (m: PathAsk) => {
    const { serial, path, step, builds } = m;
    if (!isPath(path)) return;
    if (builds && path === 'check_slowdown') return compare({ ...m, builds });
    return steps.begin(serial, step ? stepsOf(step) : (BEGINS[path] ?? []), async () => {
      const on = pathOn(serial);
      const was = on?.path === path ? on : undefined;
      if (was && (await anew(m, was))) await steps.close(serial);
      const other = await openAs({ ...m, path }, was?.perf);
      // a goal closed meanwhile saw no new build come: the press that measures it says that it is there
      if (!other && step === 'measure-after' && !pathOn(serial)?.steps.install)
        notePath(serial, 'install');
      return { other };
    });
  };

  return {
    watch,

    /** `state`: the window shows this device's goal now, as when the bar went to the other of two. */
    async ask(m: PathAsk) {
      // one closed just now is closed first: the window sends the two together
      if (m.do === 'open')
        return Promise.resolve(steps.ended(m.serial)).then(async () =>
          say(m.serial, await open(m)),
        );
      if (m.do === 'begin') {
        let other: string | undefined;
        // it is said how it stands, whatever came of it
        return begin(m)
          .then((is) => (other = is))
          .finally(() => say(m.serial, other));
      }
      if (m.do === 'state') return watch(m.serial);
      if (m.do === 'stop') steps.stop(m.serial);
      if (m.do === 'close') await steps.close(m.serial);
      if (m.do === 'step') await steps.step(m.serial, m.step ?? '').finally(() => say(m.serial));
      else await say(m.serial);
    },

    /** Where the goal on the device the window shows stands, told only where that changed. */
    async refresh() {
      if (!watched || reading) return;
      reading = true;
      try {
        const m = await standing(watched);
        const now = JSON.stringify(m);
        if (now === told) return;
        told = now;
        tell(m);
      } finally {
        reading = false;
      }
    },
  };
}
