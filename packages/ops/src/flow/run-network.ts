import { basename } from 'node:path';
import { inBy } from '@appdyno/core';
import type { FlowStep, RunResult } from '@appdyno/flows';
import { dropRules, heldNow, probeCapture } from '../network-capture.js';
import type { Session } from '../session.js';
import type { Op } from '../tool.js';
import type { StepPlace } from './op-call.js';

/**
 * What a run sets of the app's network before its first step, as a `mock from=` line first in its file would: the
 * rules of a file, a recording's HAR or a scenario's `.rules`, with what no rule takes failing where `unmatched` says
 * so. With neither, a capture by the probe that keeps bodies, for a recording of what the run asked. `held`: begun
 * before any of it, what judges the go once its steps have run, by the rules the file's answers were made into.
 */
export type FirstNetwork = {
  from?: string;
  unmatched?: 'fail';
  held?: (s: Session) => Promise<(result: RunResult, lines: string[]) => Promise<RunResult>>;
};

/** A `request` step that needs what was said and not only how it ended: `has`, or a problem inside a GraphQL answer. */
export const readsBodies = (st: FlowStep) =>
  st.args.has !== undefined || st.args.status === 'problem';

/** A step's op: a rule or a throttle a flow sets is said to be its file's, beside a person's and a client's own. */
export const stepOp = (op: Op, st: FlowStep, file: string): Op =>
  st.action === 'mock' || st.action === 'network'
    ? { ...op, handler: (args) => inBy(`flow ${basename(file)}`, () => op.handler(args)) }
    : op;

/** A `mock from=` of a scenario's rules, a `.rules` file. */
const scenarioOf = (st: FlowStep) =>
  st.action === 'mock' && typeof st.args.from === 'string' && /\.rules$/i.test(st.args.from);

/**
 * Before a `mock` step that brings in a scenario's rules: the rules of the scenario there are taken out, so that one
 * scenario holds at a time. What else the run set stays.
 */
export function beforeMock(s: Session, st: FlowStep, at: StepPlace) {
  if (!scenarioOf(st) || at.scenario.length === 0) return;
  const gone = at.scenario;
  dropRules(s, gone, heldNow(s.device.serial));
  at.mocked = at.mocked.filter((l) => !gone.includes(l));
  at.made = at.made.filter((l) => !gone.includes(l));
  at.scenario = [];
}

/**
 * After a `mock` step: the rules it added are the run's, taken out at its end. Those a file made, a recording's or a
 * scenario's, go after the rules the flow's own `mock` lines add, so that a flow's own rule wins over them.
 */
export function afterMock(st: FlowStep, at: StepPlace, own: string, added: string[] = []) {
  if (st.args.request !== undefined) return void at.mocked.push(own);
  at.mocked.push(...added);
  at.made.push(...added);
  if (scenarioOf(st)) at.scenario = [...added];
}

/**
 * What the run sets before its first step (`FirstNetwork`): its file's rules by `act`, as the step `mock from=` that
 * says them, or a capture by the probe for the app the run drives, which restarts it where none runs. Gives what the
 * go's result is judged by, where it is.
 */
export async function firstNetwork(
  s: Session,
  file: string,
  first: FirstNetwork | undefined,
  act: (st: FlowStep) => Promise<unknown>,
) {
  if (!first) return undefined;
  const judge = await first.held?.(s);
  if (first.from === undefined && first.unmatched === undefined) {
    await probeCapture(s, s.appId, 'a recording', true);
    return judge;
  }
  const args = {
    ...(first.from !== undefined && { from: first.from }),
    ...(first.unmatched && { unmatched: first.unmatched }),
  };
  await act({ action: 'mock', line: 0, flags: [], args, file });
  return judge;
}
