import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AndroidRecord } from '../src/record-kept.js';

/** A device's shell as this Mac's own: the commands the record sends, run as written in a folder of the test's. */
function shell() {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
  const run = (command: string, input?: string) =>
    new Promise<string>((resolve, reject) => {
      const child = execFile('/bin/sh', ['-c', command], (e, out) => {
        if (e) reject(new Error(e.message, { cause: e }));
        else resolve(out);
      });
      // a command that reads nothing may be gone before its input is written, as Linux's quick sh is
      child.stdin?.on('error', () => undefined);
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

/**
 * A record whose settings reach the device's disk when the test says they have, no real time later. `written` lets go of
 * each wait so far; what the record does after one is done once `done` is.
 */
function recordOf() {
  const sh = shell();
  const waits: (() => void)[] = [];
  const record = new AndroidRecord(
    sh.adb,
    'emulator-5554',
    sh.dir,
    () => new Promise<void>((r) => waits.push(r)),
  );
  const written = () => {
    for (const r of waits.splice(0)) r();
  };
  const done = () => new Promise((r) => setImmediate(r));
  return { sh, record, written, done };
}

describe("an Android device's own record", () => {
  it('holds an entry a name, each read back as written, and takes it off as written', async () => {
    const { sh, record, written } = recordOf();
    expect(await record.read()).toEqual({});
    const entry = JSON.stringify({ was: 'it\'s "full" (-1)', set: '29600', at: 1 });
    await record.write('network', entry);
    await record.write('dark_mode', '{"was":"no"}');
    await record.write('../x', '{}');
    expect(await record.read()).toEqual({ network: entry, dark_mode: '{"was":"no"}' });
    expect(readFileSync(join(sh.dir, 'network.json'), 'utf8')).toBe(entry);
    // taken off where it is still the one written, its quotes and all
    await record.write('network', undefined, true);
    written();
    await record.settled();
    expect(await record.read()).toEqual({ dark_mode: '{"was":"no"}' });
  });

  it('takes one put back off once the setting is on the disk, and the folder with the last', async () => {
    const { sh, record, written } = recordOf();
    await record.write('network', '{"was":"full","set":"29600"}');
    await record.write('dark_mode', '{"was":"no"}');
    await record.write('network', undefined, true);
    // still there until the system's write is on its disk
    expect(Object.keys(await record.read())).toEqual(['dark_mode', 'network']);
    written();
    await record.settled();
    expect(await record.read()).toEqual({ dark_mode: '{"was":"no"}' });
    await record.write('dark_mode', undefined, true);
    written();
    // a session's end waits for it
    await record.settled();
    expect(existsSync(sh.dir)).toBe(false);
  });

  it('takes one that put nothing back off at once, and the folder with the last', async () => {
    const { sh, record } = recordOf();
    await record.write('location_switch', '{"was":"on"}');
    await record.write('location_switch', undefined);
    expect(await record.read()).toEqual({});
    expect(existsSync(sh.dir)).toBe(false);
  });

  it('keeps an entry written again in the place of one waiting', async () => {
    const { record, written, done } = recordOf();
    await record.write('network', '{"was":"full","at":1}');
    await record.write('network', undefined, true);
    await record.write('network', '{"was":"full","at":2}');
    written();
    await done();
    await record.settled();
    expect(await record.read()).toEqual({ network: '{"was":"full","at":2}' });
  });

  it('waits 5 s at most for a device that does not answer a take-off', async () => {
    const asked: ({ timeoutMs?: number } | undefined)[] = [];
    const record = new AndroidRecord(
      {
        exec: (_: string, __: string, opts?: { timeoutMs?: number }) => {
          asked.push(opts);
          return Promise.resolve('');
        },
        execIn: () => Promise.resolve(),
      },
      'emulator-5554',
      '/data/local/tmp/kept',
      () => Promise.resolve(),
    );
    await record.write('network', '{"was":"full"}');
    await record.write('network', undefined, true);
    await record.write('dark_mode', undefined);
    await record.settled();
    expect(asked).toEqual([{ timeoutMs: 5_000 }, { timeoutMs: 5_000 }]);
  });

  it('leaves an entry another process wrote in the place of one waiting', async () => {
    const { sh, record, written } = recordOf();
    await record.write('network', '{"was":"full","at":1}');
    await record.write('network', undefined, true);
    writeFileSync(join(sh.dir, 'network.json'), '{"was":"full","at":2}');
    written();
    await record.settled();
    expect(await record.read()).toEqual({ network: '{"was":"full","at":2}' });
  });
});
