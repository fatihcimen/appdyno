import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installCommand } from '../src/setup.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** A repository to run the command in, with a home that has no client, and this package at version 3.2.1. */
function inRepository() {
  const at = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-command-')));
  const [home, project, root] = [join(at, 'home'), join(at, 'shop'), join(at, 'package')];
  for (const d of [home, join(project, '.git'), root]) mkdirSync(d, { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"appdyno","version":"3.2.1"}');
  vi.stubEnv('HOME', home);
  vi.spyOn(process, 'cwd').mockReturnValue(project);
  vi.spyOn(console, 'log').mockReturnValue();
  const err: string[] = [];
  const run = (...args: string[]) => installCommand(args, root, [], (l) => err.push(l));
  return { project, err, run };
}

describe('appdyno install --project', () => {
  it('writes the file of the repository it is run in, at its own version', async () => {
    const { project, run } = inRepository();
    expect(await run('--project', '--yes')).toBe(0);
    expect(readFileSync(join(project, '.mcp.json'), 'utf8')).toContain('"appdyno@3.2.1"');
  });

  it('refuses what is a word of one person beside it', async () => {
    const { err, run } = inRepository();
    for (const flag of ['--check', '--ask-each-tool', '--always-allow'])
      expect(await run('--project', flag), flag).toBe(2);
    expect(err).toHaveLength(3);
    expect(err[0]).toContain('of one Mac');
  });
});
