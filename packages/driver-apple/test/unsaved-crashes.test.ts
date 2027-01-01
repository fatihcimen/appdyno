import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { crashExits, simulatorCrashes } from '../src/crashes.js';
import { reporterLogArgs, unsavedCrashes } from '../src/unsaved-crashes.js';

const UDID = '8BC57F11-901C-4DF6-A2B9-2A3B7DE1B79D';
const OTHER = '11111111-2222-3333-4444-555555555555';
const APP = 'dev.appdyno.fixture';

/** A time as macOS's log writes it, `ms` ago, in UTC. */
const stamp = (ms: number) =>
  new Date(Date.now() - ms).toISOString().replace('T', ' ').replace('Z', '000+0000');

/** What macOS 26.7's crash reporter logs of one crash, as `log show --style ndjson` gives it. */
const crash = ({
  udid = UDID,
  app = APP,
  ago = 1_000,
  thread = 1,
  said = "ASI found [libswiftCore.dylib] (sensitive) 'Fixture/ListScreen.swift:40: Fatal error: fixture crash\n'",
  result = 'FAILED: Log limit exceeded',
}: {
  udid?: string;
  app?: string;
  ago?: number;
  thread?: number;
  said?: string | null;
  result?: string;
} = {}) =>
  [
    'Parsing corpse data for pid 61719',
    "ASI found [dyld_sim] (sensitive) 'dyld config: DYLD_SHARED_CACHE_DIR=/private/var/run'",
    said,
    `ASI found [libsystem_sim_platform.dylib] (sensitive) 'CoreSimulator 1174.21 - Device: try1 (${udid}) - Runtime: iOS 27.2 (24B8117) - DeviceType: iPhone 17 Pro'`,
    `loadStoreInfo [platform 7] ${app} from file:///Users/x/Library/Developer/CoreSimulator/Devices/${udid}/data/Containers/Bundle/Application/A/Fixture.app/`,
    `client log create type 309 result ${result}`,
  ]
    .filter((m) => m !== null)
    .map((eventMessage, i) =>
      JSON.stringify({ timestamp: stamp(ago - i), threadID: thread, eventMessage }),
    );

const logOf = (...crashes: string[][]) =>
  `${crashes.flat().join('\n')}\n{"count":9,"finished":1}\n`;

describe('a crash macOS wrote no report of', () => {
  it('is read from what its crash reporter logged: when, and why', () => {
    const [found, ...more] = unsavedCrashes(logOf(crash({ ago: 5_000 })), UDID, { app: APP });
    expect(more).toEqual([]);
    expect(found?.reason).toBe('Fixture/ListScreen.swift:40: Fatal error: fixture crash');
    expect(Math.abs(Date.parse(found?.at ?? '') - (Date.now() - 5_000))).toBeLessThan(500);
    expect(found).not.toHaveProperty('file');
    expect(found?.unkept).toBe(true);
  });

  it('is only one whose report was refused, of this app on this simulator', () => {
    const log = logOf(
      crash({ result: 'success: /Users/x/Library/Logs/DiagnosticReports/Fixture-1.ips' }),
      crash({ udid: OTHER }),
      crash({ app: 'dev.appdyno.other' }),
    );
    expect(unsavedCrashes(log, UDID, { app: APP })).toEqual([]);
  });

  it('is told apart from one reported at the same moment, by its thread', () => {
    const mine = crash({ thread: 1 });
    const theirs = crash({
      thread: 2,
      app: 'dev.appdyno.other',
      said: "ASI found [libswiftCore.dylib] (sensitive) 'Other.swift:1: Fatal error: theirs'",
    });
    const mixed = mine.flatMap((l, i) => [l, theirs[i] ?? '']);
    const found = unsavedCrashes(logOf(mixed), UDID, { app: APP });
    expect(found.map((r) => r.reason)).toEqual([
      'Fixture/ListScreen.swift:40: Fatal error: fixture crash',
    ]);
  });

  it("says an extension's is its own, and leaves it out where the app's end alone is asked for", () => {
    const log = logOf(crash({ app: `${APP}.Widgets` }));
    expect(unsavedCrashes(log, UDID, { app: APP })[0]?.reason).toBe(
      `Fixture/ListScreen.swift:40: Fatal error: fixture crash, in its extension ${APP}.Widgets`,
    );
    expect(unsavedCrashes(log, UDID, { app: APP, own: true })).toEqual([]);
  });

  it('is still one where the log says nothing of why, or hides it', () => {
    for (const said of [null, 'ASI found [libswiftCore.dylib] (sensitive) <private>'])
      expect(unsavedCrashes(logOf(crash({ said })), UDID, { app: APP })[0]?.reason).toBe(
        'it crashed, and the log does not say why',
      );
  });

  it('asks the log for its crash reporter alone, from a time in this zone', () => {
    const args = reporterLogArgs(new Date(2027, 0, 1, 4, 58, 7).getTime());
    expect(args.slice(0, 5)).toEqual([
      'show',
      '--style',
      'ndjson',
      '--start',
      '2027-01-01 04:58:07',
    ]);
    expect(args.at(-1)).toMatch(/^process == "ReportCrash" AND \(/);
  });
});

describe("a simulator's crashes with those macOS wrote no report of", () => {
  const ips = (ago: number) =>
    [
      JSON.stringify({
        bundleID: APP,
        timestamp: stamp(ago).replace('000+', ' +'),
        bug_type: '309',
      }),
      JSON.stringify({
        procPath: `/Users/x/Library/Developer/CoreSimulator/Devices/${UDID}/data/A/Fixture.app/Fixture`,
        exception: { type: 'EXC_BREAKPOINT', signal: 'SIGTRAP' },
      }),
    ].join('\n');
  const folder = (...ago: number[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-unsaved-'));
    for (const ms of ago) {
      const file = join(dir, `Fixture-${String(ms)}.ips`);
      writeFileSync(file, ips(ms));
      utimesSync(file, (Date.now() - ms) / 1000, (Date.now() - ms) / 1000);
    }
    return dir;
  };

  it('lists them by their time among the others, and says why they have no file', async () => {
    const read = () => Promise.resolve(logOf(crash({ ago: 30_000 }), crash({ ago: 2_000 })));
    const a = await simulatorCrashes(UDID, { app: APP, limit: 5 }, folder(10_000, 60_000), read);
    expect(a.reports.map((r) => (r.file ? 'file' : 'log'))).toEqual(['log', 'file', 'log', 'file']);
    expect(a.note).toBe(
      "2 with no report file: macOS keeps about 25 a day of one crash. Why each ended is from this Mac's log",
    );
    const two = await simulatorCrashes(UDID, { app: APP, limit: 1 }, folder(10_000), read);
    expect(two.reports.map((r) => r.unkept)).toEqual([true]);
    expect(two.note).toMatch(/^1 with no report file/);
  });

  it('looks from the time asked about, else ten minutes back', async () => {
    const read = vi.fn((_from: number) => Promise.resolve(''));
    const since = Date.now() - 90_000;
    await simulatorCrashes(UDID, { app: APP, limit: 5, since }, folder(), read);
    await simulatorCrashes(UDID, { app: APP, limit: 5 }, folder(), read);
    expect(read.mock.calls[0]?.[0]).toBe(since);
    expect(Math.round((Date.now() - (read.mock.calls[1]?.[0] ?? 0)) / 60_000)).toBe(10);
  });

  it('reads no log where it is asked again in a moment, or has all it was asked for', async () => {
    const read = vi.fn(() => Promise.resolve(logOf(crash())));
    const since = Date.now() - 60_000;
    const q = { app: APP, limit: 1, since };
    expect((await simulatorCrashes(UDID, { ...q, quick: true }, folder(), read)).reports).toEqual(
      [],
    );
    expect((await simulatorCrashes(UDID, q, folder(10_000), read)).reports).toHaveLength(1);
    expect(read).not.toHaveBeenCalled();
  });

  it('leaves out one from before the time asked about, whose lines the log gives by the second', async () => {
    const read = () => Promise.resolve(logOf(crash({ ago: 10_400 })));
    const q = { app: APP, limit: 1, since: Date.now() - 10_000 };
    expect((await simulatorCrashes(UDID, q, folder(), read)).reports).toEqual([]);
  });

  it('gives the reports there are where the log cannot be read, as by a user who is no administrator', async () => {
    const read = () => Promise.reject(new Error('log: Must be admin to run "show" command'));
    const a = await simulatorCrashes(UDID, { app: APP, limit: 5 }, folder(10_000), read);
    expect(a.reports).toHaveLength(1);
    expect(a.note).toBeUndefined();
  });

  it("counts them in a run's, so a gate that allows no crash fails", async () => {
    const read = () => Promise.resolve(logOf(crash({ ago: 2_000 })));
    const since = Date.now() - 60_000;
    const dir = folder(10_000);
    const r = await crashExits((q) => simulatorCrashes(UDID, q, dir, read), APP, since);
    expect(r).toMatchObject({ value: { run: { crashes: 2, total: 2 } } });
  });
});
