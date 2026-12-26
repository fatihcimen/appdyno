import { FlowError, readStep, type Fresh, type FlowStep, type Only } from './format.js';
import { stepLine } from './flow-text.js';
import { NoForm } from './maestro-words.js';
import type { Y } from './maestro-yaml.js';

/** What an import says of one command: a step that is not quite the same, or none at all, and what to write instead. */
export type ImportNote = {
  file: string;
  line: number;
  command: string;
  /** `differs`: its step does nearly the same. `none`: it has no step, and the flow fails there until a person writes one. */
  kind: 'differs' | 'none';
  why: string;
  instead?: string;
};

/** Commands by what became of them: a step that means the same, one that does nearly, none. */
export type ImportCounts = { same: number; differs: number; none: number };

/** A line of a flow being written: a step, a comment, or a step that a person may put back, left as a comment. */
export type Out = { only?: Only | undefined } & (
  { step: FlowStep } | { comment: string } | { off: FlowStep }
);

/** A Maestro file as a flow's lines. */
export type Body = {
  outs: Out[];
  /** The app its file names. */
  app: string;
  /** What runs after it, passed or failed: a file of its own, or lines. */
  after?: { file: string } | { outs: Out[] };
  /** The names it reads that it has no value for: one that a command running it gives changes its lines. */
  free: Set<string>;
  fresh?: Fresh;
  declared: Map<string, 'param' | 'secret'>;
  notes: ImportNote[];
  counts: ImportCounts;
};

/** A hole that keeps the lines it would have been, for a person who knows the way the screen goes. */
export class WithLines extends NoForm {
  constructor(
    e: NoForm,
    readonly outs: Out[],
    /** The one platform it is for, where it says so beside what has no form. */
    readonly by?: Only,
  ) {
    super(e.message, e.instead);
  }
}

export const isStep = (o: Out): o is Out & { step: FlowStep } => 'step' in o;
export const only = (by: Only | undefined) => (by ? { only: by } : {});
export const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** What an export puts before a line of the flow's own, which its commands do not say whole. */
export const OWN_LINE = '# flow: ';

/** The line an export wrote above a command, or nothing. */
export function ownLine(y: Y, at: { lines: string[] }): string | undefined {
  const above = at.lines[y.line - 2]?.trimStart();
  return above?.startsWith(OWN_LINE) ? above.slice(OWN_LINE.length) : undefined;
}

export const isRun = (o: Out): o is Out & { step: FlowStep } =>
  isStep(o) && o.step.action === 'run';

/** Whether a launch's own stop has nothing left to end: the step before it stopped the app, or cleared it. */
export function stopsAgain(outs: Out[], made: Out[]) {
  const [last, first] = [outs.findLast(isStep), made.find(isStep)];
  return (
    first?.step.action === 'stop' &&
    (last?.step.action === 'stop' || last?.step.action === 'clear') &&
    last.only === first.only &&
    last.step.args.app === first.step.args.app
  );
}

/** Lines as comments a person may take back. */
export const offOf = (outs: Out[]): Out[] =>
  outs.map((o) => (isStep(o) ? { off: o.step, ...only(o.only) } : o));

/** An exported command as the YAML reader gives it back: a key with no value is not written. */
export const asPlain = (y: unknown): unknown => JSON.parse(JSON.stringify(y));

/** A step of a command, checked as its line is when the flow is read; none where it is the other platform's. */
export function kept(st: FlowStep, by: Only | undefined): Out[] {
  const { only: own, ...step } = st;
  if (own && by && own !== by) return [];
  try {
    readStep(stepLine(step));
  } catch (e) {
    if (e instanceof FlowError) throw new NoForm(e.message);
    throw e;
  }
  return [{ step, ...only(own ?? by) }];
}
