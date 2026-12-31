import { AT_THROW, pause, type DebugStacks, type DebugStop, type Debugger } from '@appdyno/core';
import { z } from 'zod';
import { ToolError } from '../tool.js';
import {
  breaksLine,
  lookLines,
  stacksText,
  stopLine,
  stopLines,
  stopWords,
  variableLine,
} from './words.js';
import { hintSaid } from '../listed.js';

/** Between two looks at a main thread in the app's own code, which tell one held from one at work. */
const LATER_MS = 300;
/** A client ends a call at 60 s. */
const WAIT_S = { given: 20, most: 50 };

/** What a debugger is asked, by this process or over the socket of the one that holds it. */
export const Ask = z.object({
  action: z
    .enum([
      'stacks',
      'break',
      'clear',
      'wait',
      'variables',
      'evaluate',
      'over',
      'into',
      'out',
      'continue',
      'detach',
    ])
    .describe('over, into, out: step'),
  at: z
    .string()
    .max(300)
    .optional()
    .describe('break: Cart.swift:31, a function, or throw; clear: that one, none: all'),
  when: z.string().max(1_000).optional().describe('break: a condition'),
  hits: z.number().int().min(1).optional().describe('break: from this time on'),
  expression: z
    .string()
    .max(2_000)
    .optional()
    .describe("evaluate: code in the app's language, as items.count"),
  frame: z.number().int().min(0).optional().describe('variables, evaluate: its # in the stack'),
  seconds: z
    .number()
    .min(1)
    .max(WAIT_S.most)
    .optional()
    .describe(`wait: at most, 1 to ${WAIT_S.most}, default ${WAIT_S.given}`),
});
export type Ask = z.infer<typeof Ask>;

/** Where the app stands: none while it runs. */
const Stopped = z.object({
  at: z.string(),
  frame: z.string().optional(),
  line: z.string().optional(),
});

/** What it answers: what was done or found in a line, and the lines under it. */
export const Told = z.object({
  done: z.string(),
  lines: z.array(z.string()),
  stopped: Stopped.optional(),
  breakpoints: z.array(z.string()).optional(),
});
export type Told = z.infer<typeof Told>;

const lacks = (action: string, what: string) =>
  new ToolError(`${hintSaid('debug_app')} ${action} needs ${what}`, 'INVALID_ARGUMENT');

/** What an ask lacks, refused before a debugger is put on an app for it. */
export function checkAsk({ action, at, expression }: Ask) {
  if (action === 'break' && !at)
    throw lacks(action, `at: Cart.swift:31, a function's name, or ${AT_THROW}`);
  if (action === 'evaluate' && !expression) throw lacks(action, 'expression');
}

const stoppedOf = (stop: DebugStop): z.infer<typeof Stopped> => {
  const f = stop.frames.find((x) => x.own && x.line !== undefined) ?? stop.frames[0];
  return {
    at: stopWords(stop),
    ...(f && { frame: f.name }),
    ...(f?.file && { line: `${f.file}:${f.line ?? '?'}` }),
  };
};

const told = (debug: Debugger, done: string, lines: string[] = []): Told => ({
  done,
  lines,
  ...(debug.stop && { stopped: stoppedOf(debug.stop) }),
  ...(debug.breakpoints.length > 0 && { breakpoints: debug.breakpoints.map((b) => b.at) }),
});

/** The app at its stop, told whole: its stack, and the values there or why they could not be read. */
async function atStop(debug: Debugger, stop: DebugStop) {
  const look = await debug.look().catch((e: unknown) => (e as Error).message);
  return told(debug, stopLine(debug.app, stop), stopLines(stop, look));
}

/** With whether the main thread is at the same line of the app's own a moment on, where it is in the app's code. */
async function stillThere(debug: Debugger, was: DebugStacks): Promise<DebugStacks> {
  const mine = ({ threads }: DebugStacks) =>
    threads[0]?.frames.find((f) => f.own && f.line !== undefined);
  const before = mine(was);
  if (!before || debug.stop) return was;
  await pause(LATER_MS);
  const now = mine(await debug.stacks());
  const there = now?.name === before.name && now.line === before.line;
  return { ...was, held: { seconds: LATER_MS / 1_000, share: there ? 1 : 0 } };
}

/** Does what the debugger is asked, and says it. */
export async function work(debug: Debugger, ask: Ask): Promise<Told> {
  const { app } = debug;
  checkAsk(ask);
  switch (ask.action) {
    case 'stacks': {
      const { done, lines } = stacksText(app, await stillThere(debug, await debug.stacks()));
      return told(debug, done, lines);
    }
    case 'break': {
      const { at = '', when, hits } = ask;
      const b = await debug.breakAt({ at, when, hits });
      // a line with nothing to stop at is met on the next that has
      const moved = b.line === undefined || at.endsWith(`:${b.line}`) ? '' : `, line ${b.line}`;
      return told(debug, `${app}: stops at ${at}${moved}`, [
        `${breaksLine(debug.breakpoints)}; drive the app to it: the call that meets it answers with the stop, or ${hintSaid('debug_app wait')} does`,
      ]);
    }
    case 'clear':
      await debug.clear(ask.at);
      return told(debug, `${app}: ${breaksLine(debug.breakpoints)}`);
    case 'wait': {
      const most = ask.seconds ?? WAIT_S.given;
      const stop = await debug.waitStop(most * 1_000);
      if (stop) return atStop(debug, stop);
      // an end while it waited is said as one, by the refusal any ask now gets
      if (debug.over) await debug.stacks();
      return told(debug, `${app} runs: no stop in ${most} s`, [breaksLine(debug.breakpoints)]);
    }
    case 'variables': {
      const [first = '', ...lines] = lookLines(await debug.look(ask.frame));
      return told(debug, first, lines);
    }
    case 'evaluate': {
      const { expression = '', frame } = ask;
      return told(
        debug,
        variableLine({ name: expression, ...(await debug.evaluate(expression, frame)) }),
      );
    }
    case 'over':
    case 'into':
    case 'out': {
      const stop = await debug.step(ask.action);
      if (stop) return atStop(debug, stop);
      return told(debug, `${app} runs: the step has not ended yet`, [
        hintSaid('debug_app wait tells its end, stacks where it is'),
      ]);
    }
    case 'continue': {
      const { letGo } = await debug.go();
      return told(
        debug,
        letGo
          ? `${app} goes on to its crash, with no debugger: ${hintSaid('read_logs with source crashes')} has the report`
          : `${app} runs on`,
      );
    }
    case 'detach':
      await debug.detach();
      return told(debug, `the debugger let ${app} go: it runs on`);
  }
}
