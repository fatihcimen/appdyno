import { parseArgs, type ParseArgsConfig } from 'node:util';
import { figmaToken, forgetFigmaFrames, keptFigmaFrames, lastFigmaAnswer } from '@appdyno/core';
import { terminalUse, type Use } from './passcode-command.js';
import { COMMANDS, usage } from './usage.js';

const NO_ARGUMENT =
  'A token is never a flag or an argument, which other programs can read: type it when asked, or pipe it in.';

const VERBS = ['token', 'status', 'forget'] as const;
type Verb = (typeof VERBS)[number];
const isVerb = (word: string | undefined): word is Verb => VERBS.some((v) => v === word);

/** Bytes as a person reads them. */
const sizeOf = (bytes: number) =>
  bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} kB` : `${(bytes / 1e6).toFixed(1)} MB`;

/** What `status` says: whether one is saved, Figma's last answer, the frames kept. Never the token. */
async function statusLines() {
  const saved = await figmaToken().has();
  const last = lastFigmaAnswer();
  const { frames, bytes } = keptFigmaFrames();
  const at = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  return [
    saved
      ? 'token: saved in the login Keychain'
      : 'token: none saved; appdyno figma token saves one from standard input',
    last
      ? `last answer: ${last.status === 0 ? 'none, Figma was not reached' : String(last.status)} at ${at(last.at)}: ${last.said}`
      : 'last answer: none yet',
    `cache: ${frames} frame${frames === 1 ? '' : 's'}, ${sizeOf(bytes)}`,
  ];
}

/** Saves the token a person types unseen or pipes in, and says only that it did; `forget` deletes it. */
async function tokenCommand(forget: boolean, use: Use) {
  if (forget) {
    use.say((await figmaToken().forget()) ? 'Forgotten' : 'No token was saved');
    return 0;
  }
  const value = (use.ask ? await use.ask('Figma token: ') : await use.line()).trim();
  if (!value) {
    use.say('No token was given: none is saved.');
    return 1;
  }
  await figmaToken().save(value);
  use.say('Saved');
  return 0;
}

/**
 * `appdyno figma token|status|forget`: Figma's token saved as a passcode is, by a hidden prompt or a line of standard
 * input, never by an argument; what Figma last said and the frames kept, with nothing of the token.
 */
export async function figmaCommand(args: string[], use: Use = terminalUse()) {
  const [verb, ...rest] = args;
  if (!isVerb(verb)) {
    use.say(usage('figma'));
    return 2;
  }
  const name = `figma ${verb}` as const;
  const options: ParseArgsConfig['options'] = COMMANDS[name].flags;
  let parsed;
  try {
    parsed = parseArgs({ args: rest, allowPositionals: true, options });
  } catch {
    // in words of its own: what was given may be the token
    use.say(verb === 'token' ? NO_ARGUMENT : usage(name));
    return 2;
  }
  const { values, positionals } = parsed;
  if (positionals.length > 0 || (verb === 'forget' && values.cache !== true)) {
    use.say(verb === 'token' ? NO_ARGUMENT : usage(name));
    return 2;
  }
  const done = async () => {
    if (verb === 'token') return tokenCommand(values.forget === true, use);
    if (verb === 'status') for (const line of await statusLines()) use.say(line);
    else {
      const { frames, bytes } = forgetFigmaFrames();
      use.say(
        `Deleted ${frames} frame${frames === 1 ? '' : 's'} kept from Figma, ${sizeOf(bytes)}`,
      );
    }
    return 0;
  };
  // a refusal's own words, none of them the token
  return done().catch((e: unknown) => {
    use.say((e as Error).message);
    return 1;
  });
}
