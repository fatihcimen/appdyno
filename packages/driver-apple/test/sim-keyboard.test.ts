import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { onMac } from '@appdyno/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { keyboardRecord } from '../src/sim-keyboard.js';
import { helperBinary } from '../src/simhelper.js';

const run = promisify(execFile);
/** The simulator's last boot, as CoreSimulator gives it, in ms. */
const BOOT = 1_796_990_000_000;

/**
 * The record of the keyboard language last given to a simulator, by the input helper itself, compiled as a Mac compiles
 * it on first use, and asked with no simulator what it would do: its wait before each give, or -1 for none.
 */
describe.skipIf(!onMac())("the record of a simulator keyboard's language", () => {
  let helper = '';
  beforeAll(async () => {
    helper = await helperBinary('SimHID');
  }, 300_000);

  /** One helper process, asked for each language in turn. */
  const asks = async (file: string, ...languages: string[]) => {
    const args = ['--record-check', file, String(BOOT), ...languages];
    const { stdout } = await run(helper, args, { timeout: 30_000 });
    return stdout
      .trim()
      .split('\n')
      .map((line) => (JSON.parse(line) as { wait: number }).wait);
  };
  const recorded = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as unknown;
  /** A record as another process left it: this one's, which is not the helper's. */
  const left = (file: string, record: object | string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof record === 'string' ? record : JSON.stringify(record));
  };

  it('gives where there is none, and records the give whole by the boot it was of', async () => {
    const file = keyboardRecord('first');
    const before = Date.now();
    expect(await asks(file, 'en')).toEqual([0]);
    expect(recorded(file)).toEqual({
      language: 'en',
      at: expect.any(Number) as number,
      pid: expect.any(Number) as number,
      boot: BOOT,
    });
    expect((recorded(file) as { at: number }).at).toBeGreaterThanOrEqual(before - 1_000);
    // by a rename, which leaves nothing beside the records: a write in place could be read half done
    expect(readdirSync(dirname(file)).filter((f) => !f.endsWith('.json'))).toEqual([]);
  });

  it('gives no language the record holds, whoever gave it, and gives one it does not', async () => {
    const file = keyboardRecord('held');
    await asks(file, 'en');
    expect(await asks(file, 'en')).toEqual([-1]);
    expect(await asks(file, 'en', 'en')).toEqual([-1, -1]);
  });

  it("gives a window's Turkish again after an agent's US keyboard, after what is left of 4 s since it", async () => {
    const file = keyboardRecord('apart');
    left(file, { language: 'en', at: Date.now() - 1_000, pid: process.pid, boot: BOOT });
    // and its own give after that at once: this process's own gives come in order
    const [turkish, us] = await asks(file, 'tr', 'en');
    expect(turkish).toBeGreaterThan(0);
    expect(turkish).toBeLessThanOrEqual(3_000);
    expect(us).toBe(0);
    left(file, { language: 'en', at: Date.now() - 5_000, pid: process.pid, boot: BOOT });
    expect(await asks(file, 'tr')).toEqual([0]);
    // a clock set back since waits 4 s at most
    left(file, { language: 'en', at: Date.now() + 60_000, pid: process.pid, boot: BOOT });
    expect(await asks(file, 'tr')).toEqual([4_000]);
  });

  it('takes a record of an earlier boot, or one it cannot read, for none, and gives', async () => {
    const file = keyboardRecord('stale');
    const now = Date.now();
    for (const stale of [
      { language: 'en', at: now, pid: process.pid, boot: BOOT - 60_000 },
      { language: 'en', at: now, pid: process.pid },
      { language: 'en', at: String(now), pid: process.pid, boot: BOOT },
      'en',
      '',
    ]) {
      left(file, stale);
      expect(await asks(file, 'en'), JSON.stringify(stale)).toEqual([0]);
      expect(recorded(file)).toMatchObject({ language: 'en', boot: BOOT });
    }
  });
});
