import { nearest } from '@appdyno/cli';
import type { Op } from '@appdyno/ops';
import { COMMANDS } from './usage.js';

/** What `appdyno` alone says: the commands a person starts with. */
export const FIRST_LOOK = `usage: appdyno <command> [flags]

Start         install   add appdyno to the agents on this Mac
              demo      a sample app with a bug in it, to try appdyno on
              hub       every device of this Mac in one window
              doctor    what this Mac is missing, and how to get it
              devices   the devices connected now
Test          test      run your flows, with a report
              run-flow  run or record one flow
Measure       perf      hold a build's speed to its baseline
For an agent  mcp       the server your agent starts by itself

appdyno <command> --help says what one takes; appdyno help --all lists them all.`;

/** The help the words ask for: the first look, the whole, or a command's own, as the words that ask that command. */
export function askedHelp(command: string | undefined, rest: string[]) {
  if (command !== undefined && !['help', '--help', '-h'].includes(command)) return undefined;
  if (rest.includes('--all')) return 'whole' as const;
  return command === 'help' && rest.length > 0 ? [...rest, '--help'] : ('first' as const);
}

/** The refusal of a command there is none of; undefined for one there is. */
export function noCommand(typed: string, ops: Record<string, Op>) {
  const known = [
    ...new Set([
      ...Object.keys(COMMANDS).map((n) => n.split(' ')[0] ?? n),
      ...Object.keys(ops).map((n) => n.replaceAll('_', '-')),
    ]),
  ];
  if (known.includes(typed)) return undefined;
  const meant = nearest(typed, known);
  return `no command ${typed}. ${meant ? `Did you mean ${meant}? ` : ''}appdyno help --all lists them all.`;
}
