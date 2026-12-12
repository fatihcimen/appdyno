import { basename } from 'node:path';
import { inBy } from '@appdyno/core';
import type { FlowStep } from '@appdyno/flows';
import { probeCapture } from '../network-capture.js';
import type { Session } from '../session.js';
import type { Op } from '../tool.js';
import type { StepPlace } from './op-call.js';

/**
 * What a run sets of the app's network before its first step, as a `mock from=` line first in its file would: the
 * rules of a file, a recording's HAR, with what no rule takes failing where `unmatched` says so. With neither, a
 * capture by the probe that keeps bodies, for a recording of what the run asked.
 */
export type FirstNetwork = { from?: string; unmatched?: 'fail' };

/** A step's op: a rule or a throttle a flow sets is said to be its file's, beside a person's and a client's own. */
export const stepOp = (op: Op, st: FlowStep, file: string): Op =>
  st.action === 'mock' || st.action === 'network'
    ? { ...op, handler: (args) => inBy(`flow ${basename(file)}`, () => op.handler(args)) }
    : op;

/**
 * After a `mock` step: the rules it added are the run's, taken out at its end. Those a file made, a recording's among
 * them, go after the rules the flow's own `mock` lines add, so that a flow's own rule wins over them.
 */
export function afterMock(st: FlowStep, at: StepPlace, own: string, added: string[] = []) {
  if (st.args.request !== undefined) return void at.mocked.push(own);
  at.mocked.push(...added);
  at.made.push(...added);
}

/**
 * What the run sets before its first step (`FirstNetwork`): its file's rules by `act`, as the step `mock from=` that
 * says them, or a capture by the probe for the app the run drives, which restarts it where none runs.
 */
export async function firstNetwork(
  s: Session,
  file: string,
  first: FirstNetwork | undefined,
  act: (st: FlowStep) => Promise<unknown>,
) {
  if (!first) return;
  if (first.from === undefined && first.unmatched === undefined) {
    await probeCapture(s, s.appId, 'a recording', true);
    return;
  }
  const args = {
    ...(first.from !== undefined && { from: first.from }),
    ...(first.unmatched && { unmatched: first.unmatched }),
  };
  await act({ action: 'mock', line: 0, flags: [], args, file });
}
