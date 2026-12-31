import { LOOKS_ONLY, type Step } from './step-schemas.js';
import { BESIDE_A_PERSON } from './tool-kinds.js';
import { onlyReads, WORDS, type Dispatched, type Op } from './tool.js';

type Ran = { tool: string } & (
  { st: Step } | { st?: undefined; op: Op; args: Record<string, unknown> }
);

/** Whether a step may have changed the device: no look, no wait, and no tool that touches nothing on it. */
const acts = (p: Ran) =>
  p.st
    ? !LOOKS_ONLY.has(p.st.action)
    : !onlyReads(p.op) && !p.op.readsOnly?.(p.args) && !BESIDE_A_PERSON.has(p.tool);

/**
 * A refusal of the step after `ran`, where one of those acted: the call touched the app, whatever that step says of itself.
 * Its own "no touch was sent" would read as the call's, and an agent that sends all of it again orders twice.
 */
export function afterSteps(said: string, own: Dispatched | undefined, ran: readonly Ran[]) {
  const acted = ran.flatMap((p, i) => (acts(p) ? [i + 1] : []));
  if (acted.length === 0) return { said, stood: [], dispatched: own };
  const several = acted.length > 1;
  const which = `${several ? 'steps' : 'step'} ${acted.join(', ').replace(/, (\d+)$/, ' and $1')}`;
  const stand = several ? 'stand' : 'stands';
  return {
    said: said.replace(` (${WORDS.no})`, ''),
    stood: [
      own === false
        ? `step ${ran.length + 1} sent nothing; ${which} did, and ${stand}`
        : `${which} ${several ? 'were' : 'was'} done, and ${stand}`,
    ],
    dispatched: true,
  };
}
