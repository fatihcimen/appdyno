import { flowText, mapStrings, parseFlow, type Flow, type RunRecord } from '@appdyno/flows';

/** The flow a reproduction's steps were saved as: a folder that holds it is a reproduction's. */
export const REPRO_FLOW = 'repro.flow';

const HIDDEN = '•••';

/** A line a run's record keeps, read back as its step, with the names `flow` declares, which the line may use. */
function stepOf(flow: Flow, line: string) {
  const names = [
    ...flow.params.map((n) => `param ${n}`),
    ...flow.secrets.map((n) => `secret ${n}`),
  ];
  try {
    return parseFlow([...names, line].join('\n')).steps[0];
  } catch {
    return undefined;
  }
}

/**
 * A reproduction's flow as it may leave its folder, on its page or in a copy: each step its replay ran as the replay's
 * record has it, with what that run hid, a listed secret or one the flow declares, whose value only the run knew; a
 * step the replay did not reach with every text of it hidden, as nothing says which of them is a secret. Its header
 * stays, as it holds names. None where the file does not read as a flow.
 */
export function sharedFlow(text: string, r: RunRecord | undefined): string | undefined {
  let flow: Flow;
  try {
    flow = parseFlow(text);
  } catch {
    return undefined;
  }
  const ran = new Map<number, string>();
  for (const c of r?.cases ?? []) {
    for (const st of c.steps ?? []) ran.set(st.line, st.step);
    // a setup's or a teardown's line is one of another file
    const failed = c.attempts.at(-1)?.failure;
    if (failed?.step && failed.line !== undefined && !failed.phase)
      ran.set(failed.line, failed.step);
  }
  const steps = flow.steps.map((st) => {
    const said = ran.get(st.line);
    const seen = said === undefined ? undefined : stepOf(flow, said);
    return seen?.action === st.action ? { ...seen, line: st.line } : mapStrings(st, () => HIDDEN);
  });
  return flowText({ ...flow, steps });
}
