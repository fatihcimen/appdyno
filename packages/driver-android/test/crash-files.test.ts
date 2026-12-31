import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { must } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { FILES_KEPT, keepNewestFiles } from '../src/crash-files.js';
import { androidCrashes } from '../src/crashes.js';

const APP = 'dev.app';

/** A crash as the system says it twice: in its exits, to the millisecond, and in its dropbox, to the second. */
type Crash = { at: string; pid: number; thrown: string };
const FIRST: Crash = { at: '2026-12-31 12:33:38.542', pid: 6374, thrown: 'first' };
/** Two seconds after the first, as an app that crashes at each start does. */
const SECOND: Crash = { at: '2026-12-31 12:33:40.100', pid: 6402, thrown: 'second' };

const exitsOf = (crashes: Crash[]) =>
  [
    `ACTIVITY MANAGER PROCESS EXIT INFO (dumpsys activity exit-info)
  package: ${APP}
    Historical Process Exit for uid=10193`,
    ...crashes.map(
      (c, i) => `        ApplicationExitInfo #${String(i)}:
          timestamp=${c.at} pid=${String(c.pid)} realUid=10193 packageUid=10193 definingUid=10193 user=0
          process=${APP} reason=4 (APP CRASH(EXCEPTION)) subreason=0 (UNKNOWN) status=0
          importance=100 pss=0.00 rss=0.00 description=crash state=empty trace=null`,
    ),
  ].join('\n');
const dropsOf = (crashes: Crash[]) =>
  crashes
    .map(
      (c) => `========================================
${c.at.slice(0, 19)} data_app_crash (text, 900 bytes)
Process: ${APP}
PID: ${String(c.pid)}

java.lang.IllegalStateException: ${c.thrown}
\tat dev.app.Main.onClick(Main.kt:1)
`,
    )
    .join('\n');

describe('the files of an app\u2019s crashes', () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'crash-files-'));
    vi.stubEnv('APPDYNO_STATE_DIR', state);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(state, { recursive: true, force: true });
  });

  const read = async (exits: Crash[], drops: Crash[], serial = 'emulator-5554') => {
    const adb = {
      exec: (_serial: string, command: string) =>
        Promise.resolve(command.includes('exit-info') ? exitsOf(exits) : dropsOf(drops)),
    } as unknown as Adb;
    const { reports } = await androidCrashes(adb, serial, { app: APP, limit: 5 });
    return reports.map((r) => ({ ...r, file: must(r.file, 'a file') }));
  };
  const kept = () => readdirSync(join(state, 'crashes')).sort();

  it('is one for each crash, of that crash alone', async () => {
    const reports = await read([SECOND, FIRST], [FIRST, SECOND]);
    expect(reports.map((r) => basename(r.file))).toEqual([
      'dev.app-emulator-5554-2026-12-31T12-33-40.100-6402.txt',
      'dev.app-emulator-5554-2026-12-31T12-33-38.542-6374.txt',
    ]);
    // each with its own stack, though both came within the seconds that join an exit with one
    expect(reports.map((r) => r.detail?.split('\n')[0])).toEqual([
      'java.lang.IllegalStateException: second',
      'java.lang.IllegalStateException: first',
    ]);
    const [second, first] = reports.map((r) => readFileSync(r.file, 'utf8'));
    expect(second).toContain('pid=6402');
    expect(second).toContain('IllegalStateException: second');
    expect(second).not.toMatch(/6374|first/);
    expect(first).toContain('pid=6374');
    expect(first).toContain('IllegalStateException: first');
    expect(first).not.toMatch(/6402|second/);
  });

  it('is made once, whatever crashed since', async () => {
    const file = (await read([FIRST], [FIRST]))[0]?.file ?? '';
    const long = new Date('2026-01-01T00:00:00Z');
    utimesSync(file, long, long);
    const again = await read([SECOND, FIRST], [FIRST, SECOND]);
    expect(again[1]?.file).toBe(file);
    expect(statSync(file).mtime).toEqual(long);
    expect(kept()).toHaveLength(2);
  });

  it('is written again where the stack came after the exit, or the exit after the stack', async () => {
    const [early] = await read([FIRST], []);
    expect(readFileSync(early?.file ?? '', 'utf8')).not.toContain('IllegalStateException');
    const [whole] = await read([FIRST], [FIRST]);
    expect(whole?.file).toBe(early?.file);
    expect(readFileSync(whole?.file ?? '', 'utf8')).toContain('IllegalStateException: first');

    const [stack] = await read([], [SECOND]);
    expect(readFileSync(stack?.file ?? '', 'utf8')).not.toContain('pid=6402');
    const [both] = await read([SECOND], [SECOND]);
    expect(both?.file).toBe(stack?.file);
    expect(readFileSync(both?.file ?? '', 'utf8')).toContain('pid=6402');
    // what the device forgot since is not taken from the file
    await read([], [FIRST]);
    expect(readFileSync(whole?.file ?? '', 'utf8')).toContain('pid=6374');
    expect(kept()).toHaveLength(2);
  });

  it('is of one device: another\u2019s crash of the same moment has its own', async () => {
    const [here] = await read([FIRST], [FIRST]);
    const [there] = await read([FIRST], [FIRST], '192.168.1.5:5555');
    expect(there?.file).not.toBe(here?.file);
    expect(basename(there?.file ?? '')).toBe(
      'dev.app-192.168.1.5_5555-2026-12-31T12-33-38.542-6374.txt',
    );
  });

  it('goes past the newest of its app on its device, with what named it, and never one just listed', async () => {
    const dir = join(state, 'crashes');
    mkdirSync(dir);
    const at = (minute: number, pid = 1) =>
      `dev.app-R1-2026-12-31T12-${String(minute).padStart(2, '0')}-00.000-${String(pid)}`;
    for (let i = 0; i < FILES_KEPT + 3; i++) writeFileSync(join(dir, `${at(i)}.txt`), '');
    writeFileSync(join(dir, `${at(1)}.symbolicated.txt`), '');
    // as versions before named theirs: a read's, each with every crash the device held
    writeFileSync(join(dir, 'dev.app-1767000000000.txt'), '');
    writeFileSync(join(dir, 'dev.app-1767000000000-0.symbolicated.txt'), '');
    const others = [
      'dev.app-R2-2026-12-31T11-00-00.000-1.txt',
      'dev.app.other-1767000000000.txt',
      'dev.app.other-R1-2026-12-31T11-00-00.000-1.txt',
    ];
    for (const name of others) writeFileSync(join(dir, name), '');
    await keepNewestFiles(dir, { app: APP, serial: 'R1' }, [join(dir, `${at(0)}.txt`)]);
    const left = kept();
    expect(left).toEqual(expect.arrayContaining(others));
    expect(left).toContain(`${at(0)}.txt`);
    expect(left).toContain(`${at(3)}.txt`);
    expect(left.filter((f) => !others.includes(f))).toHaveLength(FILES_KEPT + 1);
    expect(left.filter((f) => /17670|symbolicated/.test(f))).toEqual([
      'dev.app.other-1767000000000.txt',
    ]);
  });
});
