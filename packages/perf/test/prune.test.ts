import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import {
  addToBaseline,
  pinBaseline,
  pruneTraces,
  recordsOf,
  saveBaseline,
  saveRun,
  type Metric,
} from '../src/index.js';

const DAY = 86_400_000;
const MB = 1 << 20;

const device = { serial: 'e', platform: 'android', model: 'm', os: '14', virtual: false } as const;
const metric: Metric = { kind: 'launch.ttid_ms', unit: 'ms', samples: [1, 2, 3, 4, 5] };

/** A state folder on disk, and a project's baselines beside it. */
function store() {
  const root = mkdtempSync(join(tmpdir(), 'appdyno-prune-'));
  const state = join(root, 'state');
  const traces = join(state, 'traces');
  const measurements = join(state, 'measurements');
  const project = join(root, 'project');
  for (const d of [traces, measurements, project]) mkdirSync(d, { recursive: true });
  const key = { app: 'dev.app', scenario: 's', deviceClass: 'android-physical-m-14' };
  /** A trace of `mb` that is `days` old: a folder of two files, as Instruments keeps one, or a file. */
  const trace = (name: string, mb: number, days: number) => {
    const path = join(traces, name);
    const at = new Date(Date.now() - days * DAY);
    if (name.endsWith('.trace')) {
      mkdirSync(path);
      writeFileSync(join(path, 'a'), Buffer.alloc(mb * MB));
      writeFileSync(join(path, 'b'), '');
    } else writeFileSync(path, Buffer.alloc(mb * MB));
    utimesSync(path, at, at);
    return path;
  };
  /** A kept run that names a trace, as an operation keeps one: its measurement's files hold the path. */
  const run = async (id: string, days: number, named?: string, inJson = false) => {
    const raw = join(measurements, `${id}.txt`);
    const path = named ? join(traces, named) : '';
    writeFileSync(raw, inJson ? 'no path here' : path);
    writeFileSync(
      join(measurements, `${id}.json`),
      JSON.stringify({ tracePath: inJson ? path : '' }),
    );
    const records = recordsOf(
      {
        run: `run-${id}`,
        app: key.app,
        scenario: key.scenario,
        source: 'test',
        raw,
        device,
        build: 'release',
        load: { host: [1], hostCpus: 8 },
        tool: 'test',
        at: new Date(Date.now() - days * DAY).toISOString(),
      },
      [metric],
    );
    const file = await saveRun(measurements, records);
    return { records, file: must(file, 'a run file'), raw };
  };
  const prune = (limitMb: number, dryRun = false) =>
    pruneTraces({ state, project, limitBytes: limitMb * MB, dryRun });
  /** A run so that a store has one to go by, with no trace of its own. */
  const anyRun = () => run('pm-a0a0a0a0', 1);
  return { root, state, traces, measurements, project, key, trace, run, anyRun, prune };
}

describe('kept traces pruned', () => {
  it('leaves everything under the limit', async () => {
    const s = store();
    const a = s.trace('a.pftrace', 2, 5);
    const r = await s.prune(10);
    expect(r).toMatchObject({ removed: [], over: false, beforeBytes: 2 * MB });
    expect(existsSync(a)).toBe(true);
  });

  it('goes oldest first, a folder whole, and stops at the limit', async () => {
    const s = store();
    await s.anyRun();
    const oldest = s.trace('oldest.trace', 4, 9);
    const older = s.trace('older.pftrace', 4, 5);
    const newer = s.trace('newer.pftrace', 4, 3);
    const r = await s.prune(5);
    expect(r.removed.map((x) => x.name)).toEqual(['oldest.trace', 'older.pftrace']);
    expect(r.afterBytes).toBe(4 * MB);
    expect(r.over).toBe(false);
    expect([existsSync(oldest), existsSync(older), existsSync(newer)]).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('counts a saved flight as it counts a trace, and takes it by the same rules', async () => {
    const s = store();
    await s.anyRun();
    const old = s.trace('dev.app-flight-1.timeline.html', 4, 3);
    const young = s.trace('dev.app-flight-2.timeline.html', 4, 0);
    const other = s.trace('timeline.html', 4, 3);
    const r = await s.prune(3);
    expect(r.removed.map((x) => x.name)).toEqual(['dev.app-flight-1.timeline.html']);
    expect(r.beforeBytes).toBe(8 * MB);
    // under a day old stays; what a person kept under the plain name is not among them
    expect([existsSync(old), existsSync(young), existsSync(other)]).toEqual([false, true, true]);
  });

  it("counts a simulator's frame probe reads as it counts a trace, and keeps one a run names", async () => {
    const s = store();
    const old = s.trace('probe-1.jsonl', 4, 5);
    const named = s.trace('probe-2.jsonl', 4, 5);
    await s.run('pm-90909090', 2, 'probe-2.jsonl');
    const r = await s.prune(1);
    expect(r.removed.map((x) => x.name)).toEqual(['probe-1.jsonl']);
    expect([existsSync(old), existsSync(named)]).toEqual([false, true]);
  });

  it('never takes a trace a recent run names, by either of its files', async () => {
    const s = store();
    const named = s.trace('named.pftrace', 4, 9);
    const inJson = s.trace('json.trace', 4, 9);
    const free = s.trace('free.pftrace', 4, 8);
    await s.run('pm-11111111', 2, 'named.pftrace');
    await s.run('pm-22222222', 2, 'json.trace', true);
    const r = await s.prune(1);
    expect(r.removed.map((x) => x.name)).toEqual(['free.pftrace']);
    expect(existsSync(named) && existsSync(inJson)).toBe(true);
    expect(existsSync(free)).toBe(false);
    expect(r.over).toBe(true);
  });

  it('never takes what a baseline took its numbers from, however old the run', async () => {
    const s = store();
    const t = s.trace('baseline.pftrace', 4, 40);
    const { records } = await s.run('pm-33333333', 40, 'baseline.pftrace');
    await saveBaseline(s.project, addToBaseline(s.key, undefined, records));
    // pushed out of the recent runs
    for (let i = 0; i < 31; i++) await s.run(`pm-4${String(i).padStart(7, '0')}`, 1);
    const r = await s.prune(1);
    expect(r.removed).toEqual([]);
    expect(existsSync(t)).toBe(true);
    expect(r.over).toBe(true);
  });

  it('takes the trace of a run that is neither recent nor in a baseline', async () => {
    const s = store();
    s.trace('old-run.pftrace', 4, 40);
    await s.run('pm-55555555', 40, 'old-run.pftrace');
    for (let i = 0; i < 31; i++) await s.run(`pm-6${String(i).padStart(7, '0')}`, 1);
    expect((await s.prune(1)).removed.map((x) => x.name)).toEqual(['old-run.pftrace']);
  });

  it('takes nothing under a day old', async () => {
    const s = store();
    await s.anyRun();
    const t = s.trace('today.pftrace', 4, 0.5);
    const r = await s.prune(1);
    expect(r.removed).toEqual([]);
    expect(existsSync(t)).toBe(true);
  });

  it('counts a heap dump too, and goes on no other file', async () => {
    const s = store();
    await s.anyRun();
    const heap = join(s.measurements, 'heap-a.hprof');
    writeFileSync(heap, Buffer.alloc(4 * MB));
    const at = new Date(Date.now() - 5 * DAY);
    utimesSync(heap, at, at);
    const other = join(s.traces, 'notes.txt');
    writeFileSync(other, Buffer.alloc(4 * MB));
    utimesSync(other, at, at);
    const r = await s.prune(1);
    expect(r.removed.map((x) => x.name)).toEqual(['heap-a.hprof']);
    expect(existsSync(other)).toBe(true);
  });

  it('follows no link, out of an entry or as the folder itself', async () => {
    const s = store();
    await s.anyRun();
    const outside = mkdtempSync(join(tmpdir(), 'appdyno-prune-outside-'));
    writeFileSync(join(outside, 'precious.pftrace'), Buffer.alloc(4 * MB));
    symlinkSync(outside, join(s.traces, 'link.trace'));
    expect((await s.prune(0)).removed).toEqual([]);
    rmSync(s.traces, { recursive: true });
    symlinkSync(outside, s.traces);
    const r = await s.prune(0);
    expect(r.removed).toEqual([]);
    expect(r.stopped).toContain('is a link');
    expect(existsSync(join(outside, 'precious.pftrace'))).toBe(true);
  });
});

describe("what another project's baseline took", () => {
  /**
   * A trace `days` old that a run took, that run pushed out of the recent ones, and no baseline of this project: only
   * a pin can keep it. The other project's folder, which has no baseline yet.
   */
  const elsewhere = async (s: ReturnType<typeof store>, name: string, days = 40) => {
    const path = s.trace(name, 4, days);
    const { records } = await s.run(`pm-${String(days).padStart(8, '7')}`, days, name);
    for (let i = 0; i < 31; i++) await s.run(`pm-${String(days)}${String(i).padStart(6, '0')}`, 1);
    return { path, records, other: join(s.root, 'other') };
  };
  const pinsFile = (s: ReturnType<typeof store>) => join(s.state, 'traces-pins.json');
  /** The names alone, as a build before 1.5.0 reads and writes them. */
  const mirror = (s: ReturnType<typeof store>) => join(s.state, 'traces-pinned.json');
  const pinsIn = (s: ReturnType<typeof store>) =>
    JSON.parse(readFileSync(pinsFile(s), 'utf8')) as {
      trace: string;
      at: string;
      project?: string;
    }[];
  const namesIn = (s: ReturnType<typeof store>) =>
    JSON.parse(readFileSync(mirror(s), 'utf8')) as string[];
  /** The mirror as an older build leaves it, `days` ago. */
  const written = (s: ReturnType<typeof store>, names: string[], days: number) => {
    writeFileSync(mirror(s), JSON.stringify(names));
    const at = new Date(Date.now() - days * DAY);
    utimesSync(mirror(s), at, at);
  };

  it.each([
    ['its baseline', (other: string) => rmSync(join(other, 'baselines'), { recursive: true })],
    ['its project', (other: string) => rmSync(other, { recursive: true })],
  ])(
    'is pinned while that baseline holds it, and free once %s is gone, though the mirror names it',
    async (_what, drop) => {
      const s = store();
      const { path, records, other } = await elsewhere(s, 'theirs.pftrace');
      await saveBaseline(other, addToBaseline(s.key, undefined, records));
      await pinBaseline(s.state, other, records);
      expect((await s.prune(1)).removed).toEqual([]);
      expect(existsSync(path)).toBe(true);
      drop(other);
      expect(namesIn(s)).toContain('theirs.pftrace');
      expect((await s.prune(1)).removed.map((x) => x.name)).toEqual(['theirs.pftrace']);
      expect(existsSync(path)).toBe(false);
      // what holds the pins stays, both of it
      expect([existsSync(pinsFile(s)), existsSync(mirror(s))]).toEqual([true, true]);
    },
  );

  it('is free once that baseline is taken again without it, and what it took instead is pinned', async () => {
    const s = store();
    const old = await elsewhere(s, 'old.pftrace', 41);
    const now = await elsewhere(s, 'new.pftrace', 40);
    await saveBaseline(old.other, addToBaseline(s.key, undefined, old.records));
    await pinBaseline(s.state, old.other, old.records);
    await saveBaseline(old.other, addToBaseline(s.key, undefined, now.records, true));
    await pinBaseline(s.state, old.other, now.records);
    // both lists written again leave out the pin that no longer holds, and the mirror names exactly what does
    expect(pinsIn(s).map((p) => p.trace)).toEqual(['pm-77777740.txt', 'new.pftrace']);
    expect(namesIn(s)).toEqual(['pm-77777740.txt', 'new.pftrace']);
    const r = await s.prune(1);
    expect(r.removed.map((x) => x.name)).toEqual(['old.pftrace']);
    expect(existsSync(now.path)).toBe(true);
  });

  it('stays pinned where that baseline is there and does not read: not knowing is not nothing needed', async () => {
    const s = store();
    const { path, records, other } = await elsewhere(s, 'theirs.pftrace');
    const file = await saveBaseline(other, addToBaseline(s.key, undefined, records));
    await pinBaseline(s.state, other, records);
    writeFileSync(file, 'not json');
    const r = await s.prune(1);
    expect([r.removed, r.stopped]).toEqual([[], undefined]);
    expect(existsSync(path)).toBe(true);
  });

  it('takes a list of names with no pins beside it, as before 1.5.0, as pins of nobody for 30 days', async () => {
    const s = store();
    const { path } = await elsewhere(s, 'legacy.pftrace');
    written(s, ['legacy.pftrace'], 29);
    expect((await s.prune(1)).removed).toEqual([]);
    written(s, ['legacy.pftrace'], 31);
    expect((await s.prune(1)).removed.map((x) => x.name)).toEqual(['legacy.pftrace']);
    expect(existsSync(path)).toBe(false);
  });

  it('takes the names of before 1.5.0 into the pins with their date, and leaves out those past 30 days', async () => {
    const s = store();
    const { other } = await elsewhere(s, 'legacy.pftrace');
    const { records } = await s.anyRun();
    written(s, ['legacy.pftrace'], 29);
    await pinBaseline(s.state, other, records);
    const legacy = must(
      pinsIn(s).find((p) => p.trace === 'legacy.pftrace'),
      'the pin of before',
    );
    expect([legacy.project, Date.now() - Date.parse(legacy.at) > 28 * DAY]).toEqual([
      undefined,
      true,
    ]);
    expect(namesIn(s)).toContain('legacy.pftrace');
    rmSync(pinsFile(s));
    written(s, ['legacy.pftrace'], 31);
    await pinBaseline(s.state, other, records);
    expect([pinsIn(s).map((p) => p.trace), namesIn(s)]).toEqual([
      ['pm-a0a0a0a0.txt'],
      ['pm-a0a0a0a0.txt'],
    ]);
  });

  it('holds a name an older build added to the mirror since, as a pin of nobody: 30 days from its write', async () => {
    const s = store();
    const { records, other } = await elsewhere(s, 'theirs.pftrace');
    await saveBaseline(other, addToBaseline(s.key, undefined, records));
    await pinBaseline(s.state, other, records);
    const older = s.trace('older.pftrace', 4, 40);
    written(s, [...namesIn(s), 'older.pftrace'], 29);
    expect((await s.prune(1)).removed).toEqual([]);
    written(s, namesIn(s), 31);
    expect((await s.prune(1)).removed.map((x) => x.name)).toEqual(['older.pftrace']);
    expect(existsSync(older)).toBe(false);
  });
});

describe('what it does not know, it does not delete', () => {
  it.each([
    ['no run at all', () => undefined],
    [
      'an empty folder of runs',
      (s: ReturnType<typeof store>) => mkdirSync(join(s.measurements, 'runs')),
    ],
  ])('%s: removes nothing, and says why', async (_what, make) => {
    const s = store();
    make(s);
    const t = s.trace('a.pftrace', 4, 40);
    const r = await s.prune(0);
    expect(r.removed).toEqual([]);
    expect(r.stopped).toContain('no kept runs');
    expect(existsSync(t)).toBe(true);
  });

  it.each([
    ['a run that is half written', 'run'],
    ['a measurement that is gone', 'raw'],
    ['a list of pins that does not read', 'pins'],
    ['a list of pins of another form', 'pin'],
    ['a baseline that does not read', 'baseline'],
  ])('%s: removes nothing, and says why', async (_what, broken) => {
    const s = store();
    const t = s.trace('free.pftrace', 4, 40);
    const { file, raw } = await s.run('pm-12121212', 2);
    if (broken === 'run') writeFileSync(file, '[{"half');
    if (broken === 'raw') rmSync(raw);
    if (broken === 'pins') writeFileSync(join(s.state, 'traces-pinned.json'), 'not json');
    if (broken === 'pin')
      writeFileSync(join(s.state, 'traces-pins.json'), JSON.stringify([{ trace: 'a' }]));
    if (broken === 'baseline') {
      const f = join(s.project, 'baselines', s.key.app, s.key.scenario);
      mkdirSync(f, { recursive: true });
      writeFileSync(join(f, `${s.key.deviceClass}.json`), 'not json');
    }
    const r = await s.prune(0);
    expect(r.removed).toEqual([]);
    expect(r.stopped).toBeTruthy();
    expect(existsSync(t)).toBe(true);
  });
});

describe('what it removed is on the record', () => {
  it('logs each removal with its time and size, and a dry run lists the same and logs nothing', async () => {
    const s = store();
    await s.anyRun();
    s.trace('a.pftrace', 4, 9);
    s.trace('b.trace', 4, 8);
    const dry = await s.prune(1, true);
    expect(dry.removed.map((x) => x.name)).toEqual(['a.pftrace', 'b.trace']);
    expect(existsSync(join(s.traces, 'a.pftrace'))).toBe(true);
    expect(existsSync(dry.log)).toBe(false);

    const real = await s.prune(1);
    expect(real.removed).toEqual(dry.removed);
    const lines = readFileSync(real.log, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT.*\t4194304\ta\.pftrace$/);
    expect(lines[1]).toMatch(/\tb\.trace$/);
  });
});
