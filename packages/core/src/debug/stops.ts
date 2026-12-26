import type { DebugFrame } from './frames.js';
import type { DebugStop, DebugTarget } from './types.js';

/** What the protocol's `stopped` event holds. */
export type StopBody = {
  reason?: string;
  description?: string;
  threadId?: number;
  hitBreakpointIds?: number[];
};

/** A stop asked for, by a pause or by the attach, and none of the app's own. */
export const isPause = (b: StopBody) =>
  b.reason === 'pause' || /\bSIGSTOP\b/.test(b.description ?? '');

/** What a stop's words end in where the debugger says that it could not evaluate its condition, and then why. */
export function unreadBy(before: string, { output = '' }: { output?: string }) {
  if (output.startsWith('error: stopped due to an error evaluating condition'))
    return ', as its condition could not be evaluated';
  const why = before && /^error: (?:<[^>]*>:\d+:\d+: )?(.+)/.exec(output)?.[1];
  return why && !before.includes(': ') ? `${before}: ${why}` : before;
}

/** The languages an adapter names a throw by, and its filter for each. */
const THROWN: readonly [RegExp, string][] = [
  [/^Swift/i, 'swift_throw'],
  [/^Objective-C/i, 'objc_throw'],
  [/^C\+\+/i, 'cpp_throw'],
];

/**
 * What the app stopped at, by its event and its stack: none for a throw far from its own code, which a system's own
 * code catches. `hit` are the breakpoints met, by their words, and `words` asks what was thrown.
 */
export async function stopOf(
  b: StopBody,
  frames: DebugFrame[],
  hit: readonly string[],
  throws: DebugTarget['throws'],
  words: () => Promise<string | undefined>,
): Promise<DebugStop | undefined> {
  const what = b.description ?? b.reason ?? 'it stopped';
  const at = { thread: b.threadId ?? 1, frames, since: Date.now() };
  if (b.reason === 'step') return { why: 'step', what: 'a step', ...at };
  if (hit.length > 0) return { why: 'breakpoint', what: `breakpoint ${hit.join(', ')}`, ...at };
  if (!/\bThrow\b/i.test(what)) {
    const [, kind = what, said] = /^(Fatal error): ([^]+)$/.exec(what) ?? [];
    return { why: 'fatal', what: kind, ...(said && { said }), ...at };
  }
  const filter = THROWN.find(([language]) => language.test(what))?.[1];
  // the first frame is the runtime's own call that throws
  if (!frames.slice(1, 1 + (filter ? (throws[filter] ?? 1) : 1)).some((f) => f.own))
    return undefined;
  const said = /"[\s\S]*"/.exec((await words()) ?? '')?.[0];
  return { why: 'throw', what, ...(said && { said }), ...at };
}
