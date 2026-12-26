import { parseArgs } from 'node:util';
import { takeFlag } from '@appdyno/cli';
import { hostMust, leanTurns, leanWords } from '@appdyno/core';
import {
  LEAN_FEATURES,
  setLean,
  Simctl,
  simulatorFeatures,
  type LeanChange,
  type Simulator,
} from '@appdyno/driver-apple';
import { changeAsked, featureLines, leanAsked, sayDevice } from './features-said.js';
import { COMMANDS, usage } from './usage.js';

type Say = (line: string) => void;

/** The simulator a person names, by its id or its whole name: a name two share is refused, naming both. */
async function simulatorNamed(simctl: Simctl, named: string): Promise<Simulator> {
  const all = await simctl.listNow();
  const byId = all.find((s) => s.udid === named.toUpperCase());
  if (byId) return byId;
  const byName = all.filter((s) => s.name === named);
  const [one, other] = byName;
  if (one && !other) return one;
  throw new Error(
    byName.length
      ? `${String(byName.length)} simulators are named ${named}: ${byName.map((s) => s.udid).join(', ')}; name one by its id`
      : `no simulator ${named} on this Mac (xcrun simctl list devices)`,
  );
}

/** Jobs of the list, by what each group of it serves. */
const byGroup = (change: LeanChange, changed: string[]) =>
  (change.list?.off ?? []).flatMap((g) => {
    const jobs = g.jobs.filter((j) => changed.includes(j));
    return jobs.length ? [`  ${g.serves}: ${jobs.join(', ')}`] : [];
  });

const jobs = (n: number) => (n === 1 ? '1 job' : `${String(n)} jobs`);

/** What changed on one simulator, in lines, each job by its label. */
function changeLines(who: string, change: LeanChange, asked: { keep?: string; undo?: boolean }) {
  const when = change.booted
    ? 'once it is shut down and booted again, as a running one keeps its services'
    : 'as it boots next';
  const { off, on, back, lacks } = change;
  const turned = [
    ...(off.length ? [`${who}: ${jobs(off.length)} turned off, ${when}:`] : []),
    ...byGroup(change, off),
    ...(on.length ? [`${who}: ${jobs(on.length)} turned on again, ${when}:`] : []),
    ...byGroup(change, on),
  ];
  const still = asked.undo
    ? 'none of the list is off'
    : asked.keep === undefined
      ? 'all of the list is off already'
      : 'each feature is as asked already';
  return [
    ...(turned.length || back.length ? turned : [`${who}: ${still}, so nothing changed`]),
    ...(back.length
      ? [
          `${who}: ${jobs(back.length)} an earlier appdyno turned off turned on again, ${when}: ${back.join(', ')}`,
        ]
      : []),
    ...(lacks.length ? [`not in ${change.runtime}, so left alone: ${lacks.join(', ')}`] : []),
  ];
}

/**
 * `appdyno simulator lean <udid|name> [--keep a,b] [--undo]`: the lean list's jobs turned off on any simulator a person
 * names, theirs too, but for those of the features kept, or on again; only those, and it says which. Never by itself: a
 * simulator appdyno makes is lean as it is made.
 */
async function lean(args: string[], say: Say, err: Say, simctl: Simctl) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['simulator lean'].flags,
  });
  const [named] = positionals;
  const ask = leanAsked(values);
  if (!named || positionals.length > 1 || !ask) {
    err(usage('simulator lean'));
    return 2;
  }
  hostMust('iOS');
  const sim = await simulatorNamed(simctl, named);
  const change = await setLean(simctl, sim, ask);
  const who = `${sim.name} (${change.runtime})`;
  if (!change.list) {
    err(`${who}: ${change.runtime} has no lean list here, so nothing changed`);
    return 1;
  }
  for (const line of changeLines(who, change, values)) say(line);
  return 0;
}

/**
 * `appdyno simulator features [udid|name] [--on a,b] [--off a,b] [--json]`: what a lean simulator has off, by the names
 * `--keep` takes, and of one named, how each stands on it, as its launchd's store has it, once those asked are changed.
 */
async function features(args: string[], say: Say, err: Say, simctl: Simctl) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['simulator features'].flags,
  });
  const [named] = positionals;
  const ask = changeAsked(values);
  if (positionals.length > 1 || (ask && !named)) {
    err(usage('simulator features'));
    return 2;
  }
  if (!named) {
    if (values.json) say(JSON.stringify({ features: LEAN_FEATURES }, null, 2));
    else for (const line of featureLines(LEAN_FEATURES)) say(line);
    return 0;
  }
  hostMust('iOS');
  const sim = await simulatorNamed(simctl, named);
  if (ask) await setLean(simctl, sim, ask);
  const device = await simulatorFeatures(simctl, sim);
  return sayDevice(device, 'boot', values.json === true, { say, err });
}

/** `appdyno simulator lean` and `appdyno simulator features`. */
export async function simulatorCommand(
  args: string[],
  say: Say = console.log,
  err: Say = console.error,
  simctl = new Simctl(),
) {
  const [verb, ...rest] = args;
  if (verb === 'lean') return lean(rest, say, err, simctl);
  if (verb === 'features') return features(rest, say, err, simctl);
  err(usage('simulator '));
  return 2;
}

/**
 * A person's words for the device `manage-simulator create` makes, which no tool takes: `--full`, nothing off, and
 * `--keep a,b`, those features on. They are said by the variables a device is made by, as the runner's products are looked
 * for far from here. The variable may name another kind's features, as one server makes both; a person's own may not.
 */
export function takeFull(command: string | undefined, rest: string[]) {
  if (command !== 'manage-simulator') return;
  const full = rest.indexOf('--full');
  if (full >= 0) {
    rest.splice(full, 1);
    process.env.APPDYNO_FULL_SIMULATORS = '1';
  }
  if (!rest.includes('--keep')) return;
  const keep = takeFlag(rest, 'keep');
  if (full >= 0 || keep === undefined || keep.startsWith('--'))
    throw new Error(
      full >= 0
        ? '--full keeps every feature on, so --keep has nothing to say beside it'
        : '--keep needs the features that stay on, as siri,widgets (appdyno simulator features lists them)',
    );
  const android = /^android/i.test(rest[rest.indexOf('--name') + 1] ?? '');
  leanTurns(android ? 'emulator' : 'simulator', { keep: leanWords(keep) });
  process.env.APPDYNO_KEEP_FEATURES = keep;
}
