import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AndroidRecord } from '../src/record-kept.js';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A device's shell as this Mac's own: the commands the record sends, run as written in a folder of the test's, with a
 * `setsid` of its own where the Mac has none.
 */
function shell() {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'setsid'), '#!/bin/sh\nexec "$@"\n', { mode: 0o755 });
  const run = (command: string, input?: string) =>
    new Promise<string>((resolve, reject) => {
      const child = execFile(
        '/bin/sh',
        ['-c', command],
        { env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` } },
        (e, out) => {
          if (e) reject(new Error(e.message, { cause: e }));
          else resolve(out);
        },
      );
      child.stdin?.end(input ?? '');
    });
  return {
    dir: join(root, 'conditions'),
    adb: {
      exec: (_: string, c: string) => run(c),
      execIn: (_: string, c: string, i: string) => run(c, i).then(() => undefined),
    },
  };
}

describe("an Android device's own record", () => {
  it('holds an entry a name, each read back as written', async () => {
    const sh = shell();
    const record = new AndroidRecord(sh.adb, 'emulator-5554', sh.dir, 0);
    expect(await record.read()).toEqual({});
    const entry = JSON.stringify({ was: 'it\'s "full" (-1)', set: '29600', at: 1 });
    await record.write('network', entry);
    await record.write('dark_mode', '{"was":"no"}');
    await record.write('../x', '{}');
    expect(await record.read()).toEqual({ network: entry, dark_mode: '{"was":"no"}' });
    expect(readFileSync(join(sh.dir, 'network.json'), 'utf8')).toBe(entry);
  });

  it('takes one put back off once the system has written the setting, and the folder with the last', async () => {
    const sh = shell();
    const record = new AndroidRecord(sh.adb, 'emulator-5554', sh.dir, 1);
    await record.write('network', '{"was":"full"}');
    await record.write('dark_mode', '{"was":"no"}');
    await record.write('network', undefined, true);
    // still there until the system's write would be on its disk
    expect(Object.keys(await record.read())).toEqual(['dark_mode', 'network']);
    await pause(1_500);
    expect(await record.read()).toEqual({ dark_mode: '{"was":"no"}' });
    await record.write('dark_mode', undefined, true);
    await pause(1_500);
    expect(existsSync(sh.dir)).toBe(false);
  });

  it('takes one that put nothing back off at once, and the folder with the last', async () => {
    const sh = shell();
    const record = new AndroidRecord(sh.adb, 'emulator-5554', sh.dir, 1);
    await record.write('location_switch', '{"was":"on"}');
    await record.write('location_switch', undefined);
    expect(await record.read()).toEqual({});
    expect(existsSync(sh.dir)).toBe(false);
  });

  it('keeps an entry written again in the place of one taken off', async () => {
    const sh = shell();
    const record = new AndroidRecord(sh.adb, 'emulator-5554', sh.dir, 1);
    await record.write('network', '{"was":"full","at":1}');
    await record.write('network', undefined, true);
    await record.write('network', '{"was":"full","at":2}');
    await pause(1_500);
    expect(await record.read()).toEqual({ network: '{"was":"full","at":2}' });
  });
});
