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

/** The edits from `a` to `b`: a letter put in, left out or changed, or two beside each other the wrong way round. */
function edits(a: string, b: string) {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const at = (r: number[], k: number) => r[k] ?? Number.POSITIVE_INFINITY;
      const swapped = a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(
        Math.min(
          at(last, j) + 1,
          at(row, j - 1) + 1,
          at(last, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
          swapped ? at(before, j - 2) + 1 : Number.POSITIVE_INFINITY,
        ),
      );
    }
    before = last;
    last = row;
  }
  return last[b.length] ?? Number.POSITIVE_INFINITY;
}

/** The command `typed` was meant for: one a few letters off, else one that has it as a word of its name. */
function nearest(typed: string, known: string[]) {
  const word = typed.toLowerCase().replaceAll('_', '-');
  const near = known
    .map((name) => ({ name, off: edits(word, name) }))
    .filter(({ name, off }) => off <= Math.floor(Math.min(word.length, name.length) / 3))
    .toSorted((a, b) => a.off - b.off)[0];
  return near?.name ?? known.find((name) => name.split('-').includes(word));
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
