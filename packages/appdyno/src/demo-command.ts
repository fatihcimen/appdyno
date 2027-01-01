import { commandsFor } from '@appdyno/cli';
import { kindOf, must, type ListedDevice } from '@appdyno/core';
import { iosSerial, isWatch } from '@appdyno/driver-apple';
import { deviceNamed, opsFor, ToolError, type ServerContext } from '@appdyno/ops';
import { parseArgs } from './args.js';
import { sampleFor, type SampleKind } from './sample.js';
import { COMMANDS } from './usage.js';

const APP = 'dev.appdyno.shop';
/** The shop's page: what its bug is, and how a person builds the app. */
const PAGE = 'https://appdyno.dev/docs/examples/shop/';

/** What a person pastes into their client; `on` names the device, where the agent would find more than one. */
const promptFor = (on?: string) =>
  `${on === undefined ? 'Open' : `On ${on}, open`} ${APP}, buy three bags of coffee beans, and tell me what breaks.`;
/** The line of it in what `demo` prints, for the hub to give its window. */
export const PROMPT = /^((?:Open|On .+, open) dev\.appdyno\.shop, .+)$/gm;

/** What an install says of the app itself, and of the copy it takes the place of. */
const OURS = /^(un)?install(ed|ing) dev\.appdyno\.shop /;

type Say = { out: (line: string) => void; err: (line: string) => void };

const quoted = (word: string) =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;

/** This command as the person here can type it: a run by npx put none on the PATH. */
const self = () => (process.env.npm_command === 'exec' ? 'npx -y appdyno' : 'appdyno');

/** What a person calls the device: a simulator by its name, where no other has it, and anything else by its serial. */
const nameOf = (d: ListedDevice, all: ListedDevice[]) =>
  d.name !== undefined && all.filter((x) => x.name === d.name).length === 1 ? d.name : d.serial;

/** What the shop is on this device; none on an iPhone, whose apps are signed by their owner's own team. */
const sampleOn = (d: ListedDevice): SampleKind | undefined =>
  kindOf(d) === 'simulator' ? 'simulator' : iosSerial(d.serial) ? undefined : 'android';

/** How a person has a simulator or an emulator running: the one made last of each kind, or one to make. */
async function toStart(ctx: ServerContext) {
  const lines: string[] = [];
  for (const { virtual } of ctx.providers) {
    const found = (await virtual?.startable().catch(() => [])) ?? [];
    const [last] = found
      .filter((d) => d.state === 'stopped' && d.bootable !== false)
      .sort((a, b) => (b.made ?? 0) - (a.made ?? 0));
    if (!last) continue;
    const name = found.filter((d) => d.name === last.name).length === 1 ? last.name : last.id;
    lines.push(`  ${self()} manage-simulator boot --name ${quoted(name)}`);
  }
  if (lines.length > 0) return lines;
  return [
    `  ${self()} manage-simulator create --name 'iPhone 17' makes a simulator, on a Mac with Xcode`,
    `  ${self()} manage-simulator create --name android makes an Android emulator`,
    `  ${self()} doctor says what this machine lacks for either`,
  ];
}

/**
 * The device the shop goes to, the one named or else the one that runs, among all that an agent could take; or the exit
 * code, where there is none or more than one, with what a person does said by `err`.
 */
async function deviceFor(ctx: ServerContext, named: string | undefined, err: Say['err']) {
  const all = (await ctx.devices().catch(() => [])).filter(
    (d) => d.state !== 'cloud' && !(kindOf(d) === 'simulator' && isWatch(d.serial)),
  );
  const ready = all.filter((d) => d.ready && ctx.allowed(d.serial));
  const demoOn = (d: ListedDevice) => `  ${self()} demo --device ${quoted(nameOf(d, all))}`;
  // a phone is a person's own: an app is put on one only where they name it
  const running = ready.filter((d) => kindOf(d) !== 'phone');
  // one that is not here is said below, with the devices the shop can go to
  const notHere = (e: unknown) => {
    if (e instanceof ToolError && e.code === 'NOT_FOUND') return named;
    throw e;
  };
  const found = named === undefined ? undefined : await deviceNamed(ctx, named).catch(notHere);
  const [only, other] = found === undefined ? running : all.filter((d) => d.serial === found);
  if (only && !other && sampleOn(only)) return { device: only, ready };
  if (other) {
    for (const line of ['more than one is running: say which', ...running.map(demoOn)]) err(line);
    return 2;
  }
  const start = running.length > 0 ? running.map(demoOn) : await toStart(ctx);
  const phones = ready.filter((d) => kindOf(d) === 'phone' && sampleOn(d));
  for (const line of only
    ? [
        'an iPhone runs only apps signed by your own Apple team, so none can come ready-made',
        'a simulator or an emulator needs no signing:',
        ...start,
        `to have the shop on this iPhone, build it in Xcode, which signs it: ${PAGE}`,
      ]
    : [
        ...(named === undefined ? [] : [`no device here is named ${named}`]),
        ...(running.length > 0
          ? []
          : ['no simulator or emulator is running: start one, then run this again']),
        ...start,
        ...phones.map((d) => `${demoOn(d)} puts it on the phone, ${d.model ?? d.serial}`),
      ])
    err(line);
  return 1;
}

/**
 * `appdyno demo [--device S] [--share]`: the sample shop, with a bug left in, on a device and open, and the words that have an
 * agent find it. Installed and opened by the tools' own commands, as a person would type them.
 */
export async function demoCommand(
  args: string[],
  context: (values: { device?: string; share?: true }) => ServerContext,
  { out, err }: Say,
  sample = sampleFor,
): Promise<number> {
  const { values } = parseArgs({ args, options: COMMANDS.demo.flags });
  const named = values.device ?? process.env.APPDYNO_SERIAL;
  const ctx = context({
    ...(named !== undefined && { device: named }),
    ...(values.share && { share: true }),
  });
  try {
    const found = await deviceFor(ctx, named, err);
    if (typeof found === 'number') return found;
    const { device, ready } = found;
    const name = nameOf(device, ready);
    const { path, drop } = await sample(must(sampleOn(device), 'a sample for the device'));
    const commands = commandsFor(opsFor(ctx));
    const run = (tool: string, words: string[], said: Say['out']) =>
      must(commands[tool], tool).run([...words, '--yes'], { out: said, err });
    await ctx.use(device.serial);
    err(`installing the sample shop on ${name}`);
    try {
      // fresh, as a copy of another release is signed with another key, and Android puts none over it
      const code = await run('manage-app', ['install', '--path', path, '--fresh'], (text) => {
        // what the device itself answered, as a phone's own question of the install, and not what is known already
        for (const line of text.split('\n')) if (!OURS.test(line)) err(line);
      });
      if (code !== 0) return code;
    } finally {
      await drop();
    }
    const opened = await run('launch-app', ['--app', APP], () => undefined);
    if (opened !== 0) return opened;
    out(`the sample shop is open on ${name}, with a bug left in. Paste this into your AI client:`);
    out('');
    out(promptFor(ready.length > 1 ? name : undefined));
    out('');
    out(`${self()} install adds appdyno to the AI clients on this Mac, where it is not there yet`);
    out(
      `to take the shop off again: ${self()} manage-app uninstall --app ${APP} --device ${device.serial}`,
    );
    return 0;
  } finally {
    ctx.close();
  }
}
