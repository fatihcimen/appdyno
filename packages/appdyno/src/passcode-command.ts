import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import {
  DEFAULT_POLICY,
  forgetPasscode,
  passcodeStatus,
  passcodeStatuses,
  savePasscode,
} from '@appdyno/ops';
import { COMMANDS, usage } from './usage.js';

type Use = {
  /** The passcode as a person types it at this terminal, unseen; none where there is no terminal. */
  ask?: (question: string) => Promise<string>;
  /** The first line of standard input, where it is no terminal: a CI job pipes it from its own secret store. */
  line(): Promise<string>;
  say(line: string): void;
};

const NO_ARGUMENT =
  'A passcode is never a flag or an argument, which other programs can read: type it when asked, or pipe it in.';

/**
 * `appdyno set-device passcode` with anything more, as a word, a flag or JSON, would have the passcode in this process's
 * arguments: refused in these words, for `appdyno passcode` to save or forget it. With the name alone it only says
 * whether one is saved.
 */
export function passcodeAsFlag(command: string | undefined, args: string[]) {
  if (command !== 'set-device' || !args.some((a) => a.includes('passcode'))) return undefined;
  const at = args.indexOf('--device');
  const asked = (at < 0 ? args : args.toSpliced(at, 2)).join(' ');
  return asked === 'passcode' || asked === '--name passcode'
    ? undefined
    : `${NO_ARGUMENT} appdyno passcode set|forget --device S does it.`;
}

/** The terminal this runs in: its question on stderr, and nothing typed shown. */
function terminalUse(): Use {
  const say = (line: string) => console.log(line);
  const line = async () => {
    for await (const first of createInterface({ input: process.stdin })) return first;
    return '';
  };
  if (!process.stdin.isTTY) return { say, line };
  return {
    say,
    line,
    ask: async (question) => {
      process.stderr.write(question);
      // a terminal's line with nowhere to echo to: the keys are read, and none is drawn
      const unseen = new Writable({ write: (_chunk, _encoding, done) => done() });
      const rl = createInterface({ input: process.stdin, output: unseen, terminal: true });
      try {
        return await rl.question('');
      } finally {
        rl.close();
        process.stderr.write('\n');
      }
    },
  };
}

/**
 * `appdyno passcode set|forget|status`: a device's passcode saved as `set_device passcode` saves it, by a hidden prompt
 * or a line of standard input, never by an argument, which every process on this host can read. Nothing says it back.
 */
export async function passcodeCommand(args: string[], use: Use = terminalUse()) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: COMMANDS.passcode.flags });
  } catch {
    // in words of its own: what was given may be the passcode
    use.say(NO_ARGUMENT);
    use.say(usage('passcode'));
    return 2;
  }
  const { device } = parsed.values;
  const [verb, ...more] = parsed.positionals;
  if (more.length > 0) {
    use.say(NO_ARGUMENT);
    return 2;
  }
  try {
    if (verb === 'status' && device === undefined) {
      const all = passcodeStatuses();
      use.say(all.length > 0 ? all.join('\n') : 'no passcode is saved');
      return 0;
    }
    if (device === undefined || (verb !== 'set' && verb !== 'forget' && verb !== 'status')) {
      use.say(usage('passcode'));
      return 2;
    }
    if (verb === 'status') use.say(`${device}: ${passcodeStatus(device)}`);
    else if (verb === 'forget') use.say(await forgetPasscode(device));
    else {
      const value = use.ask ? await use.ask(`Passcode of ${device}: `) : await use.line();
      if (!value) {
        use.say('No passcode was given: none is saved.');
        return 1;
      }
      // the variable that turns it off for a server turns it off here
      const off = process.env.APPDYNO_NO_PASSCODE === '1';
      use.say(
        await savePasscode({ ...DEFAULT_POLICY, ...(off && { passcode: false }) }, device, value),
      );
    }
    return 0;
  } catch (e) {
    use.say((e as Error).message);
    return 1;
  }
}
