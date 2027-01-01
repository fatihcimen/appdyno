// VS Code as `try-clients.mjs` tries it: this Mac's own app, behind every other window, with settings and extensions of its
// own, signed in to nothing. A test extension starts the MCP servers VS Code found, lists the tools it has of appdyno and
// calls one, which an extension may do with no account and no model.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const APPS = ['/Applications', join(homedir(), 'Applications')].map((d) =>
  join(d, 'Visual Studio Code.app'),
);
const WAIT_MS = 180_000;

/** Nothing sent, nothing looked for, and no question whether the run's own empty folder is trusted. */
const SETTINGS = {
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoUpdate': false,
  'extensions.autoCheckUpdates': false,
  'security.workspace.trust.enabled': false,
  'workbench.startupEditor': 'none',
  'workbench.enableExperiments': false,
};

/** @typedef {{ version: string; tools: string[]; answer?: string; error?: string }} Said */

/** Run inside VS Code, so it is written out as it stands. @param {string} to */
const extension = (to) => `
const vscode = require('vscode');
const { renameSync, writeFileSync } = require('node:fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
exports.activate = () => {};
exports.run = async () => {
  const said = { version: vscode.version, tools: [] };
  const ours = () => vscode.lm.tools.map((t) => t.name).filter((n) => n.startsWith('mcp_appdyno_'));
  try {
    // it finds its servers some time after it has started
    for (let n = 0; n < 20 && ours().length === 0; n++) {
      await wait(2000);
      const start = vscode.commands.executeCommand('workbench.mcp.startServer', '*', { autoTrustChanges: true });
      await Promise.race([start, wait(20000)]);
    }
    said.tools = ours();
    const call = vscode.lm.invokeTool('mcp_appdyno_list_devices', { input: {}, toolInvocationToken: undefined });
    const answer = await Promise.race([call, wait(60000)]);
    said.answer = answer && answer.content.map((c) => c.value).join(' ');
  } catch (e) {
    said.error = String(e);
  }
  writeFileSync(${JSON.stringify(`${to}.part`)}, JSON.stringify(said));
  renameSync(${JSON.stringify(`${to}.part`)}, ${JSON.stringify(to)});
};
`;

/**
 * What VS Code has of appdyno with `project` open, from the files `appdyno install` wrote under `home`.
 * @param {{ temp: string; home: string; project: string; env: Record<string, string> }} o
 * @returns {Promise<Said>}
 */
export async function askVSCode({ temp, home, project, env }) {
  const app = APPS.find((a) => existsSync(a));
  if (!app) throw new Error('VS Code is not in Applications: this run tries it, so install it');
  const data = join(home, 'Library/Application Support/Code');
  const [own, said] = [join(temp, 'vscode'), join(temp, 'vscode-said.json')];
  for (const d of [join(data, 'User'), join(own, 'extensions')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(data, 'User/settings.json'), JSON.stringify(SETTINGS));
  const manifest = { name: 'asks', publisher: 'local', version: '0.0.1', main: './main.js' };
  const engines = { vscode: '^1.100.0' };
  writeFileSync(
    join(own, 'package.json'),
    JSON.stringify({ ...manifest, engines, activationEvents: ['*'] }),
  );
  writeFileSync(join(own, 'main.js'), extension(said));
  // its socket stands in its data folder, and macOS takes no path of one over 103 characters: VS Code ended at once
  const near = mkdtempSync(join(tmpdir(), 'code-'));
  symlinkSync(data, join(near, 'd'));
  // VSCODE_CLI: it takes the PATH it is given, and asks no shell of this Mac's for another
  const given = Object.entries({ ...env, VSCODE_CLI: '1' });
  const opened = spawnSync('open', [
    ...['-g', '-n', '-a', app, ...given.flatMap(([k, v]) => ['--env', `${k}=${v}`]), '--args'],
    `--user-data-dir=${join(near, 'd')}`,
    `--extensions-dir=${join(own, 'extensions')}`,
    `--extensionDevelopmentPath=${own}`,
    `--extensionTestsPath=${join(own, 'main.js')}`,
    // the run's own home has no keychain, and VS Code waits for one before it starts a server
    '--use-inmemory-secretstorage',
    ...['--disable-gpu', '--disable-telemetry', '--disable-updates', '--skip-welcome', project],
  ]);
  if (opened.status !== 0) throw new Error(`VS Code did not open: ${String(opened.stderr)}`);
  const end = Date.now() + WAIT_MS;
  while (!existsSync(said)) {
    if (Date.now() > end)
      throw new Error('VS Code said nothing in 3 minutes: close its window if it stands open');
    await setTimeout(500);
  }
  rmSync(near, { recursive: true });
  return /** @type {Said} */ (JSON.parse(readFileSync(said, 'utf8')));
}
