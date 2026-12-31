import { cutAt, pause, reportProgress, throwIfCancelled, type ActOptions } from '@appdyno/core';
import { z } from 'zod';
import { SETTLE, type Answers, type ReadMode } from './answers.js';
import {
  aimedApp,
  AppDied,
  appDeath,
  asStepBegan,
  diedHint,
  diedLine,
  diedRefusal,
  diedUnder,
  pidBefore,
  pidInAnswer,
} from './app-death.js';
import type { ServerContext } from './context.js';
import { stepOf } from './flow/aim.js';
import { activeRecording, addSteps } from './flow/shared.js';
import { afterSteps } from './after-steps.js';
import { shownByWaits } from './between.js';
import { selectorOf } from './checks.js';
import { renamedHint } from './renamed.js';
import { whenBack } from './conditions-change.js';
import { ActionOut, DoneOut } from './schemas.js';
import type { Done } from './step-call.js';
import { LOOKS_ONLY, MAX_WAIT_MS, Read, showSelector, Step } from './step-schemas.js';
import { hintWithScreen, type Steps } from './steps.js';
import { pastPerson } from './mirror/takeover.js';
import { NO_DEVICE, NOT_A_STEP } from './tool-kinds.js';
import {
  beyond,
  argumentsHint,
  CHANGE_HINT,
  defineOp,
  DESTRUCTIVE,
  inSelector,
  READ,
  refusedAction,
  reply,
  ToolError,
  type Block,
  type Op,
  type ToolResult,
} from './tool.js';

// 30 took 13 s on an emulator and 21 s on a simulator at load 12, and up to 56 s on a loaded Mac, near a client's usual 60 s: each step says its progress
const MAX_STEPS = 30;

/**
 * One step, whole before anything acts: the touch or check a tool's call is, or another tool's call; on the device it
 * names, or the call's.
 */
type Planned = (
  | { tool: string; st: Step; read?: ReadMode; op?: undefined }
  | { tool: string; op: Op; args: Record<string, unknown>; st?: undefined; ownRead: boolean }
) & { device?: string | undefined };

const answerText = (r: ToolResult) =>
  r.blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');

/** Whether an answer shows the screen: its list, all or what changed, or its picture. */
const showsScreen = ({ data, blocks }: ToolResult) =>
  (typeof data.screen === 'string' && data.screen !== 'none') ||
  typeof data.elements === 'number' ||
  blocks.some((b) => b.type === 'image');

/** A step's answer, with when what it changed goes back said once a call, by the first step that changed one. */
const backOnce = (said: string, before: string[], back: string) =>
  before.some((l) => l.includes(back)) ? said.replace(`; ${back}`, '') : said;

/** What a tap on an icon of the home screen adds to its answer, once a call. */
const LAUNCH_HINT =
  'launch_app opens an app more steadily than its icon: it waits for the app in front, and settles';

/** What a step names its element by, as its refusal says it: a ref, or a selector. */
const targetOf = (st: Step | undefined) =>
  st && 'ref' in st && st.ref
    ? st.ref
    : st && 'selector' in st && st.selector
      ? showSelector(selectorOf(st.selector) ?? {})
      : undefined;

/** Whether a step looks at the screen, so that the step before it must have settled. */
const readsScreen = (st: Step | undefined) =>
  !!st &&
  (st.action === 'wait_for' ||
    st.action === 'assert' ||
    st.action === 'scroll_to' ||
    ('ref' in st && !!st.ref) ||
    ('selector' in st && !!st.selector));

/** How a touch whose screen nobody reads is made: settled for the next one, unless it `stays` on its screen. */
const unread = (stays: boolean, before: string | undefined, pidOf: string | undefined) =>
  ({
    settle: stays ? false : SETTLE,
    read: 'none',
    ...(!stays && before !== undefined && { before }),
    ...(pidOf && { pidOf }),
  }) satisfies ActOptions;

/** Where a client's call keeps its arguments, which a step gives beside its tool. */
const NESTED = ['args', 'arguments', 'params', 'parameters', 'input'];

/**
 * A step that only lets time pass, as a video plays before the next step reads it: no tool, so the catalog lists nothing
 * for it, and a recording keeps it as a flow's `wait`.
 */
const waitStep = (ctx: ServerContext) =>
  defineOp({
    name: 'wait',
    title: 'Wait',
    description: 'Waits ms, with no condition.',
    input: z.object({ ms: z.number().int().min(1).max(MAX_WAIT_MS) }).strict(),
    output: DoneOut,
    annotations: READ,
    run: async ({ ms }) => {
      await pause(ms);
      const r = activeRecording(ctx, ctx.selected);
      if (r) addSteps(r, stepOf('wait', {}, { ms }));
      return reply(`waited ${ms} ms`, { done: `waited ${ms} ms` });
    },
  });

/** One step of a call, checked whole before anything acts. */
function planned(
  tools: () => Record<string, Op>,
  x: { tool: string } & Record<string, unknown>,
  i: number,
  wait: Op,
): Planned {
  const { tool, ...args } = x;
  const { read: _, ...shown } = x;
  const op = tool === wait.name ? wait : tools()[tool];
  const fail = (why: string, hint?: string) =>
    new ToolError(`step ${i + 1}: ${why}`, 'INVALID_ARGUMENT', hint);
  // said, or a client looks for what the steps before it did
  if (!op || NOT_A_STEP.has(tool)) throw fail(`no step ${tool}`, renamedHint(tool) ?? CHANGE_HINT);
  const p = op.input.safeParse(args);
  // a step written as a call is, its arguments under a key of their own
  const nested = Object.entries(args).find(
    ([k, v]) => NESTED.includes(k) && typeof v === 'object' && v !== null && !Array.isArray(v),
  );
  if (!p.success && nested && Object.keys(args).length === 1)
    throw fail(
      `a step is { tool, ...arguments }, its arguments beside tool, not under ${nested[0]}`,
      `as ${cutAt(JSON.stringify({ tool, ...(nested[1] as object) }), 120)}`,
    );
  if (!p.success)
    throw fail(
      z.prettifyError(p.error),
      // a selector's words at the top: shown where they go
      inSelector(op.input, shown, p.error.issues) ?? argumentsHint(p.error.issues, op, args),
    );
  const ownRead = 'read' in args;
  const { read, device, ...touch } = p.data as { read?: ReadMode; device?: string } & Record<
    string,
    unknown
  >;
  // use_device's own device is the one it selects or holds, no device it runs on
  const on = NO_DEVICE.has(tool) ? undefined : device;
  let st: Step | undefined;
  try {
    st = op.step?.(touch);
  } catch (e) {
    if (!(e instanceof ToolError)) throw e;
    throw fail(e.message, e.hint);
  }
  return st
    ? { tool, st, device: on, ...(ownRead && read && { read }) }
    : { tool, op, args: p.data, ownRead, device: on };
}

/**
 * Where each step runs, by serial where it is known, and how its line names it: by its name, where the steps are on more
 * than one device. A device a step names is held, connected, or held by a use_device step before it; else the call is
 * refused before anything acts. A connected one is held before the first step, as a tool's device is at its first use.
 */
async function devicesOf(ctx: ServerContext, plan: Planned[], first: string) {
  const { holdings } = ctx;
  const given = new Set<string>();
  const atStep = (i: number) => (e: unknown) => {
    if (!(e instanceof ToolError)) throw e;
    throw new ToolError(`step ${i + 1}: ${e.message}`, e.code, e.hint, false);
  };
  /** Each device the steps name, by the first step that names it, but those a use_device step holds. */
  const reached = new Map<string, number>();
  const keys: string[] = [];
  for (const [i, p] of plan.entries()) {
    let key = first;
    if (p.device !== undefined && given.has(p.device))
      key = holdings.heldSerial(p.device) ?? p.device;
    else if (p.device !== undefined) {
      key = await holdings.reach(p.device).catch(atStep(i));
      if (!reached.has(key)) reached.set(key, i);
    }
    keys.push(key);
    if (p.op && p.tool === 'use_device')
      for (const v of [p.args.device, p.args.as]) if (typeof v === 'string') given.add(v);
  }
  for (const [serial, i] of reached) await holdings.holdOn(serial).catch(atStep(i));
  const key = (i: number) => keys[i] ?? first;
  const several = new Set(keys).size > 1;
  /** Its device, where the steps are on more than one: `before`, its name and `after`. */
  const on = (i: number, before: string, after: string) =>
    several ? `${before}${holdings.nameOf(key(i)) ?? key(i)}${after}` : '';
  return {
    /** No later step runs on this step's device: its screen is read after it, as the last step's is. */
    lastOn: (i: number) => keys.lastIndexOf(key(i)) === i,
    line: (i: number, said: string) => `${i + 1}. ${on(i, '', ': ')}${said}`,
    /** The step a call ended at, which its answer begins with: its code is read as of the first step named. */
    ended: (i: number, tool: string, said: string) => {
      const after = keys.length - i - 1;
      return `step ${i + 1} of ${keys.length}, ${tool}${on(i, ' on ', '')}${after > 0 ? ` (${after} after it not run)` : ''}: ${said}`;
    },
  };
}

/** What run_steps takes: each step a tool's call, by its name. */
const StepsIn = z
  .object({
    steps: z
      .array(
        z
          .object({ tool: z.string({ error: "a tool's name, as tap_screen or type_text" }) })
          .loose(),
      )
      .min(1)
      .max(MAX_STEPS),
    read: Read,
  })
  .strict();

/** Several actions in one call, each a touch of the screen or another tool. */
export function stepsOp(
  ctx: ServerContext,
  { act, summary, left, clean, cleanLog }: Answers,
  { step }: Steps,
  tools: () => Record<string, Op>,
) {
  const wait = waitStep(ctx);
  return defineOp({
    name: 'run_steps',
    title: 'Run steps',
    description: `Run several known actions in one call, at most ${MAX_STEPS}, where no answer is needed to choose the next. A test to keep: run_flow. All are checked before the first acts; the first failure stops the rest, what ran stands. Returns each step's answer and the screen after the last.`,
    words: {
      steps:
        'each { tool, ...its arguments }, as { tool: tap_screen, selector: { text: OK } }, or { tool: wait, ms }; not run_steps or run_flow',
    },
    input: StepsIn,
    output: ActionOut,
    // as far as the tools it runs reach
    annotations: beyond(DESTRUCTIVE),
    run: async ({ steps: raw, read }) => {
      const { holdings } = ctx;
      const plan = raw.map((x, i) => planned(tools, x, i, wait));
      let s = await ctx.session();
      const on = await devicesOf(ctx, plan, s.device.serial);
      const done: string[] = [];
      const images: Block[] = [];
      let ending: ToolResult<ActionOut> | undefined;
      /** What was in front after the last step, where it was told. */
      let front: string | undefined;
      const inFront = () => s.device.foreground().catch(() => undefined);
      /** When the step before this one began: a crash a step failed for came in it, or in this one. */
      let since = Date.now();
      let began = since;
      /** What was last known in front, through the steps that read nothing. */
      let seen = s.fresh?.foreground;
      const waits = shownByWaits(clean);
      let hinted = false;
      /** The devices a step touched since a step last showed their screen. */
      const unseen = new Set<string>();
      /** A step's answer, with what a tap on an icon of the home screen says once. */
      const told = (st: Step, said: string, fg: string | undefined) => {
        const home = st.action === 'tap' && !!fg && !!s.device.platformScreen.homeScreen?.(fg);
        if (!home || hinted) return said;
        hinted = true;
        return `${said}; ${LAUNCH_HINT}`;
      };
      for (const [i, p] of plan.entries()) {
        const last = on.lastOn(i);
        const name = p.tool;
        // each step on its device: what was in front is that device's
        const next = await (
          p.device === undefined ? ctx.session() : holdings.onDevice(p.device, () => ctx.session())
        ).catch((e: unknown) => {
          if (!(e instanceof ToolError)) throw e;
          const { said, stood, dispatched } = afterSteps(e.message, false, plan.slice(0, i));
          throw new ToolError(
            [on.ended(i, name, said), ...stood, ...done].join('\n'),
            e.code,
            e.hint,
            dispatched,
          );
        });
        if (next !== s) [s, front, seen] = [next, undefined, undefined];
        seen = front ?? s.fresh?.foreground ?? seen;
        const was = asStepBegan(s, seen);
        [since, began] = [began, Date.now()];
        try {
          throwIfCancelled('run_steps');
          reportProgress(`step ${i + 1} of ${plan.length}: ${name}`);
          await pastPerson(ctx, s.device.serial);
          if (p.op) {
            // an image asked for at a step is that step's evidence, even of a screen that has not changed
            if (name === 'take_screenshot') s.pictured();
            // a tool's screen is read as a touch's is: where its step says, or at the last as the call says
            const takesRead = 'read' in p.op.input.shape;
            const reads = takesRead && !p.ownRead;
            const r = await p.op.handler(
              reads ? { ...p.args, read: last ? read : 'none' } : p.args,
            );
            done.push(on.line(i, backOnce(answerText(r), done, whenBack(s))));
            images.push(...r.blocks.filter((b) => b.type === 'image'));
            front = (r.data as Partial<ActionOut>).foreground;
            // a screen's tool read with none leaves it unseen: a last step that shows none, as a check, then reads it
            if (showsScreen(r)) unseen.delete(s.device.serial);
            else if (takesRead) unseen.add(s.device.serial);
            if (last && !takesRead && read !== 'none' && unseen.has(s.device.serial)) {
              const screen = await s.read().catch(() => undefined);
              if (screen) done.push(left(s, screen, read));
              front = screen?.foreground;
            }
            if (last) unseen.delete(s.device.serial);
            continue;
          }
          const st = p.st;
          // a refusal here, not at the op's end: the catch below says which step it was
          const attempt = (o: ActOptions) => step(s, st, o, true).catch(refusedAction);
          const reads = p.read ?? (last ? read : undefined);
          if (!reads) {
            // only typing stays on its screen: a key after a tap that opened one must reach it, not the transition
            const stays = st.action === 'type_text' && !st.submit && !readsScreen(plan[i + 1]?.st);
            // a death is told only of an app that was in front; none watched: the one in front as the step began
            const fg = front ?? (await inFront());
            const app = s.watchedApp ?? fg;
            const up = app !== undefined && fg === app;
            const pidOf = up && s.device.appPid ? app : undefined;
            const pid = up ? await pidBefore(s, app) : undefined;
            const started = Date.now();
            const x = await attempt(unread(stays, s.fresh?.hash, pidOf));
            const aimed = aimedApp(s);
            s.acted();
            const looks = s.watchedApp ? up : aimed !== undefined;
            front = looks ? await inFront() : undefined;
            const appDied = looks
              ? await appDeath(
                  s,
                  aimed,
                  front,
                  aimed === app ? pid : undefined,
                  started,
                  clean,
                  true,
                  aimed === app ? pidInAnswer(pidOf, x.r) : undefined,
                )
              : undefined;
            if (appDied && aimed)
              throw await diedRefusal(s, aimed, x.done, appDied, {
                wasPid: aimed === app ? pid : undefined,
                since: started,
                clean,
                cleanLog,
              });
            if (x.screen && st.action === 'wait_for' && !st.gone)
              waits.passed(s.device.serial, targetOf(st), i + 1, x.screen);
            done.push(on.line(i, told(st, x.done, fg)));
            if (!LOOKS_ONLY.has(st.action)) unseen.add(s.device.serial);
            continue;
          }
          // what the step did, as its answer is made of it
          let did: Done | undefined;
          const fg = front ?? seen;
          const r = await act(
            s,
            reads,
            async (o) => (did = await attempt(o)).r,
            () => did?.done ?? '',
            // a step that only looked, or found what it scrolled to, is no action whose change is to be seen
            () => LOOKS_ONLY.has(st.action) || did?.found === true,
            (x) => did?.back?.(x) ?? true,
            () => did?.at,
            () => did?.seen === true,
          );
          const found = did?.screen;
          if (found && st.action === 'wait_for' && !st.gone)
            waits.passed(s.device.serial, targetOf(st), i + 1, found);
          done.push(on.line(i, told(st, answerText(r), fg)));
          unseen.delete(s.device.serial);
          if (i === plan.length - 1) ending = r;
          front = r.data.foreground;
        } catch (e) {
          if (!(e instanceof ToolError)) throw e;
          const screen = await s.read().catch(() => undefined);
          // as the failing step asked to read, where it said, else as the call did
          const asked = (p.st ? p.read : p.ownRead && (p.args.read as ReadMode)) || read;
          const shown = asked === 'none' ? undefined : screen;
          const own = e instanceof AppDied;
          const appDied = own
            ? undefined
            : await diedUnder(s, was.app, screen?.foreground, was.pid, since, clean, was.up);
          const between = waits.since(s.device.serial, targetOf(p.st), i + 1, e.code, screen);
          const { said, stood, dispatched } = afterSteps(e.message, e.dispatched, plan.slice(0, i));
          throw new ToolError(
            [
              on.ended(i, name, said),
              ...(between ? [between] : []),
              ...(appDied ? [`${diedLine(appDied)}, by step ${i + 1}`] : []),
              ...stood,
              ...done,
              // as the call asked to read: what differs from the screen shown last, all of it, or none of it
              ...(shown ? [left(s, shown, asked === 'diff' ? 'diff' : 'full')] : []),
            ].join('\n'),
            own || appDied ? 'APP_NOT_RUNNING' : e.code,
            appDied ? diedHint(appDied) : shown ? hintWithScreen(e.hint, s, shown) : e.hint,
            dispatched,
          );
        }
      }
      const all = done.join('\n');
      return reply(all, { ...(ending?.data ?? summary('')), done: clean(all) }, images);
    },
  });
}
