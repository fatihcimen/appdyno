import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { EDIT } from '../src/client-file.js';
import { CLIENTS, SERVER, type Client } from '../src/clients.js';
import { installInProject, type ProjectOptions } from '../src/project.js';

const SHARED = CLIENTS.filter((c) => c.project);
/** The file several of them read, and one only one reads: one editor reads the first beside its own, and would start two. */
const BOTH = SHARED.filter((c) => c.project?.[0] === '.mcp.json');
const fileOf = (c: Client) => must(c.project?.[0], 'its file in a repository');
const ALONE = must(
  SHARED.find((c) => fileOf(c).includes('/') && c.format === 'jsonc'),
  'a client with a folder',
);

/** An empty home, and a repository with `files` in it. */
function repository(files: Record<string, string> = {}, git = true) {
  const at = mkdtempSync(join(tmpdir(), 'appdyno-project-'));
  const [home, root] = [join(at, 'home'), join(at, 'shop')];
  for (const d of [home, join(root, 'src/app')]) mkdirSync(d, { recursive: true });
  if (git) mkdirSync(join(root, '.git'));
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
  }
  const run = async (o: Partial<ProjectOptions> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await installInProject({
      cwd: join(root, 'src/app'),
      home,
      env: {},
      version: '1.8.0',
      yes: true,
      out: (l) => out.push(l),
      err: (l) => err.push(l),
      ...o,
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  const entry = (c: Client) =>
    EDIT[c.format].read(readFileSync(join(root, fileOf(c)), 'utf8'), c.key, SERVER);
  return { home, root, run, entry };
}

describe('install --project', () => {
  it('writes the file most clients read at the root of the repository, with the version in it', async () => {
    const { root, run, entry } = repository();
    const { code, out } = await run();
    expect(code).toBe(0);
    expect(BOTH).toHaveLength(3);
    expect(entry(must(BOTH[0], 'the first'))).toEqual({
      type: 'stdio',
      command: 'npx',
      args: ['-y', 'appdyno@1.8.0', 'mcp'],
      tools: ['*'],
    });
    const names = BOTH.map((client) => client.name);
    expect(out).toContain(
      `${names.slice(0, 2).join(', ')} and ${names.slice(2).join('')}: added to .mcp.json`,
    );
    expect(out).toContain('git add .mcp.json');
    expect(out).toContain('appdyno 1.8.0');
    expect(readdirSync(root).sort()).toEqual(['.git', '.mcp.json', 'src']);
  });

  it('writes one too for a client the repository has a folder of, and for one that is on this Mac', async () => {
    const other = must(
      SHARED.find((c) => c !== ALONE && !BOTH.includes(c)),
      'another',
    );
    const { home, root, run, entry } = repository({ [`${dirname(fileOf(ALONE))}/rules`]: '' });
    mkdirSync(dirname(join(home, must(other.files[0], 'its own file'))), { recursive: true });
    const { code, out } = await run();
    expect(code).toBe(0);
    for (const c of [must(BOTH[0], 'the first'), ALONE, other])
      expect(JSON.stringify(entry(c)), c.name).toContain('"appdyno@1.8.0"');
    expect(out).toContain(`git add .mcp.json ${[ALONE, other].map(fileOf).join(' ')}`);
    // a file of a repository is open to whoever reads that
    expect(statSync(join(root, '.mcp.json')).mode & 0o777).toBe(0o644);
  });

  it('moves the version of an entry on, and keeps what the team set in it', async () => {
    const was = {
      command: 'npx',
      args: ['-y', 'appdyno@1.7.1', 'mcp', '--locked'],
      env: { A: 'b' },
    };
    const text = `${JSON.stringify({ mcpServers: { other: { command: 'x' }, appdyno: was } }, null, 2)}\n`;
    const { root, run, entry } = repository({ '.mcp.json': text });
    const { out } = await run();
    expect(out).toContain('its entry replaced in .mcp.json');
    const both = must(BOTH[0], 'the first');
    expect(entry(both)).toMatchObject({
      args: ['-y', 'appdyno@1.8.0', 'mcp', '--locked'],
      env: { A: 'b' },
    });
    expect(readFileSync(join(root, '.mcp.json'), 'utf8')).toContain('"other"');
    // git has the file as it was: a copy beside it would only be committed by mistake
    expect(readdirSync(root).filter((f) => f.includes('backup'))).toEqual([]);
    expect((await run()).out).toContain('already right in .mcp.json');
  });

  it('keeps the limits of an entry that runs the command itself, and runs the version by npx in its place', async () => {
    const limits = ['--locked', '--allow-apps', 'com.example.shop'];
    const own = { command: 'appdyno', args: ['mcp', ...limits], env: { APPDYNO_POOL: 'ci' } };
    const { run, entry } = repository({
      '.mcp.json': JSON.stringify({ mcpServers: { appdyno: own } }),
    });
    const { code, out } = await run();
    expect(code).toBe(0);
    expect(out).toContain('its entry replaced in .mcp.json');
    expect(entry(must(BOTH[0], 'the first'))).toEqual({
      ...own,
      command: 'npx',
      args: ['-y', 'appdyno@1.8.0', 'mcp', ...limits],
    });
  });

  it('does so in the shape of each client, one that lists the command and its words together too', async () => {
    const together = SHARED.filter((c) =>
      Array.isArray(c.entry({ command: 'x', args: [] }).command),
    );
    expect(together).toHaveLength(1);
    const client = must(together[0], 'the one that does');
    for (const was of [['appdyno'], ['npx', '-y', 'appdyno@1.7.1']]) {
      const own = {
        ...client.entry({ command: 'x', args: [] }),
        command: [...was, 'mcp', '--locked'],
      };
      const text = EDIT[client.format].write('{}', client.key, SERVER, own);
      const { run, entry } = repository({ [fileOf(client)]: text });
      expect((await run()).code).toBe(0);
      expect(entry(client)).toEqual({
        ...own,
        command: ['npx', '-y', 'appdyno@1.8.0', 'mcp', '--locked'],
      });
    }
  });

  it.each([
    [
      'a copy in the repository',
      { command: 'node', args: ['node_modules/appdyno/dist/appdyno.js', 'mcp', '--locked'] },
    ],
    ['a server elsewhere', { type: 'http', url: 'https://mac.example.com/mcp' }],
  ])('leaves an entry of %s as the team wrote it, and says what to change', async (_, own) => {
    const before = JSON.stringify({ mcpServers: { appdyno: own } });
    const { root, run } = repository({ '.mcp.json': before });
    const { code, out, err } = await run();
    expect(code).toBe(1);
    expect(readFileSync(join(root, '.mcp.json'), 'utf8')).toBe(before);
    expect(err).toContain('.mcp.json is left as it is');
    expect(err).toContain('npx -y appdyno@1.8.0 mcp');
    expect(out).not.toContain('Commit that');
    // it is this server's all the same, for one who wants it out
    expect((await run({ remove: true })).out).toContain('removed from .mcp.json');
  });

  it('takes the entry out again, and begins no file to do it', async () => {
    const { root, run } = repository();
    await run();
    const { code, out } = await run({ remove: true });
    expect(code).toBe(0);
    expect(out).toContain('removed from .mcp.json');
    expect(out).not.toContain('teammate');
    expect(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'))).not.toHaveProperty(
      'mcpServers.appdyno',
    );
    const empty = repository();
    expect((await empty.run({ remove: true })).out).toContain(
      'no file of this project has appdyno',
    );
    expect(existsSync(join(empty.root, '.mcp.json'))).toBe(false);
  });

  it('shows the change on a dry run and writes nothing', async () => {
    const { root, run } = repository();
    const { out } = await run({ dryRun: true });
    expect(out).toContain('would be');
    expect(out).toContain('appdyno@1.8.0');
    expect(out).not.toContain('git add');
    expect(existsSync(join(root, '.mcp.json'))).toBe(false);
  });

  it('asks which, and with no terminal says what it would take', async () => {
    const files = Object.fromEntries(SHARED.map((c) => [fileOf(c), '']));
    const { root, run } = repository(files);
    const asked: string[] = [];
    const ask = (q: string) => (asked.push(q), Promise.resolve('1'));
    expect((await run({ yes: false, ask })).code).toBe(0);
    expect(asked).toEqual(['Add to all of these? [Y/n, or numbers] ']);
    const written = Object.keys(files).filter((f) => readFileSync(join(root, f), 'utf8') !== '');
    expect(written).toEqual(['.mcp.json']);
    const none = await repository().run({ yes: false });
    expect(none.code).toBe(2);
    expect(none.err).toContain('--yes takes all of these');
  });

  it('with no repository above, writes in the folder it runs in, and leaves a copy of a file it changes', async () => {
    const { root, run } = repository({ '.mcp.json': '{}\n' }, false);
    await run({ cwd: root });
    expect(readdirSync(root).filter((f) => f.includes('backup'))).toHaveLength(1);
  });

  it('refuses the home folder, where the file would be for every project', async () => {
    const { home, run } = repository();
    const { code, err } = await run({ cwd: home });
    expect(code).toBe(2);
    expect(err).toContain('inside your project');
    expect(readdirSync(home)).toEqual([]);
  });

  it('leaves a file it cannot read as it is, and exits 1', async () => {
    const { root, run } = repository({ '.mcp.json': '{ "a": 1, ' });
    const { code, err } = await run();
    expect(code).toBe(1);
    expect(err).toContain('refused, .mcp.json is left as it is');
    expect(readFileSync(join(root, '.mcp.json'), 'utf8')).toBe('{ "a": 1, ');
  });
});
