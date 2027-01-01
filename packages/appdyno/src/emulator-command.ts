import { leanWords } from '@appdyno/core';
import {
  Adb,
  AVD_FEATURES,
  avdDir,
  emulatorFeatures,
  setAvdLean,
  setEmulatorFeatures,
} from '@appdyno/driver-android';
import { parseArgs } from './args.js';
import { changeAsked, featureLines, leanAsked, sayDevice } from './features-said.js';
import { COMMANDS, usage } from './usage.js';

type Say = (line: string) => void;

/** What a Quick Boot snapshot of the AVD does once it starts with RAM of another size, as emulator 37.2.12 was seen to. */
const SNAPSHOT =
  'a Quick Boot snapshot saved at another RAM size does not load then: the emulator boots it cold, and saves nothing over it';

/**
 * `appdyno emulator lean <avd> [--keep a,b] [--undo]`: an AVD a person names, theirs too, starts lean from its next start by
 * appdyno, as one appdyno makes does, but for the features kept, or as before again. Only the mark in the AVD's folder is
 * written or removed: nothing on the device changes, and it is never done by itself.
 */
function lean(args: string[], say: Say, err: Say) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['emulator lean'].flags,
  });
  const [avd] = positionals;
  const ask = leanAsked(values);
  if (!avd || positionals.length > 1 || !ask) {
    err(usage('emulator lean'));
    return 2;
  }
  const { changed, flags = [], why, hint } = setAvdLean(avdDir(), avd, ask);
  if (why !== undefined) {
    err(`${avd}: ${why}, so nothing changed`);
    if (hint) err(`${hint}: --keep memory`);
    return 1;
  }
  const already = values.undo ? 'was not lean' : `is ${values.keep ? 'as asked' : 'lean'} already`;
  if (!changed) say(`${avd} ${already}, so nothing changed`);
  else if (!flags.length)
    say(
      `${avd} starts as before from its next start by appdyno: with its window, its sound and the RAM the emulator gives it`,
    );
  else {
    const but = values.keep ? ` but for ${leanWords(values.keep).join(', ')}` : '';
    say(`${avd} starts lean${but} from its next start by appdyno, with ${flags.join(' ')}`);
    if (flags.includes('-lowram')) say(SNAPSHOT);
  }
  return 0;
}

/**
 * `appdyno emulator features [avd] [--on a,b] [--off a,b] [--json]`: what a lean emulator does without, by the names `--keep`
 * takes, and of one named, how each stands on it, once those asked are changed.
 */
async function features(args: string[], say: Say, err: Say, adb: Adb) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['emulator features'].flags,
  });
  const [named] = positionals;
  const ask = changeAsked(values);
  if (positionals.length > 1 || (ask && !named)) {
    err(usage('emulator features'));
    return 2;
  }
  if (!named) {
    if (values.json) say(JSON.stringify({ features: AVD_FEATURES }, null, 2));
    else for (const line of featureLines(AVD_FEATURES)) say(line);
    return 0;
  }
  const device = await (ask ? setEmulatorFeatures(adb, named, ask) : emulatorFeatures(adb, named));
  return sayDevice(device, 'start', values.json === true, { say, err });
}

/** `appdyno emulator lean` and `appdyno emulator features`. */
export async function emulatorCommand(
  args: string[],
  say: Say = console.log,
  err: Say = console.error,
  adb = new Adb(),
) {
  const [verb, ...rest] = args;
  if (verb === 'lean') return lean(rest, say, err);
  if (verb === 'features') return features(rest, say, err, adb);
  err(usage('emulator '));
  return 2;
}
