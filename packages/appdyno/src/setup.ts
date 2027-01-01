import { homedir } from 'node:os';
import { createInterface } from 'node:readline/promises';
import {
  appCommand,
  download,
  followMove,
  install,
  installInProject,
  installedBy,
  manifestOf,
  putOnPath,
  serverOf,
  takeOffPath,
  update,
} from '@appdyno/cli';
import { listAll, run, type DeviceProvider } from '@appdyno/core';
import {
  acceptTerms,
  installAdb,
  installBundletool,
  installTools,
  PLATFORM_TOOLS,
} from '@appdyno/driver-android';
import { iosSerial } from '@appdyno/driver-apple';
import { checkLine, handBack, handoffFolder, offeredBy, offeredLines } from '@appdyno/ops';
import { parseArgs } from './args.js';
import { checkClients } from './client-check.js';
import { menuDevices } from './menu-list.js';
import { COMMANDS, usage } from './usage.js';

const out = (line: string) => console.log(line);

/**
 * `install`: the npm package's entry, or the app's own; `--moved` only follows an app that moved, `--check` only tries,
 * and `--project` writes the files of the repository it is run in.
 */
export async function installCommand(
  args: string[],
  root: string,
  providers: DeviceProvider[],
  err: (line: string) => void,
): Promise<number> {
  const { values } = parseArgs({ args, options: COMMANDS.install.flags });
  if (values.project && (values.check || values['ask-each-tool'] || values['always-allow'])) {
    err('--project writes only what everyone shares: --check and how a client asks are of one Mac');
    return 2;
  }
  if (values.check) {
    const { serial } = values;
    const checks = await checkClients({
      home: homedir(),
      env: process.env,
      ...(serial && { serial }),
    });
    for (const c of checks) out(checkLine(c));
    return checks.every((c) => c.ok) ? 0 : 1;
  }
  const server = serverOf(root, manifestOf(root).name);
  // a copy that is not the app has no entry to follow, and must not write the npm package's over one
  if (values.moved && !server) return 0;
  if (values.moved && server) followMove(homedir(), server.command);
  const { stdin: input, stdout: output } = process;
  const terminal = input.isTTY ? createInterface({ input, output }) : undefined;
  const asked = {
    home: homedir(),
    env: process.env,
    yes: values.yes || values.moved,
    remove: values.remove,
    dryRun: values['dry-run'],
    ask: terminal && ((question: string) => terminal.question(question)),
    out,
    err,
  };
  try {
    if (values.project)
      return await installInProject({
        ...asked,
        cwd: process.cwd(),
        version: manifestOf(root).version,
      });
    return await install({
      ...asked,
      askEachTool: values['ask-each-tool'],
      moved: values.moved,
      server,
      devices: async () =>
        (await listAll(providers)).listed.map((d) => ({
          ...d,
          platform: iosSerial(d.serial) ? 'ios' : 'android',
        })),
    });
  } finally {
    terminal?.close();
  }
}

/** What `update --check` says, whole, for the hub's window to put in a person's words: a failure is its last line. */
export async function updateLook(root: string): Promise<string> {
  const lines: string[] = [];
  await update({ root, run, get: download, check: true, out: (l) => lines.push(l) }).catch(
    (e: unknown) => lines.push(e instanceof Error ? e.message : String(e)),
  );
  return lines.join('\n');
}

/** `update`. */
export async function updateCommand(args: string[], root: string): Promise<number> {
  const { values } = parseArgs({ args, options: COMMANDS.update.flags });
  const clients = { home: homedir(), env: process.env };
  return update({ root, run, get: download, check: values.check, clients, out });
}

/**
 * `tools install [adb|bundletool]`: adb only with a person's word on Google's terms; `tools accept-license` gives that
 * word for what an emulator is made of.
 */
export async function toolsCommand(args: string[], err: (line: string) => void): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: COMMANDS['tools install'].flags,
  });
  const [verb, tool] = positionals;
  if (verb === 'accept-license' && !tool) {
    const at = acceptTerms();
    out(
      `accepted Google's Android SDK terms, with their clause on Arm's instruction set: ${PLATFORM_TOOLS.terms}`,
    );
    out(`kept in ${at}: delete that folder to take it back`);
    return 0;
  }
  if (verb !== 'install' || (tool && tool !== 'adb' && tool !== 'bundletool')) {
    err(usage('tools install'));
    return 2;
  }
  if (tool === 'bundletool') {
    out(await installBundletool(err));
    return 0;
  }
  if (tool !== 'adb') {
    out(await installTools(err));
    return 0;
  }
  if (!values['accept-license']) {
    err(`adb comes from Google, under its terms: ${PLATFORM_TOOLS.terms}`);
    err('--accept-license says you accept them, and it is downloaded');
    return 2;
  }
  acceptTerms('adb');
  out(await installAdb(err));
  return 0;
}

/**
 * `devices`: a line each, or for the menu bar what it lists, with the folder a request for the person is put in, which
 * it watches. A driver that could not list is said on stderr, and with nothing listed beside it the list is no answer: it
 * exits 1. With `--cloud`, what the device services offer by those words instead; with `--hand-back`, the menu bar's
 * Hand Back.
 */
export async function devicesCommand(
  args: string[],
  providers: DeviceProvider[],
  err: (line: string) => void,
) {
  const { values } = parseArgs({ args, options: COMMANDS.devices.flags });
  if (values.cloud !== undefined) {
    const found = await offeredBy(providers, values.cloud);
    // a terminal scrolls, and its search is a person's own: every one is said
    for (const line of offeredLines(found, values.cloud, Infinity)) out(line);
    return 0;
  }
  if (values['hand-back'] !== undefined) {
    handBack(values['hand-back']);
    return 0;
  }
  const { listed: found, failed } = await listAll(providers);
  for (const { message, hint } of failed) {
    err(message);
    if (hint) err(`     fix: ${hint}`);
  }
  if (values.json) {
    const why = failed.map(({ message, hint }) => ({ said: message, ...(hint && { fix: hint }) }));
    out(
      JSON.stringify({
        devices: await menuDevices(providers, found),
        handoff: handoffFolder(),
        ...(why.length > 0 && { failed: why }),
      }),
    );
  } else for (const d of found) out(`${d.serial}\t${d.state}\t${d.model ?? ''}`);
  return !found.length && failed.length ? 1 : 0;
}

/** `path`: only the app has a command to put there. */
export async function pathCommand(args: string[], root: string, err: (line: string) => void) {
  const { values } = parseArgs({ args, options: COMMANDS.path.flags });
  const place = installedBy(root, manifestOf(root).name);
  if (!('bundle' in place)) {
    err(`this appdyno is ${place.by}, and its own manager keeps its command`);
    return 1;
  }
  const o = { home: homedir(), command: appCommand(place.bundle), run, out };
  return values.remove ? takeOffPath(o) : putOnPath(o);
}
