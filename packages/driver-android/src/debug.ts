import { pause, type DebugSource, type DebugStacks } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { StackReader } from './jdwp-stacks.js';
import { debuggable, debuggerOf, type OpenJdwp, type Sh } from './view-placing.js';

/** The main thread is looked at five times in a second: one in the same call each time is held. */
const LOOKS = 5;
const LOOK_MS = 250;
/** A VM that has not answered by then is let go, which lets its threads run on. */
const MOST_MS = 20_000;

type Reach = {
  sh: Sh;
  open: OpenJdwp;
  pidOf: (app: string) => Promise<string | undefined>;
  lookMs?: number;
};

/** What the threads are in, and for how much of a second the main one was in the app's call it is in. */
async function stacksOf(reader: StackReader, lookMs: number): Promise<DebugStacks> {
  const read = await reader.threads();
  const threads = await Promise.all(read.map((t, i) => reader.thread(t, i)));
  const [main] = read;
  const at = threads[0]?.frames.findIndex((f) => f.own && f.line !== undefined) ?? -1;
  const mine = main?.calls[at];
  if (!main || !mine) return { threads };
  let there = 1;
  for (let look = 1; look < LOOKS; look++) {
    await pause(lookMs);
    const calls = await reader.callsNow(main.id);
    if (calls.some((c) => c.type === mine.type && c.method === mine.method)) there++;
  }
  return { threads, held: { seconds: 1, share: there / LOOKS } };
}

/**
 * An Android app's stacks, by the debugger connection every debuggable build has (JDWP): Java's and Kotlin's calls, and
 * no native code's. Breakpoints over it are not built yet, and are refused in those words.
 */
export const androidDebug = ({ sh, open, pidOf, lookMs = LOOK_MS }: Reach): DebugSource => ({
  open: () =>
    Promise.reject(
      new DeviceError(
        'UNSUPPORTED',
        'breakpoints, values and steps are for iOS alone as yet',
        'its stacks say what each thread does now, and its crash reports where it died',
      ),
    ),
  async stacks(app) {
    const pid = await pidOf(app);
    if (!pid)
      throw new DeviceError(
        'APP_NOT_RUNNING',
        `${app} is not running`,
        'launch it, then ask again',
      );
    if (!(await debuggable(sh, app)))
      throw new DeviceError(
        'UNSUPPORTED',
        `${app} may not be debugged`,
        'only an app built for debugging may: install its debug build',
      );
    const j = await debuggerOf(open, Number(pid), app);
    const timer = setTimeout(() => j.close(), MOST_MS);
    try {
      await j.idSizes();
      return await stacksOf(new StackReader(j), lookMs);
    } finally {
      clearTimeout(timer);
      // which lets every thread run on that it held
      await j.dispose();
    }
  },
});
