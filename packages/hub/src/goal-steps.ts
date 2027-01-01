import { heldSaid, pause, type PathView } from '@appdyno/core';
import { ToolError } from '@appdyno/ops';
import { PERSON_HINTS } from './measures.js';
import type { PathState } from './path-checks.js';
import {
  MEASURES,
  needless,
  NO_WINDOW,
  runStep,
  StepRefused,
  stepsOf,
  type PathWindow,
  type Run,
} from './path-run.js';
import { stopSaid } from './path-builds.js';
import { closePath, pathOn, viewOf } from './path-state.js';

/** A device chosen as its goal is begun gets its window by then, and is looked for this often. */
const WINDOW_MS = 30_000;
const WINDOW_LOOK_MS = 100;

/**
 * The steps of the goals of the hub's window, done through each device's own window, one at a time on each: which is
 * under way, which would not be done and why, and what they turned on, which goes off with the goal. `isShown`: the
 * window shows that device's goal, and what failed is said there.
 */
export function goalSteps(o: {
  stateOf: (serial: string) => Promise<PathState | undefined>;
  say: (serial: string) => Promise<void>;
  windowOf: (serial: string) => PathWindow | undefined;
  isShown: (serial: string) => boolean;
}) {
  /** The step under way on each device. */
  const doing = new Map<string, string>();
  /** Which of its runs that step is at, where it measures more than once. */
  const running = new Map<string, Run>();
  /** The step that would not be done on each device, until another is asked for. */
  const failed = new Map<string, NonNullable<PathView['failed']>>();
  /** The devices whose person pressed Stop while a step was under way: the steps end there. */
  const stopping = new Set<string>();
  /** The devices whose window a goal's step turned the flight recorder on in, or recorded in: both end with the goal. */
  const flying = new Set<string>();
  const recorded = new Set<string>();
  /** Each goal's end under way: what one turns off is off before the next one's goes on. */
  const closing = new Map<string, Promise<unknown>>();

  /** Its folder stays with what was recorded for it, and what its steps turned on goes off with it. */
  const end = async (serial: string) => {
    const w = o.windowOf(serial);
    const [records, flies] = [recorded.delete(serial) && w?.recording(), flying.delete(serial)];
    failed.delete(serial);
    // saved while the goal is still there: it goes into its folder
    if (records) await w?.record().catch(() => undefined);
    closePath(serial);
    if (flies) await w?.end();
  };
  const close = (serial: string) => {
    const ended = Promise.resolve(closing.get(serial)).then(() => end(serial));
    const settled = ended.catch(() => undefined);
    closing.set(serial, settled);
    void settled.then(() => closing.get(serial) === settled && closing.delete(serial));
    return ended;
  };

  /** The device's window, waited for where it was chosen a moment ago. */
  const windowSoon = async (serial: string) => {
    const end = Date.now() + WINDOW_MS;
    for (;;) {
      const w = o.windowOf(serial);
      if (w || stopping.has(serial)) return w;
      if (Date.now() >= end) throw new StepRefused(NO_WINDOW);
      await pause(WINDOW_LOOK_MS);
    }
  };

  /**
   * Steps of the goal on a device, one after the other, each said as it begins, and none that is needless by then. One
   * that would not be done ends them, and stays said beside the goal; so does the goal's own end.
   */
  const through = async (
    serial: string,
    ids: readonly string[],
    windowFor: (serial: string) => PathWindow | undefined | Promise<PathWindow | undefined>,
  ) => {
    const began = pathOn(serial)?.began;
    /** Its person ended it at this step: said beside the goal, with the build that is on the device then. */
    const stopped = (id: string) => {
      const on = pathOn(serial);
      if (on?.began === began && on)
        failed.set(serial, { step: id, said: stopSaid(on), stopped: true });
    };
    for (const id of ids) {
      const s = await o.stateOf(serial);
      if (!s || s.open.began !== began) return;
      if (ids.length > 1 && needless(id, s)) continue;
      if (stopping.has(serial)) {
        stopped(id);
        return;
      }
      doing.set(serial, id);
      await o.say(serial);
      try {
        const w = await windowFor(serial);
        if (!w || stopping.has(serial)) {
          stopped(id);
          return;
        }
        await runStep(serial, id, s, w, (run) => {
          running.set(serial, run);
          void o.say(serial).catch(() => undefined);
        });
      } catch (e) {
        if (stopping.has(serial) && e instanceof StepRefused) {
          stopped(id);
          return;
        }
        // a page a crash kept by itself is there, though none can be written of an app that is gone
        const s = id === 'happened' ? await o.stateOf(serial) : undefined;
        if (s && viewOf(s).steps.find((st) => st.id === id)?.done) continue;
        if (pathOn(serial)?.began !== began) return;
        if (!(e instanceof StepRefused)) throw e;
        const what = e.theirs ? e.fix : e.fix && PERSON_HINTS.get(e.fix);
        const said = heldSaid(e.said.split('\n')[0] ?? '');
        failed.set(serial, { step: id, said, ...(what && { fix: what }) });
        // beside the goal the window shows, it is said there
        if (o.isShown(serial)) return;
        throw e;
      } finally {
        running.delete(serial);
      }
      if (id === 'keep') flying.add(serial);
      if (id === 'record') recorded.add(serial);
    }
  };

  /** A step the window's button asked for, done there; one at a time on a device, which the window is told of. */
  const step = async (serial: string, id: string) => {
    const under = doing.get(serial);
    if (under) throw new ToolError(`${under} is under way on ${serial}`, 'INVALID_ARGUMENT');
    // before anything is awaited: a second click finds this one under way
    doing.set(serial, id);
    failed.delete(serial);
    try {
      await through(serial, stepsOf(id), (of) => {
        const w = o.windowOf(of);
        if (!w) throw new ToolError(`${of} has no window in the hub to do it in`, 'NOT_FOUND');
        return w;
      });
    } finally {
      doing.delete(serial);
      stopping.delete(serial);
    }
  };

  return {
    step,
    close,
    /** What is under way there ends: a measure at once, an install once it is over, and nothing after it begins. */
    stop(serial: string) {
      if (!doing.has(serial)) return;
      stopping.add(serial);
      o.windowOf(serial)?.stop();
    },
    /** The end of the goal closed last there, where it is still under way. */
    ended: (serial: string) => closing.get(serial),

    /** What the window is told beside the goal's ticks. */
    now(serial: string): Pick<PathView, 'doing' | 'run' | 'failed' | 'stopping'> {
      const [under, run, not] = [doing.get(serial), running.get(serial), failed.get(serial)];
      return {
        ...(under && { doing: under }),
        ...(run && { run }),
        ...(not && { failed: not }),
        ...(under && stopping.has(serial) && { stopping: true }),
      };
    },
    /** A step that measures is under way there: a look at the device would be in its numbers. */
    measures: (serial: string) => MEASURES.has(doing.get(serial) ?? ''),

    /**
     * The steps a goal begins with, or those `open` says once it opened it: nothing more where one is under way there, nor
     * where another goal stands open, whose name comes back.
     */
    async begin(
      serial: string,
      ids: readonly string[],
      open: () => Promise<{ other?: string | undefined; ids?: readonly string[] }>,
    ) {
      if (doing.has(serial)) return undefined;
      if (ids[0]) doing.set(serial, ids[0]);
      try {
        await closing.get(serial);
        failed.delete(serial);
        const opened = await open();
        if (!opened.other) await through(serial, opened.ids ?? ids, windowSoon);
        return opened.other;
      } finally {
        doing.delete(serial);
        stopping.delete(serial);
      }
    },
  };
}
