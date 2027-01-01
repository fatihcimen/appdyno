import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testCommand } from '../src/test-command.js';
import { childFile } from './child-file.js';

/** No device is opened for words that are wrong. */
const open = (): never => {
  throw new Error('a device was opened');
};

const run = async (...words: string[]) => {
  const said: string[] = [];
  const code = await testCommand(words, open, (line) => said.push(line), []);
  return { code, said: said.join('\n') };
};

describe('appdyno test, given wrong words', () => {
  it('exits 2 for a flag it does not take, with the flag and its usage, before a device is opened', async () => {
    for (const words of [
      ['flows', '--nope'],
      ['merge', 'a', '--out', 'b', '--nope'],
      ['share', 'a', '--nope'],
      ['comment', 'a', '--nope'],
    ]) {
      const { code, said } = await run(...words);
      expect(code, words.join(' ')).toBe(2);
      expect(said, words.join(' ')).toContain('no --nope here');
      expect(said, words.join(' ')).toContain('usage: appdyno test');
    }
  });

  it('exits 2 for --measure with --retries, as the gate takes no retried go', async () => {
    const { code, said } = await run('flows', '--measure', '--retries', '1');
    expect(code).toBe(2);
    expect(said).toMatch(/^--measure takes no --retries/);
  });

  it('exits 1 for tags that select no file, naming them, before a device is opened', async () => {
    // by the command line bundled as the package bundles it: the exit and the words are its own
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-test-tags-')));
    const main = await childFile('src/main.ts', join(dir, 'dist', 'main.js'));
    const flow = join(dir, 'a.flow');
    writeFileSync(flow, 'app dev.app\ntag ci\nlaunch\n');
    await expect(run(flow, '--tag', 'no-such-tag')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const own = (name: string) => (process.env[name] ? { [name]: process.env[name] } : {});
    const r = spawnSync(process.execPath, [main, 'test', flow, '--tag', 'no-such-tag'], {
      cwd: dir,
      encoding: 'utf8',
      // its own, and not this process's: no folder of a person's
      env: {
        ...own('PATH'),
        ...own('HOME'),
        ...own('TMPDIR'),
        ...own('APPDYNO_NATIVE_DIR'),
        ...own('APPDYNO_TOOLS_DIR'),
        APPDYNO_STATE_DIR: join(dir, 'state'),
        APPDYNO_SILENT: '1',
        APPDYNO_NO_FETCH: '1',
      },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('appdyno: no flow of 1 is selected by --tag no-such-tag\n');
  }, 120_000);
});
