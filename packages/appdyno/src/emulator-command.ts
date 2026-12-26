import { parseArgs } from 'node:util';
import { avdDir, setAvdLean } from '@appdyno/driver-android';
import { COMMANDS, usage } from './usage.js';

type Say = (line: string) => void;

/** What a Quick Boot snapshot of the AVD does once it starts with RAM of another size, as emulator 37.2.12 was seen to. */
const SNAPSHOT =
  'a Quick Boot snapshot saved at another RAM size does not load then: the emulator boots it cold, and saves nothing over it';

/**
 * `appdyno emulator lean <avd> [--undo]`: an AVD a person names, theirs too, starts lean from its next start by
 * appdyno, as one appdyno makes does, or as before again. Only the mark in the AVD's folder is written or removed:
 * nothing on the device changes, and it is never done by itself.
 */
export function emulatorCommand(args: string[], say: Say = console.log, err: Say = console.error) {
  const [verb, ...rest] = args;
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: COMMANDS['emulator lean'].flags,
  });
  const [avd] = positionals;
  if (verb !== 'lean' || !avd || positionals.length > 1) {
    err(usage('emulator lean'));
    return 2;
  }
  const undo = values.undo === true;
  const change = setAvdLean(avdDir(), avd, undo);
  if (change.why !== undefined) {
    err(`${avd}: ${change.why}, so nothing changed`);
    return 1;
  }
  if (undo)
    say(
      change.changed
        ? `${avd} starts as before from its next start by appdyno: with its window, its sound and the RAM the emulator gives it`
        : `${avd} was not lean, so nothing changed`,
    );
  else if (!change.changed) say(`${avd} is lean already, so nothing changed`);
  else {
    say(`${avd} starts lean from its next start by appdyno, with ${change.flags?.join(' ') ?? ''}`);
    say(SNAPSHOT);
  }
  return 0;
}
