import { readFileSync, writeFileSync } from 'node:fs';
import type { Device, WindowControl } from '@appdyno/core';
import { composeFlow, nameStep, parseFlow, stepLine, type Flow } from '@appdyno/flows';
import {
  flagged,
  keepRecording,
  loadRecording,
  ownReach,
  readFlow,
  type ServerContext,
} from '@appdyno/ops';
import type { WindowSession } from './controls.js';
import { flowRows, type FlowRow } from './flow-words.js';

/**
 * A step of the Flow pane named by a person: `as=` on its line of the file the pane shows, or on the step of the
 * recording under way. A name passes the checks a run makes, in the whole flow the file runs, or nothing is written
 * and the window says why.
 */
export function windowNaming(
  ctx: ServerContext,
  device: Device,
  session: () => Pick<WindowSession, 'tell'>,
  inOrder: (work: () => Promise<void>) => Promise<void>,
  /** The steps in a person's words, with their times where they are the recording's. */
  rowsOf: (flow: Flow, recorded: boolean) => FlowRow[] = (flow) => flowRows(flow, new Map()),
) {
  const say = (text: string) => session().tell({ op: 'note', text });
  const show = (flow: Flow, on: boolean, file?: string) =>
    session().tell({
      op: 'flow',
      on,
      starting: false,
      lines: flow.steps.map(stepLine),
      look: flagged(flow),
      steps: rowsOf(flow, on),
      ...(file && { file }),
    });

  const inFile = (file: string, at: number, name: string) => {
    const text = nameStep(readFileSync(file, 'utf8'), at, name);
    // a person's own file, named in the pane: read where it is, as their command line would
    readFlow(file, ownReach(ctx.policy), text);
    writeFileSync(file, text);
    show(parseFlow(text), false, file);
  };

  const inRecording = (at: number, name: string) =>
    inOrder(() => {
      const r = loadRecording(ctx, device.serial);
      const step = r?.state.running ? r.state.steps[at] : undefined;
      if (!r || !step) throw new Error('That step is no longer in the recording');
      const text = nameStep(r.text(), at, name);
      composeFlow('the recording', () => parseFlow(text));
      r.state.steps[at] = { ...step, id: name || undefined };
      keepRecording(r);
      show(r.flow(), true);
      return Promise.resolve();
    });

  return {
    onWindow(m: WindowControl): boolean {
      if (m.op !== 'control' || m.name !== 'nameStep') return false;
      const as = m.as.trim();
      Promise.resolve()
        .then(() => (m.file ? inFile(m.file, m.step - 1, as) : inRecording(m.step - 1, as)))
        .catch((e: unknown) => say(e instanceof Error ? e.message : String(e)));
      return true;
    },
  };
}
