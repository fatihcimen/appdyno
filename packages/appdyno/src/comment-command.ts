import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { ServerContext } from '@appdyno/ops';
import { isSampleCount, writeComment } from '@appdyno/perf';
import { COMMANDS, usage } from './usage.js';

type Opens = (values: { measurements?: string; 'min-samples'?: string }) => ServerContext;

/** `perf comment`: no device, and nothing is posted: what the gate kept, as a file for the person's own CI. */
export async function commentCommand(
  args: string[],
  context: Opens,
  err: (line: string) => void,
): Promise<number> {
  const { values } = parseArgs({ args, options: COMMANDS['perf comment'].flags });
  const least = values['min-samples'];
  if (!values.out || (least !== undefined && !isSampleCount(least))) {
    err(usage('perf comment'));
    return 2;
  }
  const ctx = context(values);
  const only = {
    ...(values.app && { app: values.app }),
    ...(values.scenario && { scenario: values.scenario }),
    ...(values['device-class'] && { deviceClass: values['device-class'] }),
  };
  const { measurementsDir, perfDir, options } = ctx;
  const out = resolve(values.out);
  const file = await writeComment(measurementsDir, perfDir, out, only, options.minSamples);
  ctx.close();
  console.log(file);
  return 0;
}
