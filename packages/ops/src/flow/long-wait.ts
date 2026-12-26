import { reportProgress, throwIfCancelled } from '@appdyno/core';
import type { FlowStep } from '@appdyno/flows';
import { MAX_WAIT_MS } from '../step-schemas.js';
import { ToolError } from '../tool.js';

/** The least a wait asks of a tool, which takes no shorter one. */
const LEAST_MS = 300;

/** A check's wait as its tool takes it: a longer one is asked again by `overWholeWait`. */
export const atMost = (ms: number) => Math.min(ms, MAX_WAIT_MS);

/**
 * A step's check over the whole time its line gives: a tool waits `MAX_WAIT_MS` and no longer, as a client gives up a
 * call that says nothing, where a sync or an upload takes minutes. It is asked again until it holds or the time is over.
 */
export async function overWholeWait<T>(
  st: FlowStep,
  args: Record<string, unknown>,
  ask: (args: Record<string, unknown>) => Promise<T>,
): Promise<T> {
  const whole = st.args.timeoutMs;
  if ((st.action !== 'wait_for' && st.action !== 'assert') || typeof whole !== 'number')
    return ask(args);
  const until = Date.now() + whole;
  for (let left = whole; ; left = until - Date.now()) {
    const timeoutMs = left === whole ? atMost(whole) : Math.max(LEAST_MS, atMost(left));
    try {
      return await ask({ ...args, timeoutMs });
    } catch (e) {
      if (!(e instanceof ToolError) || e.code !== 'CHECK_FAILED') throw e;
      if (Date.now() >= until) {
        // the last look's own time is no answer to how long the step waited
        e.message = e.message.replace(` after ${timeoutMs} ms`, ` after ${whole} ms`);
        throw e;
      }
    }
    throwIfCancelled('run_flow');
    reportProgress(`${st.action}: ${Math.round((whole - (until - Date.now())) / 1_000)} s`);
  }
}
