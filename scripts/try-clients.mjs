#!/usr/bin/env node
// Connects each MCP client that needs no account to a published appdyno, and tells the README and the guide of it. All on
// an empty home of its own: the clients and appdyno from npm, signed in to nothing, no model called and every device shut
// out. Then that install reads the screen of the two devices named, a simulator and an emulator that are up, and the
// first read is timed. VS Code is this Mac's own app, with settings of its own, and Cursor's command line comes from its
// maker's installer, under the empty home. Nothing is written unless every client did what those pages say of it:
//   pnpm build && node scripts/try-clients.mjs --ios <udid> --android <serial> [--appdyno <version>] [--keep]
// `--keep` leaves the home where it was made, to look into. `--appdyno` takes a package not yet published too, as npm does:
// `file:/path/appdyno-1.8.0.tgz`.
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { clearTimeout, setTimeout } from 'node:timers';
import { URL } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { CLIENTS } from '@appdyno/cli';
import { keep } from './clients-tried.mjs';
import { stopRunner } from './stop-runner.mjs';
import { askVSCode } from './try-vscode.mjs';

const { values: flags } = parseArgs({
  options: {
    ios: { type: 'string' },
    android: { type: 'string' },
    appdyno: { type: 'string', default: 'latest' },
    keep: { type: 'boolean' },
  },
});

const { ios, android } = flags;
if (!ios || !android) {
  console.error(
    'usage: try-clients.mjs --ios <udid> --android <serial> [--appdyno <version>] [--keep]',
  );
  process.exit(2);
}
const SDK = process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk');
const ADB = join(SDK, 'platform-tools/adb');
/** Where a device's own tools are, for the servers that drive one. */
const TOOLS = {
  ANDROID_HOME: SDK,
  ...(process.env.DEVELOPER_DIR && { DEVELOPER_DIR: process.env.DEVELOPER_DIR }),
};

/** Each client's package, its command, and what its version is said with. */
const TRIED = /** @type {const} */ ({
  'Claude Code': ['@anthropic-ai/claude-code', 'claude'],
  'Gemini CLI': ['@google/gemini-cli', 'gemini'],
  opencode: ['opencode-ai', 'opencode'],
  'Codex CLI': ['@openai/codex', 'codex'],
  'Cline CLI': ['cline', 'cline'],
  'GitHub Copilot CLI': ['@github/copilot', 'copilot'],
  'MCP Inspector': ['@modelcontextprotocol/inspector', 'mcp-inspector'],
});
/** Where each client `appdyno install` knows keeps its settings, but one whose file is its own to begin. */
const FOLDERS = CLIENTS.flatMap(({ files, ownFile }) => (ownFile ? [] : [dirname(files[0] ?? '')]));
const TOKEN = 'a-token-of-this-run-alone-0123456789';
const CALL_MS = 120_000;

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-clients-')));
const [home, project, prefix] = ['home', 'project', 'npm'].map((d) => join(temp, d));
if (!home || !project || !prefix) throw new Error('no folders');
for (const d of [home, project, prefix, join(temp, 'tmp')]) mkdirSync(d);
const env = {
  HOME: home,
  TMPDIR: join(temp, 'tmp'),
  // no pnpm, no adb and no client of this Mac's own
  PATH: [
    join(prefix, 'node_modules/.bin'),
    join(home, '.local/bin'),
    dirname(process.execPath),
    '/usr/bin',
    '/bin',
  ].join(':'),
  APPDYNO_ALLOW_DEVICES: '^none$',
  APPDYNO_HTTP_TOKEN: TOKEN,
  // what each client sends of its own use stays off
  DISABLE_TELEMETRY: '1',
  DISABLE_AUTOUPDATER: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  GEMINI_TELEMETRY_ENABLED: 'false',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  COPILOT_AUTO_UPDATE: 'false',
  DO_NOT_TRACK: '1',
  CI: '1',
};

/** What a command said, both its streams. @param {string} cmd @param {string[]} args */
function said(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: project, env, encoding: 'utf8', timeout: CALL_MS });
  return { status: r.status, text: stripVTControlCharacters(`${r.stdout}\n${r.stderr}`) };
}

/**
 * A step by what it finds: true, or why not.
 * @param {string} name
 * @param {() => boolean | string | Promise<boolean | string>} look
 */
async function step(name, look) {
  const why = await look();
  if (why !== true) throw new Error(`${name}: ${why || 'no'}`);
  console.log(`ok   ${name}`);
}

/** Holds a command's words to a pattern. @param {string} cmd @param {string[]} args @param {RegExp} want */
const says = (cmd, args, want) => () => {
  const { text } = said(cmd, args);
  return (
    want.test(text) ||
    `\`${cmd} ${args.join(' ')}\` did not say ${String(want)}:\n${text.slice(0, 2_000)}`
  );
};

/** The JSON among a command's words. @param {string} text @returns {unknown} */
const jsonIn = (text) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));

/** How many tools an answer names. @param {string} text */
const toolsIn = (text) => /** @type {{ tools: unknown[] }} */ (jsonIn(text)).tools.length;

/** What Codex's app server says of appdyno, over its own JSON-RPC, with no account. @returns {Promise<number>} */
function codexTools() {
  const server = spawn('codex', ['app-server'], {
    cwd: project,
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const send = (/** @type {object} */ m) => server.stdin.write(`${JSON.stringify(m)}\n`);
  return new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error('Codex app server said nothing of appdyno')),
      CALL_MS,
    );
    server.on('error', fail);
    createInterface({ input: server.stdout }).on('line', (line) => {
      const m =
        /** @type {{ id?: number; result?: { data?: { name: string; tools: object }[] } }} */ (
          jsonIn(line)
        );
      if (m.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'mcpServerStatus/list', params: {} });
      } else if (m.id === 2) {
        clearTimeout(timer);
        const own = m.result?.data?.find((s) => s.name === 'appdyno');
        if (own) done(Object.keys(own.tools).length);
        else fail(new Error(`Codex app server: ${line.slice(0, 500)}`));
      }
    });
    const clientInfo = { name: 'try-clients', title: 'try-clients', version: '1' };
    send({ id: 1, method: 'initialize', params: { clientInfo } });
  }).finally(() => server.kill());
}

/** Cursor's command line, which is not on npm, put under the run's own home by its maker's installer: its version. */
async function cursorCli() {
  const script = join(temp, 'cursor-install.sh');
  const answer = await fetch('https://cursor.com/install');
  if (!answer.ok) throw new Error(`Cursor's installer: ${answer.status}`);
  writeFileSync(script, await answer.text());
  const { status, text } = said('/bin/bash', [script]);
  if (status !== 0) throw new Error(`Cursor's installer: ${text.slice(-500)}`);
  return said('cursor-agent', ['--version']).text.trim();
}

/** What this Mac's own tool says, with its own settings. @param {string} cmd @param {string[]} args */
const own = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }).stdout.trim();

/** A simulator by its model and system. @param {string} udid */
function simulatorName(udid) {
  const { devices } =
    /** @type {{ devices: Record<string, { udid: string; deviceTypeIdentifier: string }[]> }} */ (
      jsonIn(own('xcrun', ['simctl', 'list', 'devices', 'booted', '-j']))
    );
  for (const [runtime, sims] of Object.entries(devices)) {
    const sim = sims.find((d) => d.udid === udid);
    const [system = '', ...version] = runtime.split('.').at(-1)?.split('-') ?? [];
    const model = sim?.deviceTypeIdentifier.split('.').at(-1)?.replaceAll('-', ' ');
    if (model) return `${model} simulator (${system} ${version.join('.')})`;
  }
  throw new Error(`no simulator ${udid} is up`);
}

/** An emulator by its API level. @param {string} serial */
function emulatorName(serial) {
  if (!serial.startsWith('emulator-')) throw new Error(`${serial} is not an emulator`);
  return `API ${own(ADB, ['-s', serial, 'shell', 'getprop', 'ro.build.version.sdk'])} emulator`;
}

/**
 * How long this install takes to read a screen for the first time, from its server's start, and then again.
 * @param {string} id
 * @param {string} device
 */
async function firstRead(id, device) {
  const client = new Client({ name: 'try-clients', version: '1' });
  const read = async () => {
    const answer = await client.callTool(
      { name: 'read_screen', arguments: {} },
      { timeout: 20 * 60_000, resetTimeoutOnProgress: true, onprogress: () => undefined },
    );
    if (answer.isError) throw new Error(`${device}: ${JSON.stringify(answer.content)}`);
  };
  const began = performance.now();
  await client.connect(
    new StdioClientTransport({
      command: 'appdyno',
      args: ['mcp', '--device', id],
      env: { ...env, ...TOOLS, APPDYNO_ALLOW_DEVICES: `^${id}$` },
      cwd: project,
      stderr: 'ignore',
    }),
  );
  try {
    await read();
    const first = Math.round(performance.now() - began);
    const again = performance.now();
    await read();
    const next = Math.round(performance.now() - again);
    console.log(`ok   ${device}: first screen in ${first} ms, the next in ${next} ms`);
    return { device, first, next };
  } finally {
    await client.close();
  }
}

/** A port nothing listens on. @returns {Promise<number>} */
const freePort = () =>
  new Promise((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const at = s.address();
      s.close(() => done(typeof at === 'object' && at ? at.port : 0));
    });
  });

/** @param {string} url @param {string} token */
const asked = (url, token) =>
  fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).then(
    (r) => r.status,
    () => 0,
  );

try {
  // what the clients start by npx is the package of this folder, where that is not on npm yet
  if (flags.appdyno.includes(':'))
    symlinkSync(join(prefix, 'node_modules'), join(project, 'node_modules'));
  const packages = Object.values(TRIED).map(([name]) => `${name}@latest`);
  const npm = said('npm', ['install', '--prefix', prefix, `appdyno@${flags.appdyno}`, ...packages]);
  if (npm.status !== 0) throw new Error(`npm install: ${npm.text.slice(-2_000)}`);
  /** @param {string} name */
  const versionOf = (name) =>
    /** @type {{ version: string }} */ (
      jsonIn(readFileSync(join(prefix, 'node_modules', name, 'package.json'), 'utf8'))
    ).version;
  const appdyno = versionOf('appdyno');
  console.log(`appdyno ${appdyno} in ${temp}`);

  // a client is found by its folder, which it makes as it first runs; Claude Code's file is its own to begin
  for (const folder of FOLDERS) mkdirSync(join(home, folder), { recursive: true });
  said('claude', ['mcp', 'list']);
  await step(
    'appdyno install writes every file',
    says('appdyno', ['install', '--yes'], /Claude Code/),
  );
  await step('and finds them right after', () => {
    const { text } = said('appdyno', ['install', '--yes']);
    console.log(text);
    return text.includes('already right') || text;
  });

  // each of these two leaves the servers of a folder it was not told to trust alone: the run's own empty one is
  const claudes = join(home, '.claude.json');
  const known = /** @type {{ projects?: Record<string, object> }} */ (
    jsonIn(readFileSync(claudes, 'utf8'))
  );
  known.projects = { ...known.projects, [project]: { hasTrustDialogAccepted: true } };
  writeFileSync(claudes, JSON.stringify(known));
  await step('Claude Code over stdio', says('claude', ['mcp', 'list'], /appdyno: .*Connected/));
  writeFileSync(
    join(home, '.gemini/trustedFolders.json'),
    JSON.stringify({ [project]: 'TRUST_FOLDER' }),
  );
  await step('Gemini CLI', says('gemini', ['mcp', 'list'], /appdyno: .*Connected/));
  await step('opencode', says('opencode', ['mcp', 'list'], /appdyno\s+connected/));
  await step('Codex CLI reads its file', says('codex', ['mcp', 'list'], /appdyno/));
  const tools = await codexTools();
  await step('Codex CLI by its app server', () => tools > 0);
  await step('Cline CLI reads its file', says('cline', ['config', '--json'], /appdyno/));
  await step(
    'GitHub Copilot CLI reads its file',
    says('copilot', ['mcp', 'get', 'appdyno'], /Status: Enabled/),
  );
  const cursor = await cursorCli();
  said('cursor-agent', ['mcp', 'enable', 'appdyno']);
  await step(
    'Cursor by its command line',
    says('cursor-agent', ['mcp', 'list-tools', 'appdyno'], new RegExp(`\\(${tools}\\)`)),
  );
  const code = await askVSCode({ temp, home, project, env });
  await step(
    'VS Code, and a call from it',
    () =>
      (code.tools.length === tools && code.answer?.includes('not allowed on this server')) ||
      JSON.stringify(code),
  );
  const inspect = (/** @type {string[]} */ ...args) =>
    said('mcp-inspector', ['--cli', ...args]).text;
  await step('MCP Inspector over stdio', () => {
    const n = toolsIn(inspect('appdyno', 'mcp', '--method', 'tools/list'));
    return n === tools || `${n} tools, where Codex was given ${tools}`;
  });

  const port = await freePort();
  const url = `http://127.0.0.1:${port}/mcp`;
  const http = spawn('appdyno', ['mcp', '--http', `127.0.0.1:${port}`], {
    cwd: project,
    env,
    stdio: 'ignore',
  });
  try {
    const end = Date.now() + 30_000;
    while ((await asked(url, 'wrong')) !== 401 && Date.now() < end)
      await new Promise((r) => setTimeout(r, 200));
    await step(
      'a wrong token is refused over HTTP',
      async () => (await asked(url, 'wrong')) === 401,
    );
    said('claude', [
      'mcp',
      'add',
      '--transport',
      'http',
      'by-http',
      url,
      '--header',
      `Authorization: Bearer ${TOKEN}`,
    ]);
    await step('Claude Code over HTTP', says('claude', ['mcp', 'list'], /by-http: .*Connected/));
    const at = [`${url}/${TOKEN}`, '--transport', 'http'];
    await step(
      'MCP Inspector over HTTP',
      () => toolsIn(inspect(...at, '--method', 'tools/list')) === tools,
    );
    await step('and calls list_devices', () => {
      const text = inspect(...at, '--method', 'tools/call', '--tool-name', 'list_devices');
      return text.includes('"content"') || text;
    });
    // the commands above held this process up, which has yet to hear that the server closed the connection it asked by
    await new Promise((r) => setTimeout(r, 500));
    const second = new Client({ name: 'try-clients', version: '1' });
    const requestInit = { headers: { Authorization: `Bearer ${TOKEN}` } };
    await step('a second client is refused, as the Inspector holds the server', () =>
      second.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit })).then(
        () => 'it was let in',
        (/** @type {unknown} */ e) => String(e).includes('one client at a time') || String(e),
      ),
    );
  } finally {
    http.kill();
  }

  // the adb server outlives this run: it starts under the real home, not one about to go
  own(ADB, ['start-server']);
  const reads = [
    await firstRead(ios, simulatorName(ios)),
    await firstRead(android, emulatorName(android)),
  ];

  const clients = {
    ...Object.fromEntries(Object.entries(TRIED).map(([name, [pkg]]) => [name, versionOf(pkg)])),
    'Cursor CLI': cursor,
    'VS Code': code.version,
  };
  keep({ appdyno, on: new Date().toISOString().slice(0, 10), tools, clients, reads });
  console.log('the README and the guide say this run: read them, then commit them with the record');
} finally {
  stopRunner(home, ios);
  if (flags.keep) console.log(`left: ${temp}`);
  else rmSync(temp, { recursive: true, force: true });
}
