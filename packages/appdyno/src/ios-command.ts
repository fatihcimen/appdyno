import { parseArgs } from 'node:util';
import { hostMust } from '@appdyno/core';
import {
  buildCheckoutAgain,
  iosProducts,
  keptTeam,
  listPhones,
  pruneIosBuilds,
  signPhoneRunner,
  teamIdOf,
  teamWords,
  xcodeTeams,
  type XcodeTeam,
} from '@appdyno/driver-apple';
import { COMMANDS, usage } from './usage.js';

type Say = (line: string) => void;

/**
 * `appdyno ios team [<id>|--forget]`: the team that signs the iPhone runner, by its id alone. With nothing, what is
 * kept and what Xcode holds; with an id, kept; `--forget`, forgotten.
 */
export async function iosTeamCommand(
  args: string[],
  say: Say = console.log,
  env: NodeJS.ProcessEnv = process.env,
  teams: () => Promise<XcodeTeam[] | undefined> = xcodeTeams,
) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['ios team'].flags,
  });
  if (values.forget) {
    const had = keptTeam.read();
    keptTeam.forget();
    say(had ? `forgot team ${had.team}` : 'no team was kept');
    return 0;
  }
  const held = await teams();
  const [given] = positionals;
  if (given) {
    const id = teamIdOf(given);
    keptTeam.write(id);
    const there = held?.find((t) => t.id === id);
    say(`the iPhone runner is signed with ${teamWords(there ?? { id })} from now on`);
    if (held && !there)
      say("Xcode's accounts do not hold it: add its Apple ID in Xcode, Settings, Accounts");
    return 0;
  }
  const kept = keptTeam.read();
  say(`kept: ${kept ? `${kept.team}, chosen ${kept.chosen}` : 'none'}`);
  if (env.APPDYNO_IOS_TEAM)
    say(`APPDYNO_IOS_TEAM: ${env.APPDYNO_IOS_TEAM}, which comes before the kept one`);
  say(
    held === undefined
      ? "Xcode's teams: cannot be read here; name one by its id"
      : held.length
        ? `Xcode's teams: ${held.map(teamWords).join(', ')}`
        : "Xcode's teams: none. Add an Apple ID in Xcode, Settings, Accounts (a free one will do)",
  );
  return 0;
}

/**
 * `appdyno ios build`: both runners now, so a device session never waits for one, a checkout's built again where its
 * sources changed since; then the runner signed for each iPhone on a cable, which is from then on driven by it. Exit 1
 * when a phone could not be signed.
 */
async function iosBuildCommand(args: string[], say: Say) {
  if (parseArgs({ args, options: COMMANDS['ios build'].flags }).values['no-fetch'])
    process.env.APPDYNO_NO_FETCH = '1';
  for (const kind of ['simulator', 'device'] as const) {
    const again = await buildCheckoutAgain(kind);
    const products = (await iosProducts(kind)) ?? 'no packaged sources';
    say(`${kind}: ${products}${again ? ' (built again: ios/ had changed since)' : ''}`);
  }
  say(`older builds removed: ${await pruneIosBuilds()}`);
  let failed = 0;
  for (const { udid } of await listPhones().catch(() => []))
    say(
      `iPhone ${udid}: ${await signPhoneRunner(udid).catch((e: unknown) => {
        failed++;
        const d = e as { message?: string; hint?: string };
        return `not signed: ${d.message ?? String(e)}${d.hint ? `\n  ${d.hint}` : ''}`;
      })}`,
    );
  return failed ? 1 : 0;
}

/** `appdyno ios build|team`. */
export function iosCommand(args: string[], say: Say = console.log, err: Say = console.error) {
  const [verb, ...rest] = args;
  if (verb !== 'build' && verb !== 'team') {
    err(`${usage('ios build')}\n${usage('ios team')}`);
    return Promise.resolve(2);
  }
  hostMust('iOS');
  return verb === 'build' ? iosBuildCommand(rest, say) : iosTeamCommand(rest, say);
}
