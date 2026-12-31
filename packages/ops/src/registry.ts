import {
  callDeadline,
  callSignal,
  namingDevices,
  reportProgress,
  type DeviceQueue,
} from '@appdyno/core';
import { z } from 'zod';
import { activityFor } from './activity.js';
import { sayingStops } from './debug/answers.js';
import { answersFor, type Answers } from './answers.js';
import { catalogOf, piecesOf } from './catalog.js';
import type { ServerContext } from './context.js';
import { flowRecorder } from './flow/recorder.js';
import { flowRunner, type FlowRunner, type ReplayOptions } from './flow/runner.js';
import { readFlow } from './flow/shared.js';
import { runLanes } from './flow/test-lanes.js';
import { runTests, type TestOptions } from './flow/test-run.js';
import { reportFor } from './report.js';
import { stepsFor, type Steps } from './steps.js';
import { BESIDE_A_PERSON, KIND_NAMES, NO_DEVICE } from './tool-kinds.js';
import { ownReach } from './writes.js';
import { sayingLeftovers } from './leftovers.js';
import { heldByPerson, sayingPerson } from './mirror/takeover.js';
import { lockedHintOff } from './passcode.js';
import { redact, type Policy } from './policy.js';
import { givenUp, onlyReads, refused, ToolError, type Op } from './tool.js';
import { holding } from './turn.js';

const everyOp = (
  ctx: ServerContext,
  answers: Answers,
  steps: Steps,
  report: ReturnType<typeof reportFor>,
  runner: FlowRunner,
  tools: () => Record<string, Op>,
) => catalogOf(piecesOf(ctx, answers, steps, report, runner, tools));

/**
 * An op that acts waits for the one before it: a tap sent with another aimed at the screen before the first, and landed
 * where its ref had been on the screen the first opened. One that only reads runs beside them. And one that acts waits
 * for a person who took the device over, before its turn and as it comes.
 */
const inTurn = (ctx: ServerContext, queue: DeviceQueue, op: Op): Op =>
  onlyReads(op)
    ? op
    : {
        ...op,
        handler: async (args) => {
          if (holding.getStore() === queue || op.readsOnly?.(args)) return op.handler(args);
          const by = callDeadline();
          const held = () => (BESIDE_A_PERSON.has(op.name) ? undefined : heldByPerson(ctx, by));
          const before = held();
          if (before) await before();
          if (queue.busy)
            reportProgress('waiting its turn: an action this client sent before it still runs');
          return queue
            .run(async () => {
              await held()?.();
              // a call its client gave up while it waited does nothing
              if (callSignal()?.aborted) throw givenUp(op.name);
              return holding.run(queue, () => op.handler(args));
            })
            .catch(refused);
        },
      };

/**
 * Every tool that acts on a device takes `device`, here and nowhere else: a device the session holds, by its serial or
 * the name use_device gave it, which its call acts on, and all it calls in turn. What it means is said on each tool, as
 * the server's instructions say it too.
 */
const onDevice = (ctx: ServerContext, op: Op): Op =>
  NO_DEVICE.has(op.name)
    ? op
    : {
        ...op,
        input: op.input.extend({
          device: z.string().max(64).optional().describe('serial, else selected'),
        }),
        handler: ({ device, ...args }) =>
          typeof device === 'string'
            ? ctx.holdings.onDevice(device, () => op.handler(args))
            : op.handler(args),
      };

/** Every text a value holds, each listed secret in it hidden. */
const hiddenIn = (policy: Policy, v: unknown): unknown =>
  typeof v === 'string'
    ? redact(policy, v)
    : Array.isArray(v)
      ? v.map((x) => hiddenIn(policy, x))
      : v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hiddenIn(policy, x)]))
        : v;

/**
 * What a client is answered, its refusals too, with every listed secret hidden, the one its own call gave as a
 * selector or a link included: the tools hide what they read, and this is what none may miss. A step of a flow is
 * answered within the run, unhidden, as its values go on to the next.
 */
const hiding = (ctx: ServerContext, op: Op): Op => ({
  ...op,
  handler: async (args) => {
    const { policy } = ctx;
    try {
      const r = await op.handler(args);
      if (policy.secrets.length === 0) return r;
      return {
        ...r,
        blocks: r.blocks.map((b) =>
          b.type === 'text' ? { ...b, text: redact(policy, b.text) } : b,
        ),
        data: hiddenIn(policy, r.data) as Record<string, unknown>,
      };
    } catch (e) {
      // one nobody foresaw too: its words go to the server's log, and to the client in part
      if (e instanceof Error && policy.secrets.length > 0)
        Object.assign(e, {
          message: redact(policy, e.message),
          ...(e instanceof ToolError && e.hint && { hint: redact(policy, e.hint) }),
        });
      throw e;
    }
  },
});

/**
 * A server with the saved passcode off tells nobody to save or to unlock with one: the hint of a `DEVICE_LOCKED` is
 * its own there. Nearest the op, so that Activity and a report keep the hint a client reads.
 */
const lockedOff = (ctx: ServerContext, op: Op): Op => ({
  ...op,
  handler: (args) =>
    op.handler(args).catch(async (e: unknown) => {
      const hint =
        e instanceof ToolError && e.code === 'DEVICE_LOCKED'
          ? await lockedHintOff(ctx.policy, ctx.openSession?.device).catch(() => undefined)
          : undefined;
      if (hint) Object.assign(e as ToolError, { hint });
      throw e;
    }),
});

/** A line of an answer about one device, as one that was slow, names it where the session holds several. */
const naming = (ctx: ServerContext, op: Op): Op => ({
  ...op,
  handler: (args) => namingDevices(ctx.holdings.lineName, () => op.handler(args)),
});

function build(ctx: ServerContext) {
  const answers = sayingStops(answersFor(ctx));
  const recorder = flowRecorder(ctx);
  const steps = stepsFor(ctx, answers, recorder.through);
  let raw: Record<string, Op> = {};
  let ops: Record<string, Op> = {};
  const runner = flowRunner(ctx, () => raw, answers, steps);
  const report = reportFor(ctx);
  const activity = activityFor(ctx);
  raw = Object.fromEntries(
    everyOp(ctx, answers, steps, report, runner, () => ops).map((op) => [
      op.name,
      report.wrap(activity(lockedOff(ctx, op))),
    ]),
  );
  ops = Object.fromEntries(
    Object.values(raw).map((op) => [
      op.name,
      hiding(
        ctx,
        sayingLeftovers(
          ctx,
          naming(ctx, onDevice(ctx, sayingPerson(ctx, inTurn(ctx, ctx.acting, recorder.wrap(op))))),
        ),
      ),
    ]),
  );
  return { ops, runner };
}

type AnyOp = ReturnType<typeof everyOp>[number];

export type OpName = AnyOp['name'];

/** A name of `tool-kinds.ts` that is no tool fails the build here, where the tools are known. */
const _kinds: readonly OpName[] = KIND_NAMES;

/** What this op answers, as its output schema says: of a tool of several parts, what one of them does. */
export type OpData<N extends OpName> = z.infer<Extract<AnyOp, { name: N }>['output']>;

type Keys<U> = U extends unknown ? keyof U : never;

/**
 * That answer read as one: every field any of its parts answers, for a caller that knows which part it called and
 * reads that part's fields without saying so to the compiler.
 */
export type OpFields<N extends OpName, U = OpData<N>> = {
  [K in Keys<U>]: U extends unknown ? (K extends keyof U ? U[K] : never) : never;
};

/** Every operation over this context, by name: what the MCP tools and CLI commands are made from. */
export const opsFor = (ctx: ServerContext): Record<string, Op> => build(ctx).ops;

/**
 * Flows run from code: a file on the context's device (with per-step hooks), or a test run. Each reads its files where
 * the program or the person names them, as a command line does (`ownReach`).
 */
export function flowsFor(ctx: ServerContext) {
  const { runner } = build(ctx);
  return {
    replay: async (file: string, o?: ReplayOptions) =>
      runner.run(await ctx.session(), readFlow(file, ownReach(ctx.policy)), file, o),
    // from code as from a command line: the caller is who runs the project's own commands
    test: ({ parallel, ...o }: TestOptions) =>
      parallel
        ? runLanes(ctx, runner, { prepares: true, ...o, parallel })
        : runTests(ctx, runner, { prepares: true, ...o }),
  };
}
