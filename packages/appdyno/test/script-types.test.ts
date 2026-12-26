import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { API } from 'typescript/sync';
import { afterAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../../..');

const api = new API();
afterAll(() => {
  api.close();
});

describe('a script', () => {
  it('is type-checked with the rest, as nothing else runs it', () => {
    const scripts: unknown = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'));
    expect(scripts).toHaveProperty('compilerOptions.checkJs', true);
    // the lint passes over a line after an endless loop, or after a try that has returned
    expect(scripts).toHaveProperty('compilerOptions.allowUnreachableCode', false);
    expect(scripts).toHaveProperty('include', ['**/*.mjs', '*.js', '*.ts']);
    const { typecheck } = (
      JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
        scripts: Record<string, string>;
      }
    ).scripts;
    expect(typecheck).toContain('tsc -p tsconfig.json');
  });
});

/** The files each folder's tsconfig.json takes in, none where it has no such file. */
const taken = new Map<string, Set<string>>();
function takenBy(dir: string): Set<string> {
  const known = taken.get(dir);
  if (known) return known;
  const config = join(dir, 'tsconfig.json');
  const files = new Set(existsSync(config) ? api.parseConfigFile(config).fileNames : []);
  taken.set(dir, files);
  return files;
}

/** Whether a tsconfig.json of a folder above `file`, up to the repository's own, takes it in. */
function hasTypes(file: string): boolean {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (takenBy(dir).has(file)) return true;
    if (dir === root) return false;
  }
}

/** What the lint reads, by its own word. */
const linted = () =>
  execFileSync(join(root, 'node_modules/.bin/oxlint'), ['--debug=files'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .map((f) => resolve(root, f));

describe('a file the lint reads', () => {
  it('is in a tsconfig.json above it, as the lint takes any other by the default options and says nothing', () => {
    const files = linted();
    // a source, a test, a suite, an example, a script and a config at the root
    expect(files.length).toBeGreaterThan(1_500);
    expect(files).toContain(join(root, 'vitest.config.ts'));
    expect(files.filter((f) => !hasTypes(f)).map((f) => relative(root, f))).toEqual([]);
  });
});
