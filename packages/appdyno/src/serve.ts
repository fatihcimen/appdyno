import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, parse } from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { goalPrompts } from '@appdyno/hub';
import { createServer, listenOn, serveHttp } from '@appdyno/mcp';
import {
  askInApp,
  CALL_MS,
  DEFAULT_POLICY,
  inToolsets,
  opsFor,
  otherAppsOn,
  asksOf,
  askFirstOn,
  projectHidden,
  toolsetsOf,
  secretsOf,
  writeDirsOf,
  type Op,
  type Policy,
  type ServerContext,
} from '@appdyno/ops';
import { parseArgs } from './args.js';
import { endWithClient, handOff, putBack, putBackAfter, PUT_BACK_AFTER } from './lifetime.js';
import { COMMANDS } from './usage.js';

const flags = (args: string[]) => parseArgs({ args, options: COMMANDS.mcp.flags }).values;

export type ServerFlags = ReturnType<typeof flags>;

const listOf = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** What a client puts where a field of its install form has no value: the manifest's own words for it, as they were. */
const UNFILLED = /^\$\{user_config\.\w+\}$/;

/**
 * A field of the desktop extension's install form, which its manifest hands over as a variable whatever the person
 * wrote: one left empty is no list, as the form says, where a script's unset variable is refused.
 */
const fieldOf = (said: string | undefined) =>
  said === undefined || said.trim() === '' || UNFILLED.test(said.trim()) ? undefined : said;

/**
 * The form's folders, where a person writes a path as they know it and no shell reads it: `~` is their home, and one
 * that names no place on the disk by itself is refused, as it would be a folder of wherever the client started this.
 */
function formFolders(said: string | undefined, home = homedir()) {
  const folders = (fieldOf(said) ?? '')
    .split(delimiter)
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) => (f === '~' || f.startsWith('~/') ? join(home, f.slice(1)) : f));
  const bad = folders.find((f) => !isAbsolute(f));
  if (bad !== undefined)
    throw new Error(
      `the folders it may write in take a whole path, as ~/Desktop/appdyno or /Users/me/shots, not ${bad}`,
    );
  return folders;
}

const FIELDS = {
  'allow-devices': 'APPDYNO_FORM_ALLOW_DEVICES',
  'allow-apps': 'APPDYNO_FORM_ALLOW_APPS',
  'allow-urls': 'APPDYNO_FORM_ALLOW_URLS',
} as const;

/**
 * What this server may do, by its flags, else the environment: no tool call sets any of it. A list given empty, as a
 * script's unset variable gives it, is refused, as it would let in every device, app or link, and so is a pattern that
 * matches the empty text, as `"$A|$B"` with one unset gives, which matches every serial and link. The headers and
 * fields its project's `.appdyno/redact` lists are read here too, once, from the folder it is started in.
 */
export function policyOf(values: ServerFlags, env: NodeJS.ProcessEnv = process.env): Policy {
  const given = (flag: keyof typeof FIELDS, name: string) => {
    const said = values[flag] ?? env[name] ?? fieldOf(env[FIELDS[flag]]);
    if (said !== undefined && listOf(said).length === 0)
      throw new Error(
        `--${flag} (${name}) is empty, which would let in every one: give what it lets in, or leave it out`,
      );
    return said;
  };
  const regex = (flag: 'allow-devices' | 'allow-urls', name: string) => {
    const said = given(flag, name);
    const re = said === undefined ? undefined : new RegExp(said);
    if (re?.test(''))
      throw new Error(
        `--${flag} (${name}) matches the empty text, as a pattern with an empty side such as "a|" does, which lets in every one: give what it lets in, or leave it out`,
      );
    return re;
  };
  const devices = regex('allow-devices', 'APPDYNO_ALLOW_DEVICES');
  const urls = regex('allow-urls', 'APPDYNO_ALLOW_URLS');
  const loss = values['allow-data-loss'] ?? env.APPDYNO_ALLOW_DATA_LOSS;
  if (loss !== undefined && loss !== 'virtual' && loss !== 'all')
    throw new Error(`--allow-data-loss takes virtual or all, not ${loss}`);
  const proxyAddress = values['proxy-address'] ?? env.APPDYNO_PROXY_ADDRESS;
  const proxyClient = values['proxy-client'] ?? env.APPDYNO_PROXY_CLIENT;
  // one interface a person chose: every address at once is no choice
  const one = (a: string) => isIP(a) !== 0 && !/^(0\.0\.0\.0|::)$/.test(a);
  if (proxyAddress !== undefined && !one(proxyAddress))
    throw new Error(
      `--proxy-address takes one address of this Mac's, as 192.168.1.20, not ${proxyAddress}`,
    );
  // an address on the network takes the device a person points at it, and not whoever else can reach it
  if (proxyClient !== undefined && !one(proxyClient))
    throw new Error(
      `--proxy-client takes the one address of the device the proxy serves, as 192.168.1.30, not ${proxyClient}`,
    );
  if (proxyAddress !== undefined && proxyClient === undefined)
    throw new Error(
      "--proxy-address takes --proxy-client too: the address of the device a person points at appdyno's proxy, the one it takes there",
    );
  if (proxyClient !== undefined && proxyAddress === undefined)
    throw new Error('--proxy-client goes with --proxy-address, the address it is taken on');
  const most = values['pool-max'] ?? env.APPDYNO_POOL_MAX;
  const poolMax = most === undefined ? undefined : Number(most);
  if (poolMax !== undefined && !(Number.isInteger(poolMax) && poolMax > 0))
    throw new Error(`--pool-max takes a number of devices, not ${String(most)}`);
  const power = values['allow-power'] ?? env.APPDYNO_ALLOW_POWER;
  if (power !== undefined && power !== 'virtual' && power !== 'all')
    throw new Error(`--allow-power takes virtual or all, not ${power}`);
  const named = projectHidden();
  // over HTTP whoever holds the token would answer its own question, so nobody is asked there, `--ask` or not
  const asks = values.http
    ? 'nobody'
    : values.ask || env.APPDYNO_ASK === '1'
      ? 'person'
      : undefined;
  const policy: Policy = {
    ...DEFAULT_POLICY,
    ...(asks && { asks }),
    ...(devices && { devices }),
    ...(urls && { urls }),
    apps: listOf(given('allow-apps', 'APPDYNO_ALLOW_APPS')),
    ...((values['no-other-apps'] || env.APPDYNO_NO_OTHER_APPS === '1') && { otherApps: false }),
    allowHome: !values['no-home'],
    secrets: secretsOf(env),
    ...(named.length > 0 && { named }),
    ...(loss && { allowDataLoss: loss }),
    ...(power && { allowPower: power }),
    ...((values['allow-cloud'] || env.APPDYNO_ALLOW_CLOUD === '1') && { allowCloud: true }),
    ...((values['allow-build'] || env.APPDYNO_ALLOW_BUILD === '1') && { allowBuild: true }),
    ...(proxyAddress && { proxyAddress, proxyClient }),
    ...(poolMax && { poolMax }),
    ...((values['no-passcode'] || env.APPDYNO_NO_PASSCODE === '1') && { passcode: false }),
    writeDirs: writeDirsOf(
      [...(values['allow-write'] ?? []), ...formFolders(env.APPDYNO_FORM_ALLOW_WRITE)],
      env,
    ),
  };
  return values.locked ? locked(policy) : policy;
}

/**
 * `--locked`, for a server nobody watches, as on CI or a Mac several people use: every allow list given, and none of
 * what lets more go ahead unasked, by flag, variable or form alike. What it turns off at a call, the ops refuse.
 */
function locked(policy: Policy): Policy {
  const flags = (said: Record<string, unknown>, set: boolean) =>
    Object.entries(said)
      .filter(([, value]) => Boolean(value) === set)
      .map(([flag]) => flag);
  const missing = flags(
    {
      '--allow-devices': policy.devices,
      '--allow-apps': policy.apps[0],
      '--allow-urls': policy.urls,
    },
    false,
  );
  if (missing.length > 0)
    throw new Error(
      `--locked needs ${missing.join(', ')}: a locked server drives only the devices, apps and links it was given`,
    );
  const given = flags(
    {
      '--allow-data-loss': policy.allowDataLoss,
      '--allow-power': policy.allowPower,
      '--allow-build': policy.allowBuild,
      '--allow-cloud': policy.allowCloud,
      '--allow-write': policy.writeDirs?.[0],
    },
    true,
  );
  if (given.length > 0)
    throw new Error(
      `--locked refuses ${given.join(', ')} (or its variable): a locked server loses no data, builds nothing, takes no billed phone, touches no power control and writes only in its own folders`,
    );
  return { ...policy, asks: 'nobody', locked: true };
}

/**
 * A command line's own flags: a path a person typed on it is written where they said, as the whole disk is theirs to
 * name. The folders a tool writes in hold a call a client makes, where what a screen showed may have named the path.
 */
export const ownPaths = <V extends object>(
  values: V & { 'allow-write'?: string[] | undefined },
) => ({
  ...values,
  'allow-write': [...(values['allow-write'] ?? []), parse(process.cwd()).root],
});

/** The devices and apps a server this process starts may drive, as its flags: the same as this one's. */
export const allowFlags = ({ devices, apps, otherApps, passcode }: Policy) => [
  ...(devices ? ['--allow-devices', devices.source] : []),
  ...(apps.length > 0 ? ['--allow-apps', apps.join(',')] : []),
  ...(otherApps === false ? ['--no-other-apps'] : []),
  ...(passcode === false ? ['--no-passcode'] : []),
];

/** It goes in a URL as well as a header, and it is all that stands between a tunnel and a phone. */
const GOOD_TOKEN = /^[\w.~-]{32,}$/;

/** The one in the environment, if it will do: a flag's value would show in `ps`. */
export function tokenFromEnv(token = process.env.APPDYNO_HTTP_TOKEN) {
  if (token !== undefined && !GOOD_TOKEN.test(token))
    throw new Error(
      'APPDYNO_HTTP_TOKEN takes 32 or more letters, digits or . _ ~ -: openssl rand -hex 32 makes one',
    );
  return token;
}

/** The goals as prompts, each where the tools it calls are among those `ops` lists: none where no goal's are. */
export const goalsOf = (ctx: ServerContext, ops: Record<string, Op>) => {
  const prompts = goalPrompts(ctx, Object.keys(ops));
  return prompts.list.length > 0 ? prompts : undefined;
};

/**
 * A server's context, which an AI drives: the Mac app's switches, for other apps and for asking a person first, hold it,
 * and no window or command of a person's.
 */
export function drivenByAi(ctx: ServerContext) {
  ctx.policy.otherApps ??= otherAppsOn;
  ctx.policy.asks ??= () => (askFirstOn() ? 'person' : undefined);
  return ctx;
}

/**
 * `appdyno mcp`: the MCP server over stdio, until its client closes stdin or a signal ends it. With `--http`,
 * the same server on this Mac's loopback until a signal ends it, with a context for each client in turn.
 * @internal the bin's own, and the published types have none of what it takes
 */
export async function serveCommand(
  args: string[],
  context: (values: ServerFlags) => ServerContext,
) {
  // a client that dies closes the pipe this writes its log to: with nobody listening for that, the next line ended the
  // server before anything it had changed on a device went back
  process.stderr.on('error', () => undefined);
  const values = flags(args);
  // a group it does not know is said now, not found missing by the first client
  const listed = toolsetsOf(
    values.toolsets ?? process.env.APPDYNO_TOOLSETS ?? fieldOf(process.env.APPDYNO_FORM_TOOLSETS),
  );
  const log = (line: object) =>
    process.stderr.write(`${JSON.stringify({ t: new Date().toISOString(), ...line })}\n`);
  // a device named at the start: its first call finds what it needs started
  const started = (ctx: ServerContext) => {
    if (ctx.selected) ctx.warm(ctx.selected);
    return drivenByAi(ctx);
  };
  const after = values[PUT_BACK_AFTER];
  if (after) {
    await putBackAfter(Number(after), context(values), log);
    process.exit(0);
  }
  if (!values.http) {
    const ctx = started(context(values));
    endWithClient(ctx, log, undefined, undefined, handOff);
    // either revision, as the client's first message says
    const ops = inToolsets(opsFor(ctx), listed);
    // the person who started the client is at this Mac: where it cannot ask, the app's own window does
    const asks = asksOf(ctx.policy);
    const inApp = askInApp(ctx, CALL_MS);
    serveStdio(() => createServer(ops, log, undefined, inApp, goalsOf(ctx, ops), asks));
    return;
  }
  const listen = listenOn(values.http);
  const given = tokenFromEnv();
  const token = given ?? randomBytes(32).toString('base64url');
  // a flag it cannot use is said now, not to the first client
  context(values).close();
  const http = await serveHttp({
    ...listen,
    token,
    open: () => {
      const ctx = started(context(values));
      const ops = inToolsets(opsFor(ctx), listed);
      return {
        ops,
        prompts: goalsOf(ctx, ops),
        end: () => putBack(ctx, log),
      };
    },
    log,
  });
  const nothingLeft = { end: () => http.stop().then(() => []), close: () => undefined };
  // the hub's own holds stdin open, so that a hub that dies with no word takes this way in with it
  const parent = values['end-with-parent'] ? process.stdin : null;
  parent?.resume();
  endWithClient(nothingLeft, log, undefined, parent);
  const shown = given ? '$APPDYNO_HTTP_TOKEN' : token;
  process.stderr.write(
    `appdyno mcp: ${http.url}\n  send the header  Authorization: Bearer ${shown}\n  or, for a client with no field for it, use  ${http.url}/${shown}\nwhoever has this token and can reach this address drives your devices\n`,
  );
}
