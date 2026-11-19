#!/usr/bin/env node
// appdyno: the MCP server (`appdyno mcp`), devices, doctor, bench. Output on stdout, diagnostics on stderr; in
// `mcp` stdout is the MCP channel, so logs go to stderr only.
import { realpathSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { homedir, loadavg } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { iosProducts, iosSerial, pruneIosBuilds } from '@appdyno/driver-apple';
import {
  askOnTerminal,
  clientNamed,
  cliSessionFile,
  commandsFor,
  deviceFlag,
  installCheck,
  listOf,
  manifestOf,
  personPath,
  serverOf,
  takeFlag,
} from '@appdyno/cli';
import { HostBusy, hostMust, measureAlone, must, openPath } from '@appdyno/core';
import { exitAs, isInconclusiveAs, writeComment, writeDashboard } from '@appdyno/perf';
import {
  ServerContext,
  opsFor,
  OWN_WAIT_MS,
  renamedHint,
  survey,
  PUT_BACK_TOOL,
} from '@appdyno/ops';
import { hubPool, runHub, runMirrors } from '@appdyno/hub';
import { endWithHub, PUT_BACK_AFTER } from './lifetime.js';
import { alertOf } from './alert.js';
import { benchmark, appdynoDriver, table, type BenchResult } from './bench.js';
import { doctor } from './doctor.js';
import { hubServices } from './hub-services.js';
import { hubCommand, mirrorCommand } from './mirror-args.js';
import { pairCommand } from './pair.js';
import { pushCommand } from './push-setup.js';
import { deviceProviders as providers } from './providers.js';
import { COMMANDS, commandList, helpFor, usage } from './usage.js';
import { SERVER_INFO } from '@appdyno/mcp';
import { ownPaths, policyOf, serveCommand, type ServerFlags } from './serve.js';
import {
  devicesCommand,
  installCommand,
  pathCommand,
  toolsCommand,
  updateCommand,
  updateLook,
} from './setup.js';
import { goalCommand } from './goal-command.js';
import { measureCommand } from './measure-command.js';
import { poolCommand } from './pool-command.js';
import { testCommand } from './test-command.js';
import { flightCommand, timelineCommand } from './timeline.js';

const [command, ...rest] = process.argv.slice(2);
const err = (s: string) => process.stderr.write(`${s}\n`);
/** The tool `show_mirror`, which `appdyno mirror` hands what is not a window's. */
const mirrorTool = (ctx: ServerContext, words: string[]) =>
  must(commandsFor(opsFor(ctx))['show-mirror'], 'the show-mirror command').run(words, {
    out: (s) => console.log(s),
    err,
  });
/** This package's own folder: `dist` and `src` both sit in it. */
const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
/**
 * The operations' context, from flags and the environment. `flowEnv`: where a flow's names find a value, a person's own
 * command line's; a server's is no flow's.
 */
function contextFrom(
  values: ServerFlags & { 'update-baselines'?: boolean; wait?: string },
  remember?: string,
  flowEnv?: NodeJS.ProcessEnv,
  oneCall = false,
) {
  const env = process.env;
  // by the environment, as the runner's products are looked for far from here, and by a window's process too
  if (values['no-fetch']) env.APPDYNO_NO_FETCH = '1';
  const policy = policyOf(values, env);
  const device = values.device ?? env.APPDYNO_SERIAL;
  const app = values.app ?? env.APPDYNO_APP;
  const animations = values.animations ?? env.APPDYNO_ANIMATIONS;
  if (animations !== undefined && animations !== 'on' && animations !== 'off')
    throw new Error(`--animations takes on or off, not ${animations}`);
  const limit = values['trace-limit-gb'] ?? env.APPDYNO_TRACE_LIMIT_GB;
  const traceLimitGb = limit === undefined ? undefined : Number(limit);
  if (traceLimitGb !== undefined && !(traceLimitGb >= 0))
    throw new Error(`--trace-limit-gb takes a number of GB, not ${String(limit)}`);
  const wait = values.wait === undefined ? undefined : Number(values.wait);
  if (wait !== undefined && !(wait >= 0))
    throw new Error(`--wait takes a number of seconds, not ${String(values.wait)}`);
  const flight = values['flight-seconds'] ?? env.APPDYNO_FLIGHT_SECONDS;
  const flightSeconds = flight === undefined ? undefined : Number(flight);
  if (flightSeconds !== undefined && !(flightSeconds > 0))
    throw new Error(`--flight-seconds takes a number of seconds, not ${String(flight)}`);
  const installAnswers = {
    prompts: !(values['no-install-consent'] || env.APPDYNO_NO_INSTALL_CONSENT === '1'),
    warnings:
      values['accept-install-warnings'] === true || env.APPDYNO_ACCEPT_INSTALL_WARNINGS === '1',
  };
  const alertPerson = alertOf(values.silent);
  // a command that ends with its answer would wait for a runner started behind it, which nothing then uses
  const simulator = { behind: !oneCall };
  return new ServerContext(
    policy,
    providers(values.takeover, animations, installAnswers, simulator),
    {
      ...(device && { device }),
      ...(app && { app }),
      storage: {
        ...(values.measurements && { measurements: values.measurements }),
        ...(traceLimitGb !== undefined && { traceLimitGb }),
        // a run kept in a folder of its own says nothing of the traces here
        ...(!values.measurements && { autoPrune: true }),
        ...(remember && { remember }),
      },
      ...(flightSeconds !== undefined && { flightSeconds }),
      ...((values['full-urls'] || env.APPDYNO_FULL_URLS === '1') && { fullUrls: true }),
      claims: { share: values.share || env.APPDYNO_SHARE === '1' },
      ...(wait !== undefined && { waitMs: wait * 1_000 }),
      // a person's own command: no client's short call to keep to, and a wait said where they read
      ...(flowEnv && { defaultWaitMs: OWN_WAIT_MS, say: err }),
      // a put-back's hold is one a server started meanwhile waits out; a person's own command holds by its name, as
      // `appdyno test`, so that one waiting in line knows a lane from a server
      tool: remember
        ? 'appdyno cli'
        : values[PUT_BACK_AFTER]
          ? PUT_BACK_TOOL
          : flowEnv
            ? `appdyno ${command ?? 'cli'}`
            : 'appdyno mcp',
      // a silent server sounds nowhere: a window that shows its request is told so
      person: {
        ...(alertPerson ? { alertPerson } : { silent: true }),
        // a device that waits for a person tells nobody unasked
        ...((values.quiet || env.APPDYNO_QUIET === '1') && { quiet: true }),
        clientNamed,
      },
      version: SERVER_INFO.version,
      ...(flowEnv && { env: flowEnv }),
      ...(values['update-baselines'] && { updateBaselines: true }),
      mirrorCommand: [
        process.execPath,
        fileURLToPath(import.meta.url),
        'mirror',
        ...(values.takeover ? ['--takeover'] : []),
      ],
    },
  );
}

/** A person's own command: a flow's names find values in its environment, as no server's do. */
const commandLine = (
  values: Parameters<typeof contextFrom>[0],
  remember?: string,
  oneCall = false,
) => contextFrom(ownPaths(values), remember, process.env, oneCall);

/** What the hub's AI Clients and Help ask of this Mac: the same checks and entries as `doctor` and `install`. */
const servicesOfHub = (ctx: ServerContext) => {
  const server = serverOf(root, manifestOf(root).name);
  return hubServices({
    home: homedir(),
    env: process.env,
    ...(server && { server }),
    mcpCommand: [process.execPath, fileURLToPath(import.meta.url), 'mcp'],
    policy: ctx.policy,
    doctor: async () => [installCheck(root), ...(await doctor({ providers: providers() }))],
    lookForUpdate: () => updateLook(root),
    self: [process.execPath, fileURLToPath(import.meta.url)],
    providers: providers(),
    measurements: ctx.measurementsDir,
    allowed: (serial) => ctx.allowed(serial),
    pool: () => hubPool(ctx),
  });
};

/** `perf dashboard`: no device; `--out` and `--open` are this command's alone, not the tool's. */
async function dashboardCommand(args: string[]) {
  const { values } = parseArgs({ args, options: COMMANDS['perf dashboard'].flags });
  const ctx = contextFrom(values);
  const file = await writeDashboard(ctx.measurementsDir, ctx.perfDir, {
    ...(values.app && { app: values.app }),
    ...(values.out && { out: resolve(values.out) }),
  });
  ctx.close();
  console.log(file);
  if (values.open) openPath(file);
  return 0;
}

/** `perf comment`: no device, and nothing is posted: what the gate kept, as a file for the person's own CI. */
async function commentCommand(args: string[]) {
  const { values } = parseArgs({ args, options: COMMANDS['perf comment'].flags });
  if (!values.out) {
    err(usage('perf comment'));
    return 2;
  }
  const ctx = contextFrom(values);
  const file = await writeComment(ctx.measurementsDir, ctx.perfDir, resolve(values.out), {
    ...(values.app && { app: values.app }),
    ...(values.scenario && { scenario: values.scenario }),
    ...(values['device-class'] && { deviceClass: values['device-class'] }),
  });
  ctx.close();
  console.log(file);
  return 0;
}

/** `perf survey`: every measure on one device, then the page; exit 1 only when nothing could be read. */
async function surveyCommand(args: string[]) {
  const { values } = parseArgs({ args, options: COMMANDS['perf survey'].flags });
  if (!values.app) {
    err(usage('perf survey'));
    return 2;
  }
  const ctx = contextFrom(ownPaths(values), cliSessionFile());
  try {
    const { read } = await survey(ctx, values.app, (line) => console.log(line));
    return read > 0 ? 0 : 1;
  } finally {
    await ctx.end().catch(() => []);
    ctx.close();
  }
}

/** Every other command is an operation's, the tool's own, on the device a folder's session holds. */
async function operationCommand(command: string | undefined, rest: string[]) {
  if (command === 'perf' && rest[0] === 'dashboard') return dashboardCommand(rest.slice(1));
  if (command === 'perf' && rest[0] === 'survey') return surveyCommand(rest.slice(1));
  if (command === 'perf' && rest[0] === 'comment') return commentCommand(rest.slice(1));
  // `push setup` keeps a push service's credentials; the tool is `send-push`
  if (command === 'push' && rest[0] === 'setup') return pushCommand(rest);
  // `perf compare|baseline|budget [flags]`: the gate's names for one operation
  const gate = command === 'perf' ? rest.shift() : undefined;
  if (
    command === 'perf' &&
    !['compare', 'why', 'reference', 'baseline', 'budget', 'functions', 'prune'].includes(
      gate ?? '',
    )
  ) {
    err(usage('perf '));
    return 2;
  }
  // a pipeline's word for a gate that could not decide, which no tool takes: its exit code, 3 unless asked
  const inconclusive = gate ? takeFlag(rest, 'inconclusive') : undefined;
  if (inconclusive !== undefined && !isInconclusiveAs(inconclusive)) {
    err(usage('perf '));
    return 2;
  }
  if (gate) rest.push('--action', gate);
  const name = gate ? 'compare-performance' : command;
  const device = deviceFlag(command, rest);
  // use-device has its own flag of that name
  const shareAt = command === 'use-device' ? -1 : rest.indexOf('--share');
  if (shareAt >= 0) rest.splice(shareAt, 1);
  const measurements = takeFlag(rest, 'measurements');
  const wait = takeFlag(rest, 'wait');
  // a person's word for this run, which no tool takes: a flow's visual steps make their baselines
  const updateAt =
    command === 'run-flow' && rest[0] === 'run' ? rest.indexOf('--update-baselines') : -1;
  if (updateAt >= 0) rest.splice(updateAt, 1);
  const ctx = commandLine(
    {
      ...(device && { device }),
      ...(shareAt >= 0 && { share: true }),
      ...(measurements && { measurements }),
      ...(wait !== undefined && { wait }),
      ...(updateAt >= 0 && { 'update-baselines': true }),
    },
    cliSessionFile(),
    true,
  );
  const ops = opsFor(ctx);
  const commands = commandsFor(ops);
  const op = name === undefined ? undefined : commands[name];
  const renamed = renamedHint((command ?? '').replaceAll('-', '_'));
  if (!op && renamed) {
    err(`no command ${String(command)}: ${renamed}, a command as the tool is, with dashes`);
    return 2;
  }
  if (!op) {
    const asked = command === undefined || ['--help', '-h', 'help'].includes(command);
    (asked ? console.log : err)(
      `usage: appdyno <command> [flags]; appdyno <command> --help for its flags

commands:
${commandList()}

operations (--device S selects the device, also for the next commands in this folder, and pool:ios a free one of the pool; --wait S waits that many seconds for one another process holds; run-flow: appdyno run-flow run a.flow --from 3 --param NAME=value --env-file F --update-baselines):
${listOf(ops)}`,
    );
    return asked ? 0 : 2;
  }
  try {
    // piped words are no person: what would ask them is refused, but for --yes
    const ask = process.stdin.isTTY ? askOnTerminal : undefined;
    const code = await op.run(rest, { out: (s) => console.log(s), err, ...(ask && { ask }) });
    return exitAs(code, inconclusive);
  } finally {
    ctx.close();
  }
}

async function main(): Promise<number> {
  // a window's About says it: a viewer compiled on first use has no bundle to read it from
  process.env.APPDYNO_VERSION = SERVER_INFO.version;
  if (['version', '--version', '-v'].includes(command ?? '')) {
    console.log(SERVER_INFO.version);
    return 0;
  }
  const help = helpFor(command, rest);
  if (help) {
    console.log(help);
    return 0;
  }
  switch (command) {
    case 'mirror':
      return mirrorCommand(rest, {
        context: contextFrom,
        tool: mirrorTool,
        windows: runMirrors,
      });
    case 'hub':
      // opened from the Dock, the app has no PATH of a person's: what its clients and tools run is found as a terminal finds it
      if (process.env.APPDYNO_HELPERS) process.env.PATH = await personPath();
      return hubCommand(rest, {
        context: contextFrom,
        hub: (ctx, run) => runHub(ctx, { ...run, services: servicesOfHub(ctx) }),
      });
    case 'pair':
      return pairCommand(rest);
    case 'timeline':
      return timelineCommand(rest, contextFrom);
    case 'flight':
      return flightCommand(rest, contextFrom);
    case 'mcp': {
      await serveCommand(rest, contextFrom);
      return 0;
    }
    case 'devices':
      return devicesCommand(rest, providers());
    case 'path':
      return pathCommand(rest, root, err);
    case 'tools':
      return toolsCommand(rest, err);
    case 'ios': {
      if (rest[0] !== 'build') {
        err(usage('ios build'));
        return 2;
      }
      hostMust('iOS');
      if (
        parseArgs({ args: rest.slice(1), options: COMMANDS['ios build'].flags }).values['no-fetch']
      )
        process.env.APPDYNO_NO_FETCH = '1';
      // both runners now, so a device session never waits for one
      for (const kind of ['simulator', 'device'] as const)
        console.log(`${kind}: ${(await iosProducts(kind)) ?? 'no packaged sources'}`);
      console.log(`older builds removed: ${await pruneIosBuilds()}`);
      return 0;
    }
    case 'install':
      return installCommand(rest, root, err);
    case 'update':
      return updateCommand(rest, root);
    case 'doctor': {
      const { values } = parseArgs({ args: rest, options: COMMANDS.doctor.flags });
      const checks = [
        installCheck(root),
        ...(await doctor({
          providers: providers(),
          ...(values.serial && { serial: values.serial }),
        })),
      ];
      for (const c of checks)
        console.log(
          `${c.ok ? 'ok  ' : c.warn ? 'warn' : 'FAIL'} ${c.name}: ${c.detail}${c.fix ? `\n     fix: ${c.fix}` : ''}`,
        );
      return checks.some((c) => !c.ok && !c.warn) ? 1 : 0;
    }
    case 'measure':
      return measureCommand(rest, commandLine, err);
    case 'test':
      return testCommand(rest, commandLine, err, [
        process.execPath,
        fileURLToPath(import.meta.url),
      ]);
    case 'pool':
      return poolCommand(rest, () => commandLine({}), err);
    case 'goal':
      return goalCommand(rest, (values, remember) => commandLine(values, remember, true), err);
    case 'bench': {
      const { values } = parseArgs({ args: rest, options: COMMANDS.bench.flags });
      const serial = values.serial;
      if (!serial) {
        err('--serial is required (never a default: other devices may be attached)');
        return 2;
      }
      if (iosSerial(serial)) {
        err(`bench drives an Android device: ${serial} is an iOS one`);
        return 2;
      }
      const maxLoad = Number(values['max-load'] ?? 4);
      if (must(loadavg()[0], "the host's load") > maxLoad) {
        err(
          `host load ${must(loadavg()[0], "the host's load").toFixed(2)} is over ${maxLoad}: run the benchmark on a quiet machine`,
        );
        return 3;
      }
      // a benchmark has this Mac to itself, as every measure does: a host kept busy is no number, as a loaded one is not
      const result = await measureAlone('appdyno bench', OWN_WAIT_MS, err, () =>
        benchmark(appdynoDriver(serial), serial, { n: Number(values.n ?? 50), log: err }),
      ).catch((e: unknown) => {
        if (!(e instanceof HostBusy)) throw e;
        err(e.message);
        return undefined;
      });
      if (!result) return 3;
      const results: BenchResult[] = [result];
      if (values.out) await writeFile(values.out, JSON.stringify(results, null, 2));
      console.log(table(results));
      for (const r of results)
        console.log(
          `\n${r.driver}: before ${JSON.stringify(r.before)}\n${r.driver}: after ${JSON.stringify(r.after)}`,
        );
      return 0;
    }
    default:
      return operationCommand(command, rest);
  }
}

endWithHub();
process.exitCode = await main().catch((e: unknown) => {
  // a failure the user can act on: its message and hint, not a stack trace
  const d = e as { message?: string; hint?: string };
  err(`appdyno: ${d.message ?? String(e)}${d.hint ? `\n  ${d.hint}` : ''}`);
  return 1;
});
