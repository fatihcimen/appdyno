import { parseArgs } from 'node:util';
import { hostMust } from '@appdyno/core';
import { setLean, Simctl, type LeanChange, type Simulator } from '@appdyno/driver-apple';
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

/** The jobs changed, by what each group of the list serves. */
const byGroup = (change: LeanChange) =>
  (change.list?.off ?? []).flatMap((g) => {
    const jobs = g.jobs.filter((j) => change.changed.includes(j));
    return jobs.length ? [`  ${g.serves}: ${jobs.join(', ')}`] : [];
  });

/**
 * `appdyno simulator lean <udid|name> [--undo]`: the lean list's jobs turned off on any simulator a person names, theirs
 * too, or on again; only those, and it says which. Never by itself: a simulator appdyno makes is lean as it is made.
 */
export async function simulatorCommand(
  args: string[],
  say: Say = console.log,
  err: Say = console.error,
  simctl = new Simctl(),
) {
  const [verb, ...rest] = args;
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: COMMANDS['simulator lean'].flags,
  });
  const [named] = positionals;
  if (verb !== 'lean' || !named || positionals.length > 1) {
    err(usage('simulator lean'));
    return 2;
  }
  hostMust('iOS');
  const sim = await simulatorNamed(simctl, named);
  const undo = values.undo === true;
  const change = await setLean(simctl, sim, undo);
  const who = `${sim.name} (${change.runtime})`;
  if (!change.list) {
    err(`${who}: ${change.runtime} has no lean list here, so nothing changed`);
    return 1;
  }
  const when = change.booted
    ? 'once it is shut down and booted again, as a running one keeps its services'
    : 'as it boots next';
  const { changed, back } = change;
  if (changed.length || !back.length)
    say(
      changed.length
        ? `${who}: ${String(changed.length)} jobs turned ${undo ? 'on again' : 'off'}, ${when}:`
        : `${who}: ${undo ? 'none of the list is off' : 'all of the list is off already'}, so nothing changed`,
    );
  for (const line of byGroup(change)) say(line);
  if (back.length)
    say(
      `${who}: ${back.length === 1 ? '1 job' : `${String(back.length)} jobs`} an earlier appdyno turned off turned on again, ${when}: ${back.join(', ')}`,
    );
  if (change.lacks.length)
    say(`not in ${change.runtime}, so left alone: ${change.lacks.join(', ')}`);
  return 0;
}

/**
 * A person's word for the simulator `manage-simulator create` makes, which no tool takes: every service on. It is said
 * by the variable a simulator is made by, as the runner's products are looked for far from here.
 */
export function takeFull(command: string | undefined, rest: string[]) {
  const at = command === 'manage-simulator' ? rest.indexOf('--full') : -1;
  if (at < 0) return;
  rest.splice(at, 1);
  process.env.APPDYNO_FULL_SIMULATORS = '1';
}
