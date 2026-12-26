import { parseArgs } from 'node:util';
import { cliSessionFile } from '@appdyno/cli';
import { goalText, PATH_IDS } from '@appdyno/hub';
import type { ServerContext } from '@appdyno/ops';
import { COMMANDS, usage } from './usage.js';

/**
 * `goal <name>`: a goal's steps for the device and app in use, as its MCP prompt gives them, for a client that has no
 * prompts. The device is the folder's, as for every command.
 */
export async function goalCommand(
  args: string[],
  context: (values: { device?: string }, remember: string) => ServerContext,
  err: (s: string) => void,
) {
  const { values, positionals } = parseArgs({
    args,
    options: COMMANDS.goal.flags,
    allowPositionals: true,
  });
  const [name, ...more] = positionals;
  if (!name || more.length > 0 || !(PATH_IDS as readonly string[]).includes(name)) {
    err(usage('goal'));
    return 2;
  }
  const ctx = context(values.device ? { device: values.device } : {}, cliSessionFile());
  try {
    console.log(await goalText(ctx, name, values));
    return 0;
  } finally {
    ctx.close();
  }
}
