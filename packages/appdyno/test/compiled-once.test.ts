import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };

/**
 * `appdyno` as npm links it: the file its `bin` names, which loads the command line beside it. The command line here is
 * a stand-in that says its words and ends as told.
 */
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-compiled-')));
const bin = join(dir, 'dist/appdyno.js');

beforeAll(async () => {
  await build({
    absWorkingDir: join(import.meta.dirname, '..'),
    entryPoints: ['src/appdyno.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['./main.js'],
    outfile: bin,
    logLevel: 'silent',
  });
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(
    join(dir, 'dist/main.js'),
    'console.log(process.argv.slice(2).join(" "));\nprocess.exitCode = await Promise.resolve(3);\n',
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (temp: string, env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [bin, 'tap-screen', '--ref', '@e1'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, TMPDIR: temp, ...env },
  });
const said = { status: 3, stdout: 'tap-screen --ref @e1\n', stderr: '' };

describe('the command line, compiled once', () => {
  it('is what npm links, and runs the command line with its words and its exit', () => {
    expect(pkg.bin).toEqual({ appdyno: 'dist/appdyno.js' });
  });

  it("keeps its compiled code in this person's own temporary folder, and runs the same from it", () => {
    const temp = mkdtempSync(join(dir, 'own-'));
    expect(run(temp)).toMatchObject(said);
    const kept = () => readdirSync(temp, { recursive: true, encoding: 'utf8' }).sort();
    const first = kept();
    expect(first.length).toBeGreaterThan(1);
    expect(run(temp)).toMatchObject(said);
    expect(kept()).toEqual(first);
  });

  it('keeps none in a temporary folder others may write in, as what lies there is run', () => {
    const temp = mkdtempSync(join(dir, 'shared-'));
    chmodSync(temp, 0o777);
    expect(run(temp)).toMatchObject(said);
    expect(readdirSync(temp)).toEqual([]);
  });

  it('runs as before where the folder cannot be read or is not there', () => {
    expect(run(join(dir, 'no-such'))).toMatchObject(said);
  });
});
