import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { debugWords, holderBy } from '../src/debug-command.js';

describe('appdyno debug', () => {
  it.each([
    [['stacks'], ['stacks']],
    [
      ['break', 'Cart.swift:31', '--hits', '2'],
      ['break', '--at', 'Cart.swift:31', '--hits', '2'],
    ],
    [
      ['break', '--app', 'dev.app', 'throw'],
      ['break', '--app', 'dev.app', '--at', 'throw'],
    ],
    [
      ['evaluate', 'cart.total + 1', '--yes'],
      ['evaluate', '--expression', 'cart.total + 1', '--yes'],
    ],
    [['clear'], ['clear']],
    [
      ['clear', 'total'],
      ['clear', '--at', 'total'],
    ],
    // as the operation itself takes them
    [
      ['break', '--at', 'total'],
      ['break', '--at', 'total'],
    ],
  ])('takes %j as debug-app %j', (typed, words) => {
    expect(debugWords(typed)).toEqual(words);
  });
});

/** A command that says `line`, as the holder does once it is attached or could not be. */
const saying = (script: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'appdyno-holder-')), 'main.mjs');
  writeFileSync(file, script);
  return holderBy([process.execPath, file]);
};

describe('the process that holds a debugger past its command', () => {
  it('is started with the device and the app, and waited for until it is attached', async () => {
    const hold = saying(
      `const said = process.argv.slice(2).join(' ') === 'debug hold --device S1 --app dev.app' ? {} : { message: process.argv.join(' '), code: 'INTERNAL' };
       console.log(JSON.stringify(said));
       setTimeout(() => {}, 300);`,
    );
    const at = Date.now();
    await hold('S1', 'dev.app');
    // its own end is not waited for
    expect(Date.now() - at).toBeLessThan(5_000);
  });

  it('refuses as that process was refused', async () => {
    const hold = saying(
      `console.log(JSON.stringify({ code: 'APP_NOT_RUNNING', message: 'dev.app is not running', hint: 'launch it' }))`,
    );
    await expect(hold('S1', 'dev.app')).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
      message: 'dev.app is not running',
      hint: 'launch it',
    });
  });

  it('says that it ended with no word', async () => {
    await expect(saying('process.exit(3)')('S1', 'dev.app')).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'the process that holds the debugger ended before it was attached',
    });
  });
});
