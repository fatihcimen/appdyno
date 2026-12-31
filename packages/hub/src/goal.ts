import { isAbsolute, join, relative, resolve } from 'node:path';
import { again, callsTools, inCall, kindOf, must, stateDir } from '@appdyno/core';
import { inside, notInCloud, ToolError, type ServerContext } from '@appdyno/ops';
import {
  PATH_IDS,
  type Capability,
  type OpenPath,
  type PathId,
  type PathState,
} from './path-checks.js';
import { lookOf, openPath, pathOn, pathState, type Opened } from './path-state.js';
import { cloudLine, deviceKind, unrunLine } from './path-verified.js';
import { pathOf, paths } from './paths.js';

/** What a goal is asked for with: each may be left out. `new` closes what is open on the device and begins this one. */
export type GoalAsk = {
  device?: string;
  app?: string;
  flow?: string;
  measure?: string;
  new?: boolean;
};

const ARGUMENTS = {
  device: 'the device, as list_devices names it; default: the one in use',
  app: 'the app; default: the selected app',
  flow: 'the .flow file to make a test of',
  measure: 'launch, scroll, or a .flow file to measure by',
  new: 'yes: close the goal open on the device, and begin this one',
};

/** What a goal cannot begin without: the file a test is made of, what a slowdown is measured by. */
const NEEDS: Partial<Record<PathId, 'flow' | 'measure'>> = {
  make_regression_test: 'flow',
  check_slowdown: 'measure',
};

/**
 * What each goal is asked with, as a prompt lists it: a client asks a person to fill what is `required`, and one that
 * goes on with a goal open already may leave that out all the same.
 */
const argumentsOf = (id: PathId): { name: string; description: string; required?: boolean }[] => {
  const needs = NEEDS[id];
  const about = (name: keyof typeof ARGUMENTS) => ({ name, description: ARGUMENTS[name] });
  return [
    about('device'),
    about('app'),
    ...(needs ? [{ ...about(needs), required: true }] : []),
    about('new'),
  ];
};

/** Where a path keeps what it makes: in the project, else in the state folder where the server may write none there. */
export function folderFor(ctx: ServerContext, out: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  try {
    return inside(ctx.policy, join(process.cwd(), out, stamp));
  } catch {
    return join(stateDir(), out, stamp);
  }
}

/** A path under the folder the server runs in as a call may name it there: the same file, in fewer words. */
const shortened = (p: string) => {
  const under = isAbsolute(p) ? relative(process.cwd(), p) : '';
  return under && !under.startsWith('..') && !isAbsolute(under) ? under : p;
};

const json = (args: Record<string, unknown>) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(args).map(([k, v]) => [k, typeof v === 'string' ? shortened(v) : v]),
    ),
  );

const since = (o: OpenPath) => new Date(o.began).toISOString();

/** The goal's steps for an agent: what to call for each not done, what shows it done, and which are a person's. */
function stepsText(
  s: PathState,
  serial: string,
  seen: (c: Capability) => string | undefined,
  opened: Extract<Opened, { was: string }>,
) {
  const path = pathOf(s.open.path);
  const c = s.open;
  const done = path.steps.map((st) => st.done(s));
  const head = [
    `${path.id}: ${path.title}, on ${serial}${c.app ? `, app ${c.app}` : ''}. Folder: ${c.dir}.`,
    ...(opened.closed ? [`Closed ${opened.closed.path}, open since ${since(opened.closed)}.`] : []),
    opened.was === 'opened'
      ? 'Opened now.'
      : `Gone on with, since ${since(c)}: ${done.filter(Boolean).length} of ${path.steps.length} done.`,
    'A step is done when its "done when" holds on the device and in the folder; (person): the person does it where you cannot, and ask_person asks them.',
  ];
  const lines = path.steps.map((st, i) => {
    const calls = done[i] ? [] : (st.calls?.(c, s).map((x) => `${x.tool} ${json(x.args)}`) ?? []);
    const command = st.command?.(c).map(shortened).join(' ');
    const now = st.said?.(s);
    const needs = typeof st.needs === 'function' ? st.needs(c) : st.needs;
    const ran = needs && seen(needs);
    return [
      `${i + 1}. ${done[i] ? '[done] ' : ''}${st.title}${st.person ? ' (person)' : ''}${st.optional ? ' (optional)' : ''}:`,
      ...(calls.length > 0 ? [`${calls.join('; then ')}.`] : []),
      // with nothing to call, what the step is for says what to do
      ...(calls.length === 0 && !command && !done[i] ? [st.toAgent ?? st.why] : []),
      ...(command ? [`Command: ${command}.`] : []),
      `Done when ${st.doneWhen}.`,
      ...(now ? [`Now: ${now}.`] : []),
      ...(ran ? [`${ran}.`] : []),
    ].join(' ');
  });
  return [...head, ...lines].join('\n');
}

/** Nothing opened: another goal open there, or this one asked for on another file, app or measure. */
function leftOpen(
  { other: o, differs }: Extract<Opened, { other: OpenPath }>,
  goal: PathId,
  serial: string,
) {
  const what = differs
    ? `${goal} is open on ${serial} with ${differs} ${String(o[differs])} since ${since(o)}`
    : `${o.path} is open on ${serial} since ${since(o)}, its folder ${o.dir}`;
  return new ToolError(
    `nothing opened: ${what}`,
    'INVALID_ARGUMENT',
    `go on with it as it is, or ${callsTools() ? 'ask again with new: yes' : again({ new: true })} to close it and begin this one`,
  );
}

/**
 * A goal on a device: opened there, or gone on with where it is open already, with its steps for an agent. What is open
 * there on other terms is left as it is, and said, unless `new` closes it.
 */
export async function goalText(ctx: ServerContext, id: string, ask: GoalAsk): Promise<string> {
  if (!(PATH_IDS as readonly string[]).includes(id))
    throw new ToolError(`no goal ${id}`, 'INVALID_ARGUMENT', `the goals: ${PATH_IDS.join(', ')}`);
  const goal = id as PathId;
  // the flow the goal saves and reads, its steps said back: one where run_flow writes and reads it, there or not yet
  if (ask.flow) inside(ctx.policy, ask.flow);
  // a goal's calls name no device, and record_session no app: the ones it is for are the ones in use, as use_device makes them
  const s = await ctx.use(ask.device || (await ctx.defaultSerial()), ask.app || undefined);
  const { serial, cloud } = s.device;
  const none = goal === 'check_slowdown' && notInCloud(s, `${goal} is not for this phone`);
  if (none) throw none;
  const needs = NEEDS[goal];
  const goesOn = !ask.new && pathOn(serial)?.path === goal;
  if (needs && !ask[needs] && !goesOn)
    throw new ToolError(
      `${goal} begins with ${needs}`,
      'INVALID_ARGUMENT',
      `give ${callsTools() ? '' : '--'}${needs}: ${ARGUMENTS[needs]}`,
    );
  const look = lookOf(s);
  const opened = await openPath(
    serial,
    {
      path: goal,
      dir: folderFor(ctx, pathOf(goal).out),
      // a client sends an argument left blank as an empty one
      ...(ask.app && { app: ask.app }),
      // a file as the asker named it, from where it was asked, for whoever reads the path from elsewhere
      ...(ask.flow && { flow: resolve(ask.flow) }),
      ...(ask.measure && {
        measure: ask.measure.endsWith('.flow') ? resolve(ask.measure) : ask.measure,
      }),
      // the baselines this server keeps, which the hub's window holds the goal's runs to: a goal the hub opened takes it here
      perf: ctx.perfDir,
    },
    { look, fresh: ask.new === true, ...(s.appId && { app: s.appId }) },
  );
  if ('other' in opened) throw leftOpen(opened, goal, serial);
  const state = must(
    await pathState(serial, { look, measurements: ctx.measurementsDir, perfDir: ctx.perfDir }),
    'the path just opened',
  );
  const listed = (await ctx.devices()).find((d) => d.serial === serial) ?? { serial, state: '' };
  const kind = deviceKind(kindOf(listed), s.device.platform);
  const seen = (c: Capability) => (cloud ? cloudLine(c, cloud.service) : unrunLine(c, kind));
  return stepsText(state, serial, seen, opened);
}

/**
 * The goals as MCP prompts, each where every tool it may call is among the `offered`: their list, and each one's text for
 * this context's device.
 */
export const goalPrompts = (ctx: ServerContext, offered: readonly string[]) => ({
  list: paths
    .filter((p) => p.tools.every((t) => offered.includes(t)))
    .map((p) => ({
      name: p.id,
      title: p.title,
      description: p.summary,
      arguments: argumentsOf(p.id),
    })),
  get: (name: string, { new: anew, ...args }: Record<string, string>) =>
    inCall({ callsTools: true }, () =>
      goalText(ctx, name, { ...args, new: anew === 'yes' || anew === 'true' }),
    ),
});
