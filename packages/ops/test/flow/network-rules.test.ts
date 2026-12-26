import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { deviceStateFile, must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures } from '../../src/network-capture.js';
import { ruleId } from '../../src/network-rules.js';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

const TIMES = 200;

/**
 * Another process changing its own rule of the capture as often, under the same lock as the state file's: a directory
 * beside it, made by one process at a time. Each change counts its rule's delay up by one, from what the file holds.
 */
const OTHER = `
const { mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } = require('node:fs');
const [file, times] = process.argv.slice(1);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
console.log('up');
for (let i = 0; i < Number(times); i++) {
  for (;;) {
    try { mkdirSync(file + '.lock'); break; } catch { pause(1); }
  }
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    c.rules = c.rules.map((l) => l.startsWith('"c.test/theirs"') ? l.replace(/delayMs=(\\d+)/, (_, n) => 'delayMs=' + (Number(n) + 1)) : l);
    writeFileSync(file + '.other', JSON.stringify(c));
    renameSync(file + '.other', file);
  } finally {
    rmdirSync(file + '.lock');
  }
  pause(2);
}`;

describe("a capture's rules changed by two processes at once", () => {
  const at = probeSetup();

  it('loses no change of either, each of its own rule', async () => {
    const call = callerOf(at.helpers.context());
    const serial = at.device.serial;
    await call('capture_network', {
      action: 'mock',
      rules: ['p.test/mine delayMs=0', 'c.test/theirs delayMs=0'],
    });
    const delay = (line: string) => Number(/delayMs=(\d+)/.exec(line)?.[1]);
    const other = spawn(process.execPath, [
      '-e',
      OTHER,
      deviceStateFile('network', serial),
      `${TIMES}`,
    ]);
    const ended = once(other, 'exit') as Promise<[number]>;
    await once(must(other.stdout, 'its output'), 'data');
    // each of this one's changes is of its rule alone, by its id, from where the last left it
    for (let i = 0; i < TIMES; i++) {
      const mine = must(
        captures.read(serial)?.rules?.find((l) => l.startsWith('"p.test/mine"')),
        'this one',
      );
      await call('capture_network', {
        action: 'mock',
        rule: ruleId(mine),
        rules: [`p.test/mine delayMs=${delay(mine) + 1}`],
      });
    }
    expect(await ended).toEqual([0, null]);
    expect(captures.read(serial)?.rules).toEqual([
      `"p.test/mine" delayMs=${TIMES}`,
      `"c.test/theirs" delayMs=${TIMES}`,
    ]);
  });
});
