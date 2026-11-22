import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { childFile } from './child-file.js';

/** A value the server is started to hide, as APPDYNO_SECRETS names one. */
const SECRET = 'fake-secret-41c9';
/** What no answer may hold: the text of a file outside the folders the server reads. */
const SENTINEL = 'outside-sentinel-9d2e';

/**
 * `run_flow` over stdio, from the command line bundled as the package bundles it, started as a client starts it: in an
 * empty project folder, with no `--allow-write`, no device it may drive, and a secret listed. Beside the project lies a
 * folder it may not read.
 */
describe('a flow over MCP, as the published server reads and exports it', () => {
  let client: Client;
  let project: string;
  let outside: string;
  /** The project by the path the temporary folder's link gives it, as a client may name it. */
  let linked: string;
  const stderr: string[] = [];

  beforeAll(async () => {
    // by its real path, as the server's own folder is: a Mac's temporary folder is under a link
    const made = mkdtempSync(join(tmpdir(), 'appdyno-mcp-reads-'));
    const root = realpathSync(made);
    linked = join(made, 'project');
    const main = await childFile('src/main.ts', join(root, 'dist', 'main.js'));
    project = join(root, 'project');
    outside = join(root, 'outside');
    mkdirSync(project);
    mkdirSync(outside);
    const own = (name: string) => (process.env[name] ? { [name]: process.env[name] } : {});
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [main, 'mcp', '--allow-devices', '^appdyno-reads-none$'],
      cwd: project,
      // its own, and not this process's: no folder or secret of a person's
      env: {
        ...own('PATH'),
        ...own('HOME'),
        ...own('TMPDIR'),
        ...own('APPDYNO_NATIVE_DIR'),
        ...own('APPDYNO_TOOLS_DIR'),
        APPDYNO_STATE_DIR: join(root, 'state'),
        APPDYNO_SILENT: '1',
        APPDYNO_NO_FETCH: '1',
        APPDYNO_SECRETS: SECRET,
      },
      stderr: 'pipe',
    });
    transport.stderr?.on('data', (d) => stderr.push(String(d)));
    client = new Client({ name: 'reads-test', version: '0' });
    await client.connect(transport);
  }, 120_000);
  afterAll(() => client.close());

  const at = (file: string, text: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  const runFlow = async (args: Record<string, unknown>) => {
    const r = await client.callTool({ name: 'run_flow', arguments: args });
    // the whole answer, as a client may show any part of it: text, structured content and code
    return { r, said: JSON.stringify(r), code: (r.structuredContent as { code?: string }).code };
  };

  it('refuses a flow outside the project, and says nothing of what it holds', async () => {
    const file = at(join(outside, 'example.flow'), `app dev.app\ntype "${SENTINEL}" id=name\n`);
    const { r, said, code } = await runFlow({ action: 'export', file });
    expect(r.isError).toBe(true);
    expect(code).toBe('POLICY_DENIED');
    expect(said).not.toContain(SENTINEL);
  });

  it('reads a flow in the project named by a link above it, by its real path', async () => {
    at(join(project, 'plain.flow'), 'app dev.app\nlaunch\n');
    const { r, said } = await runFlow({ action: 'export', file: join(linked, 'plain.flow') });
    expect(r.isError).toBeUndefined();
    expect(said).toContain('launchApp');
  });

  it('refuses a link named .flow in the project that leads to a text file outside', async () => {
    const text = at(join(outside, 'notes.txt'), `${SENTINEL} is no flow\n`);
    symlinkSync(text, join(project, 'notes.flow'));
    const { code, said } = await runFlow({ action: 'export', file: join(project, 'notes.flow') });
    expect(code).toBe('POLICY_DENIED');
    expect(said).not.toContain(SENTINEL);
  });

  it('refuses a flow in the project that runs one outside', async () => {
    at(join(outside, 'inner.flow'), `type "${SENTINEL}" id=name\n`);
    const file = at(
      join(project, 'outer.flow'),
      'app dev.app\nlaunch\nrun ../outside/inner.flow\n',
    );
    const { code, said } = await runFlow({ action: 'export', file });
    expect(code).toBe('POLICY_DENIED');
    expect(said).not.toContain(SENTINEL);
  });

  it('refuses an env file outside before any device is asked for', async () => {
    const file = at(join(project, 'plain.flow'), 'app dev.app\nlaunch\n');
    const envFile = at(join(outside, 'ci.env'), `TOKEN=${SENTINEL}\n`);
    const { code, said } = await runFlow({ action: 'test', file, envFile });
    expect(code).toBe('POLICY_DENIED');
    expect(said).toContain(`${envFile} is outside the folders this server reads and writes in`);
    expect(said).not.toContain(SENTINEL);
  });

  it('refuses to export a flow that holds a listed secret: not in the text, the structured content, a file or the refusal', async () => {
    const file = at(
      join(project, 'login.flow'),
      `app dev.app\nlaunch\ntype "${SECRET}" id=password\n`,
    );
    const to = join(project, 'login.yaml');
    const { r, said } = await runFlow({ action: 'export', file, to });
    expect(r.isError).toBe(true);
    expect((r.structuredContent as { text: string }).text).toContain(
      `${file}:3 (type) holds a listed secret, SECRET_1, as it is`,
    );
    expect(said).toContain('${SECRET_1}');
    expect(said).not.toContain(SECRET);
    expect(existsSync(to)).toBe(false);
    expect(stderr.join('')).not.toContain(SECRET);
  });
});
