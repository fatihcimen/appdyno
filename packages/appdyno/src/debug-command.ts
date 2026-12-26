import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import type { DeviceProvider } from '@appdyno/core';
import { holdDebugger } from '@appdyno/ops';
import { DeviceError, ERROR_CODES } from '@appdyno/protocol';
import { z } from 'zod';
import { COMMANDS } from './usage.js';

/** What a debug action takes as its one plain word, as a person types it. */
const PLAIN: Readonly<Record<string, string>> = {
  break: '--at',
  clear: '--at',
  evaluate: '--expression',
};

/** `debug break Cart.swift:31 --hits 2` as the operation reads it: `break --at Cart.swift:31 --hits 2`. */
export function debugWords([action = '', ...rest]: string[]) {
  const flag = PLAIN[action];
  // each flag here takes a value but these: the word after one of the others is no plain one
  const plain = rest.findIndex(
    (w, i) => !w.startsWith('--') && !(i > 0 && /^--(?!yes$|share$|full$)/.test(rest[i - 1] ?? '')),
  );
  if (!flag || plain < 0) return [action, ...rest];
  return [action, ...rest.toSpliced(plain, 0, flag)];
}

/** The holder's one line: nothing where it is attached, or why it could not be. */
const Said = z.object({
  code: z.enum(ERROR_CODES).optional(),
  message: z.string().optional(),
  hint: z.string().optional(),
});

/**
 * Starts the process that holds a debugger past the command that asked for it, by this tool's own command line, and
 * returns once it is attached. It outlives its terminal: a debugger is let go by a command, or by its time.
 */
export const holderBy =
  ([command = '', ...words]: string[]) =>
  (serial: string, app: string) =>
    new Promise<void>((attached, refuse) => {
      const holder = spawn(
        command,
        [...words, 'debug', 'hold', '--device', serial, '--app', app],
        // a process group of its own: a Ctrl-C at the terminal ends the command alone
        { detached: true, stdio: ['ignore', 'pipe', 'ignore'] },
      );
      const ended = () =>
        refuse(
          new DeviceError(
            'INTERNAL',
            'the process that holds the debugger ended before it was attached',
          ),
        );
      let line = '';
      holder.once('error', ended);
      holder.stdout.once('close', ended);
      holder.stdout.setEncoding('utf8').on('data', (part: string) => {
        line += part;
        if (!line.includes('\n')) return;
        const { code, message, hint } = Said.parse(JSON.parse(line));
        if (code) refuse(new DeviceError(code, message ?? code, hint));
        else attached();
        holder.stdout.destroy();
        holder.unref();
      });
    });

/** `debug hold`, between this tool's own processes: a debugger on the app, until a command lets it go or its time does. */
export async function holdCommand(args: string[], providers: DeviceProvider[]) {
  const { device = '', app = '' } = parseArgs({ args, options: COMMANDS.debug.flags }).values;
  const say = (said: z.infer<typeof Said>) => console.log(JSON.stringify(said));
  const provider = providers.findLast((p) => p.handles(device));
  try {
    if (!provider) throw new DeviceError('NOT_FOUND', `no device ${device}`);
    const { ended, letGo } = await holdDebugger(provider.open(device), app);
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const)
      process.once(signal, () => void letGo());
    say({});
    await ended;
    return 0;
  } catch (e) {
    const { code, message, hint } = e as DeviceError;
    say({ code: ERROR_CODES.includes(code) ? code : 'INTERNAL', message, ...(hint && { hint }) });
    return 1;
  }
}
