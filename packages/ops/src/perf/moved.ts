import { type CpuProfile } from '@appdyno/core';
import { functionDiff, loadMeasurement } from '@appdyno/perf';
import { reply, ToolError } from '../tool.js';
import { hintSaid } from '../listed.js';

/** A CPU profile kept in the store, by the id its measure answered. */
async function profileOf(dir: string, id: string | undefined) {
  const held = id ? await loadMeasurement(dir, id) : undefined;
  if (held?.kind !== 'cpu-profile')
    throw new ToolError(
      `give from and to: the ids ${hintSaid('measure_performance cpu')} answered${id ? `; ${id} is no profile kept here` : ''}`,
      'NOT_FOUND',
    );
  return held.value as CpuProfile;
}

/** The functions whose share of the CPU moved between two profiles, the most first. */
export async function movedFunctions(
  dir: string,
  from: string | undefined,
  to: string | undefined,
) {
  const functions = functionDiff(await profileOf(dir, from), await profileOf(dir, to));
  const lines = functions.map(
    (f) => `${f.changeMs > 0 ? '+' : ''}${f.changeMs} ${f.symbol} (${f.beforeMs} to ${f.afterMs})`,
  );
  return reply(
    [
      `functions, ms of CPU in each second, ${String(from)} to ${String(to)}:`,
      ...(lines.length
        ? lines.slice(0, 15)
        : ['no function moved past the floor of 20 ms a second and a quarter of itself']),
    ].join('\n'),
    { failed: false, exitCode: 0, reports: [], functions: functions.slice(0, 50) },
  );
}
