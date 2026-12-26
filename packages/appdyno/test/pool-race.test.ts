import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { childFile } from './child-file.js';

let child: string;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-child-'));
  child = await childFile('test/pool-race.child.ts', join(dir, 'child.mjs'));
});

const running: ChildProcessWithoutNullStreams[] = [];

afterEach(() => {
  for (const c of running.splice(0)) c.kill('SIGKILL');
});

function start(state: string) {
  const c = spawn(process.execPath, [child], { env: { ...process.env, APPDYNO_STATE_DIR: state } });
  running.push(c);
  let out = '';
  c.stdout.on('data', (d) => (out += String(d)));
  /** The first line that starts with one of `words`. */
  const said = (...words: string[]) =>
    new Promise<string>((resolve, reject) => {
      const look = () => {
        const line = out.split('\n').find((l) => words.some((w) => l.startsWith(w)));
        if (line !== undefined) resolve(line);
      };
      look();
      c.stdout.on('data', look);
      c.once('exit', (code) =>
        reject(new Error(`exited ${String(code)} before ${words.join(' or ')}`)),
      );
    });
  return { c, said };
}

describe('two processes and one free pool device', () => {
  it('lease it to exactly one, and the other waits in line until its limit', async () => {
    const state = mkdtempSync(join(tmpdir(), 'appdyno-race-'));
    mkdirSync(join(state, 'pool'), { recursive: true });
    writeFileSync(
      join(state, 'pool', 'pool.json'),
      JSON.stringify({
        devices: [
          {
            serial: 'emulator-5560',
            platform: 'android',
            name: 'pool-a',
            from: 'Pixel_9',
            made: '2026-11-18T10:00:00.000Z',
          },
        ],
      }),
    );
    const both = [start(state), start(state)];
    await Promise.all(both.map((p) => p.said('ready')));
    const ended = both.map((p) => p.said('got', 'refused'));
    for (const { c } of both) c.stdin.write('go\n');
    expect((await Promise.all(ended)).sort()).toEqual([
      'got emulator-5560',
      'refused DEVICE_CLAIMED',
    ]);
  });
});
