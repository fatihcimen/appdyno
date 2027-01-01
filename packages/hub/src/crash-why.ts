import type { CrashReport, Device } from '@appdyno/core';
import { shapedLine } from './window-logs.js';

/** A reason that says how the system took the app down and no more: a simulator's signal, Android's kind of exit. */
const SYSTEM_ALONE = /^(?:EXC_[^,]*|APP CRASH\([A-Z ]+\))$/;
/** What was thrown, or the signal of a native crash, as a stack's first line has it. */
const THROWN = /^(?:[\w.$]+(?:Exception|Error)\b|signal \d).*/;
const SAYS_WHY = /fatal error|uncaught exception/i;
/** Where Swift stopped, which its log has before what went wrong. */
const WHERE_FIRST = /^(\S+\.swift:\d+): (.+)$/;
/** How many lines are read for it, and how near the crash one is of it. */
const WHY_LINES = 60;
const NEAR_MS = 2_000;

/**
 * Why an app crashed, in its own words where its report's reason has the system's alone: what its stack begins with,
 * else the last line of its log that says why, by the process that ended where that is known.
 */
export async function crashWhy(
  device: Device,
  app: string,
  { reason, detail = '', at }: Pick<CrashReport, 'reason' | 'detail'> & { at: number },
  pid?: string,
) {
  if (!SYSTEM_ALONE.test(reason)) return reason;
  const thrown = THROWN.exec(detail)?.[0];
  if (thrown) return thrown;
  const { lines, marks } = await device
    .logs({
      app,
      since: at - NEAR_MS,
      level: 'info',
      maxLines: WHY_LINES,
      timed: true,
      ...(pid && { pid }),
    })
    .catch(() => ({ lines: [], marks: [] }));
  const near = lines.filter((_, i) => Math.abs((marks?.[i]?.at ?? at) - at) <= NEAR_MS);
  // the library or the tag it was written under says nothing of why
  const said = near.map((l) => shapedLine(l).text.replace(/^(?:\(\S+\)|AndroidRuntime:)\s+/, ''));
  const why = said.findLast((l) => SAYS_WHY.test(l) || THROWN.test(l)) ?? reason;
  return why.replace(WHERE_FIRST, '$2 ($1)');
}
