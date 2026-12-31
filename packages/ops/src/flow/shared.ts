import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { deviceState, Owner, screenStructure, type Screen, nextStep } from '@appdyno/core';
import {
  Recording,
  type RecordingState,
  type Flow,
  type FlowStep,
  type SharedFiles,
  composeFlow,
  parseFlow,
  FlowError,
  SETUP_FILE,
  TEARDOWN_FILE,
} from '@appdyno/flows';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { redact, type Policy } from '../policy.js';
import { ToolError } from '../tool.js';
import { ownReach, readInside, textInside, writeNew } from '../writes.js';
import { preparedFlow, projectFresh, projectRoot } from './prepare.js';
import { hintSaid } from '../listed.js';

export const FLOW_FILE = /\.flow$/;

/**
 * A line of what could not be cleaned up after a flow, as a run's record keeps it under `cleanup`: what was done, and
 * why it failed. Such a line fails the run, beside the file's own outcome, and the files after it on that device do not
 * run.
 */
export const cleanupLine = (what: string, why: string) => `${what} failed: ${why}`;

const Kept: z.ZodType<RecordingState> = z.object({
  serial: z.string(),
  app: z.string().optional(),
  running: z.boolean(),
  steps: z.array(z.custom<FlowStep>()),
  known: z.array(
    z.object({
      name: z.string(),
      length: z.number(),
      salt: z.string(),
      digest: z.string(),
      param: z.boolean().optional(),
    }),
  ),
  owner: Owner.optional(),
  start: z.array(z.string()).optional(),
});

/** A file per device, so that the commands of a recording may be separate processes; no secret is in it. */
export const flowRecordings = deviceState('recordings', Kept);

export function loadRecording(ctx: ServerContext, serial: string): Recording | undefined {
  const state = flowRecordings.read(serial);
  return state && new Recording(state, ctx.policy.secrets);
}

export const keepRecording = (r: Recording) => flowRecordings.write(r.state.serial, r.state);

/** The recording that takes what happens on `serial` now. */
export const activeRecording = (ctx: ServerContext, serial: string | undefined) => {
  const r = serial === undefined ? undefined : loadRecording(ctx, serial);
  return r?.state.running ? r : undefined;
};

/**
 * A new recording, kept once `named` has named what the agent asked: a refusal there starts none. `start`: the screen its
 * first step is aimed on, where that is known now, as a person's window has it.
 */
export const startRecording = (
  ctx: ServerContext,
  serial: string,
  app: string | undefined,
  owner: Owner | undefined,
  named: (r: Recording) => void = () => undefined,
  start?: Pick<Screen, 'list'>,
) => {
  const r = new Recording(
    {
      serial,
      running: true,
      steps: [],
      known: [],
      ...(app && { app }),
      owner,
      ...(start && { start: shapeOf(start) }),
    },
    ctx.policy.secrets,
  );
  named(r);
  keepRecording(r);
};

export const addSteps = (r: Recording, step: FlowStep | FlowStep[] | undefined) => {
  const steps = [step ?? []].flat();
  const app = (st: FlowStep | undefined) => st?.args.app ?? r.state.app;
  for (const st of steps) {
    const last = r.state.steps.at(-1);
    // a stop of an app just stopped changes nothing, as a launch that starts it writes one after manage_app stop's
    const ended = last?.action === 'stop' || last?.action === 'clear';
    if (st.action === 'stop' && ended && app(last) === app(st)) continue;
    r.add(st);
  }
  if (steps.length) keepRecording(r);
};

const RUNNING =
  'running: the app was already running, so a replay goes on from whatever screen it is on then; for a fresh start, record launch_app restart: true in its place';
/** The same of a first step, where the recording ends on another screen: one line says both, and both ways out. */
const RUNNING_TO_END =
  'running: a replay begins where the app is; record launch_app restart: true instead, or a `fresh clear` line for an app that reopens its last screen';

/** What a person should look at in a flow, by step; `moved`: it ends on another screen than it began on. */
export const flagged = (flow: Flow, moved = false) =>
  flow.steps.flatMap((st, i) => {
    const why = [
      ...st.flags.map((f) =>
        f === 'running'
          ? i === 0 && moved
            ? hintSaid(RUNNING_TO_END)
            : hintSaid(RUNNING)
          : f === 'review'
            ? 'review: the number is what the recording found on that screen, not what it should hold: set it'
            : f,
      ),
      ...(st.action === 'unrecorded' ? [`not recorded: ${String(st.args.what)}`] : []),
    ];
    return why.length > 0 ? [`step ${i + 1}: ${why.join(', ')}`] : [];
  });

/** Where a screen's elements stand, by role, id and place, and not by their words, which a list's counts change. */
export const shapeOf = (screen: Pick<Screen, 'list'>) =>
  screenStructure(screen.list).split('\n').filter(Boolean);

/**
 * One screen, read twice: four in five of what stands on the fuller of the two stand at the same place on the other. Two
 * screens of one app share their bars, and little more.
 */
function sameShape(a: string[], b: string[]) {
  const left = new Map<string, number>();
  for (const k of a) left.set(k, (left.get(k) ?? 0) + 1);
  const shared = b.filter((k) => {
    const n = left.get(k) ?? 0;
    left.set(k, n - 1);
    return n > 0;
  }).length;
  return shared * 5 >= Math.max(a.length, b.length) * 4;
}

/** What a person should look at in a recording: its flagged steps, and an end on another screen than its start. */
export const notesOf = (r: Recording, end: Pick<Screen, 'list'> | undefined) => {
  const flow = r.flow();
  const moved = r.state.start && end ? !sameShape(r.state.start, shapeOf(end)) : false;
  // a first step on an app already running says it in its own line, which tells already where a replay begins
  const said = moved && flow.steps[0]?.flags.includes('running') === true;
  return [
    ...flagged(flow, moved),
    // an app that brings back its last screen as it starts begins a replay there: NetNewsWire's flow passed 2 of 2 so,
    // 0 of 2 without it
    ...(moved && !said
      ? [
          'the end: another screen than the start, where an app that opens on its last screen begins a replay; `fresh clear` among the first lines starts it anew',
        ]
      : []),
  ];
};

/** A recording as its file: what is there stays unless `overwrite`. `end`: the screen it ends on. */
export function saveRecording(
  r: Recording,
  path: string,
  overwrite: boolean | undefined,
  end?: Pick<Screen, 'list'>,
) {
  writeNew(path, r.text(), overwrite);
  return notesOf(r, end);
}

/** A count of a flow's steps, as an answer says it: `1 step`, `3 steps`. */
/** The refusal of a step or a start that needs an app, where the flow names none and none is selected. */
export const needsApp = (what: string) =>
  new ToolError(
    `${what} needs the app: an app line in the flow, or ${nextStep('use_device', { app: '<id>' })}`,
    'INVALID_ARGUMENT',
  );

export const stepsOf = (n: number) => `${n} step${n === 1 ? '' : 's'}`;

export const defined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };

/**
 * Where a run reads its flows and the files they bring in: where a person's own run names them, as one started at a
 * terminal or from code (`prepares`), and a client's only in the folders its server reads.
 */
export const readsOf = (ctx: ServerContext, o: { prepares?: boolean | undefined }) =>
  o.prepares ? ownReach(ctx.policy) : ctx.policy;

/**
 * A file a flow reads, where `policy` reads (`readInside`): its real path, links followed, is checked before a byte of
 * it is read, so that what a refused file holds reaches no parser and no answer.
 */
const textOf = (policy: Policy, file: string) => {
  try {
    return textInside(policy, file);
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError(`cannot read ${file}: ${(e as Error).message}`, 'NOT_FOUND');
  }
};

/** A file of `NAME=value` lines, as a flow's values, where `policy` reads. What it holds is never said back. */
export const envValues = (policy: Policy, file: string) =>
  parseEnv(textOf(policy, file)) as Record<string, string>;

const parsedFile = (policy: Policy, file: string, text?: string): Flow => {
  if (!file.endsWith('.flow'))
    throw new ToolError(`a flow's file ends in .flow: ${file}`, 'INVALID_ARGUMENT');
  // the file's own text, given, is read for the files it brings in, from its place
  if (text === undefined) text = textOf(policy, file);
  else readInside(policy, file);
  try {
    const flow = parseFlow(text);
    // a preparation the project names as a flow is that flow run in its place, as `run` with its path would
    const steps = flow.steps.map((st): FlowStep => {
      const named = st.action === 'prepare' ? preparedFlow(policy, st, file) : undefined;
      if (named && st.args.gives)
        throw new FlowError(
          `prepare ${String(st.args.name)} is a flow: it gives no value`,
          st.line,
        );
      return named ? { ...st, action: 'run', args: { file: named } } : st;
    });
    return { ...flow, steps };
  } catch (e) {
    if (e instanceof FlowError) throw new ToolError(`${file}: ${e.message}`, 'INVALID_ARGUMENT');
    throw e;
  }
};

/** A file no run starts from: a folder's shared setup or teardown, or any other a project keeps aside by that mark. */
export const isShared = (file: string) => basename(file).startsWith('_');

/**
 * The shared files that hold for a flow: `_setup.flow` and `_teardown.flow` of its own folder and of each above it,
 * up to its project's root. A shared file has none of its own.
 */
function sharedFiles(file: string): SharedFiles {
  if (isShared(file)) return { setup: [], teardown: [] };
  const own = dirname(resolve(file));
  const root = projectRoot(own);
  const folders = [own];
  while (folders[0] !== root && folders[0] !== undefined) folders.unshift(dirname(folders[0]));
  const there = (name: string) => folders.map((d) => join(d, name)).filter((f) => existsSync(f));
  return { setup: there(SETUP_FILE), teardown: there(TEARDOWN_FILE).reverse() };
}

/**
 * A flow file with the flows it runs in place, its setup and teardown, and what the app is made before them, by its
 * own `fresh` line or else its project's: all a run, a test or an export is given. Each file, the project's own
 * included, is read only where `policy` reads: a client's call in its server's folders, a person's own run where it
 * names (`ownReach`). `text`, where given, is read as the file's own, for what a change to it would make of the whole
 * before the change is written. A line that does not parse is refused with `policy`'s secrets hidden, as the refusal
 * quotes it.
 */
export const readFlow = (file: string, policy: Policy, text?: string): Flow => {
  const own = resolve(file);
  try {
    const flow = composeFlow(
      file,
      (path) => parsedFile(policy, path, resolve(path) === own ? text : undefined),
      sharedFiles(file),
    );
    const fresh = flow.fresh ?? projectFresh(policy, file);
    return fresh ? { ...flow, fresh } : flow;
  } catch (e) {
    if (e instanceof FlowError) throw new ToolError(redact(policy, e.message), 'INVALID_ARGUMENT');
    // a line of a file, already refused as it was parsed
    if (e instanceof ToolError) e.message = redact(policy, e.message);
    throw e;
  }
};

/** Every text a value holds, however deep. */
const textsIn = (v: unknown): string[] =>
  typeof v === 'string'
    ? [v]
    : v !== null && typeof v === 'object'
      ? Object.values(v).flatMap(textsIn)
      : [];

/**
 * Refuses a flow that holds a listed secret as it is, for what is made of it to be read and kept, as an export: the
 * refusal names the step, and the secret by the name a recording gives it, `SECRET_1`, never its value. A mask in its
 * place would make a test that types the mask.
 */
export function refuseHeldSecret(flow: Flow, file: string, secrets: string[]) {
  const steps = [...(flow.setup ?? []), ...flow.steps, ...(flow.teardown ?? [])];
  const parts = [
    ...steps.map((st) => ({
      where: `${st.file ?? file}:${st.line} (${st.action})`,
      texts: textsIn([st.args, st.selector]),
    })),
    { where: `${file}: its app or tags`, texts: textsIn([flow.app, flow.tags]) },
  ];
  for (const { where, texts } of parts) {
    const i = secrets.findIndex((s) => s !== '' && texts.some((t) => t.includes(s)));
    if (i < 0) continue;
    const name = `SECRET_${i + 1}`;
    throw new ToolError(
      `${where} holds a listed secret, ${name}, as it is: an export would write it in the clear`,
      'INVALID_ARGUMENT',
      `write it in the flow as \${${name}}, with secret ${name} among its first lines: a run takes its value from params or envFile, and the YAML keeps \${${name}} for Maestro's -e ${name}=…`,
    );
  }
}
