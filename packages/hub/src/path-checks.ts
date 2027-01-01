import { basename } from 'node:path';
import type { Flow, FlowStep } from '@appdyno/flows';
import type { OpName } from '@appdyno/ops';

/** The goals a person or an agent can follow from start to end, each by the name an MCP prompt has. */
export const PATH_IDS = ['reproduce_bug', 'check_slowdown', 'make_regression_test'] as const;
export type PathId = (typeof PATH_IDS)[number];

/** What a path's calls are filled with: its folder, and what the person or agent chose. */
export type PathContext = {
  dir: string;
  app?: string;
  /** The flow a regression test is made of, or the one a slowdown is measured by. */
  flow?: string;
  /** What a slowdown is measured by: `launch`, `scroll`, or a flow's file. */
  measure?: string;
};

/** What the step left, or that a person said it is done: written by whoever did it. */
export type StepNote = { at: number; result?: string; file?: string };

/** One of two builds a person compares in one go: its file, or none for the one on the device, and how it is named. */
export type ComparedBuild = { file?: string; version?: string; made?: number };

/** A path open on a device, as its file holds it. */
export type OpenPath = {
  path: PathId;
  dir: string;
  began: number;
  app?: string;
  flow?: string;
  measure?: string;
  /**
   * Where the gate keeps the baselines its steps are held to: the folder of the server that took the goal up, as the
   * hub runs in a folder of its own and reads the goal from there.
   */
  perf?: string;
  /**
   * The app as the path found it, where the device was asked: its process, if it ran, its build, and what each install
   * of it changes.
   */
  found?: { pid?: string; build?: string; installed?: string };
  /** The two builds a comparison installs by itself; `put`: what the device says of the new one's install, once it is. */
  builds?: { old: ComparedBuild; new: ComparedBuild; put?: string };
  steps: Partial<Record<string, StepNote>>;
};

/** One test run kept under the path's folder. */
export type KeptRun = { began: number; passed: boolean; failed?: string };

/** What a step's `done` reads: the path's file, and what is there now. Nothing in it is a click on "done". */
export type PathState = {
  open: OpenPath;
  /** This device's calls since the path began, as the activity a person watches keeps them. */
  calls: { tool: string; at: number; ok: boolean; args: Record<string, unknown> }[];
  /** The device's flow recording, while one is open: how many steps it holds. */
  recording?: { steps: number };
  /** A flight recorder began on this device after the path did, and still holds its folder. */
  flying: boolean;
  /** The files in the path's folder, by name, with when each last changed. */
  files: Record<string, number>;
  /** The path's flow file, as read now: its steps, or why it does not read. */
  flow?: { at: number; parsed?: Flow; error?: string; inRepository: boolean };
  /** The test runs kept under the folder, oldest first. */
  runs: KeptRun[];
  /** The app on the device now, where the device was asked. */
  device?: { pid?: string; build?: string; installed?: string };
  /** What the performance gate keeps of the path's app and scenario: a baseline, runs and why-answers by time. */
  perf?: { baseline: boolean; runs: number[]; why: number[] };
};

/** What a step names that a device may or may not have been seen to do, for the record of where each was run. */
export type Capability =
  'drive' | 'record' | 'test' | 'flight' | 'install' | 'launch' | 'scroll' | 'journey' | 'gate';

/** A pane of a device's Inspector in the Mac app. */
export type Pane = 'perf' | 'flow' | 'apps';

export type PathCall = { tool: OpName; args: Record<string, unknown> };

export type PathStep = {
  id: string;
  title: string;
  why: string;
  /** What an agent reads in `why`'s place: the same, with the tool that does it, which the window names to no person. */
  toAgent?: string;
  /** What `done` reads, in words. */
  doneWhen: string;
  /** What an agent calls, in order, as things stand where the state is given. */
  calls?: (c: PathContext, s?: PathState) => PathCall[];
  /** What the hub opens for a person. */
  pane?: Pane;
  /** The words of the hub's button that does it there: what an agent calls, or a person's word on it. */
  act?: string;
  /** A command line it hands the person. */
  command?: (c: PathContext) => string[];
  /** Only a person can do it. */
  person?: boolean;
  optional?: boolean;
  needs?: Capability | ((c: PathContext) => Capability);
  done: (s: PathState) => boolean;
  /** What came of it, in one line, once there is something to say. */
  said?: (s: PathState) => string | undefined;
};

/**
 * `title`: what an agent and the command line call it; `shown`: what the page of Tests that opens it calls it, and so its
 * panel and a word of it elsewhere in the window; `summary`: what it is for, as its prompt says it; `out`: the folder its
 * runs are kept under; `tools`: every tool its steps may tell an agent to call, whatever it is measured by, so that its
 * prompt is offered only where each is listed.
 */
export type Path = {
  id: PathId;
  title: string;
  shown: string;
  summary: string;
  out: string;
  tools: readonly OpName[];
  steps: PathStep[];
};

/** A note of the step, made after the file it is about last changed. */
export const noted = (s: PathState, step: string, after = 0) =>
  (s.open.steps[step]?.at ?? -1) >= after;

/** When a call first did what was asked since the path began, or later than `after`: one in the same millisecond is not. */
export const calledAt = (
  s: PathState,
  tool: string,
  args: Record<string, unknown>,
  after = -Infinity,
) =>
  s.calls.find(
    (c) =>
      c.ok &&
      c.tool === tool &&
      c.at > after &&
      Object.entries(args).every(([k, v]) => c.args[k] === v),
  )?.at;

export const called = (
  s: PathState,
  tool: string,
  args: Record<string, unknown>,
  after = -Infinity,
) => calledAt(s, tool, args, after) !== undefined;

export const newer = (times: number[] | undefined, than: number | undefined) =>
  than !== undefined && (times ?? []).some((at) => at > than);

/** The runs since the flow last changed. */
export const sinceChange = (s: PathState) =>
  s.runs.filter((r) => r.began > (s.flow?.at ?? Infinity));

export const failedLine = (r: KeptRun) => (r.failed ? `, at ${r.failed}` : '');

/** What two runs from a cold start said of a regression test: stable only when both passed. */
export function twice(s: PathState): 'stable' | 'flaky' | 'failing' | undefined {
  const [a, b] = sinceChange(s).slice(-2);
  if (!a || !b) return undefined;
  if (a.passed && b.passed) return 'stable';
  return a.passed || b.passed ? 'flaky' : 'failing';
}

/** What the step names, as an agent does it: a check is no action. */
const CHECKS: ReadonlySet<FlowStep['action']> = new Set(['assert', 'visual']);
const NOT_ACTIONS: ReadonlySet<FlowStep['action']> = new Set([
  ...CHECKS,
  'wait_for',
  'wait',
  'screenshot',
  'audit',
]);

/** The flow ends on a check: an `assert` or a `visual` after its last action. */
export const checksAtEnd = (flow: Flow) => {
  const lastCheck = flow.steps.findLastIndex((st) => CHECKS.has(st.action));
  return (
    lastCheck >= 0 && lastCheck > flow.steps.findLastIndex((st) => !NOT_ACTIONS.has(st.action))
  );
};

const SECRET_FIELD = /pass|pwd|secret|token|pin\b|otp|şifre|parola/i;
const LONG_TEXT = 24;

/** Typed text that looks like a secret: a literal into a field named like a password, or a long literal. */
export const looksSecret = (flow: Flow) =>
  flow.steps.flatMap((st, i) => {
    const text = st.args.text;
    if (st.action !== 'type' || typeof text !== 'string' || text.includes('${')) return [];
    const field = [st.selector?.id, st.selector?.text].filter(Boolean).join(' ');
    return SECRET_FIELD.test(field) || text.length >= LONG_TEXT ? [`step ${i + 1}`] : [];
  });

/** The scenario a slowdown is kept under: the measure, or the flow's name. */
export const scenarioOf = ({ measure = 'launch' }: PathContext) =>
  measure === 'launch' || measure === 'scroll' ? measure : basename(measure, '.flow');
