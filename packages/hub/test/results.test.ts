import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { noteRun } from '@appdyno/ops';
import { addToBaseline, recordsOf, saveBaseline, saveRun, type Metric } from '@appdyno/perf';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openPath } from '../src/path-state.js';
import { resultsOf } from '../src/results.js';

const phone = {
  serial: 'R58M',
  platform: 'android' as const,
  model: 'Pixel 9',
  os: '16',
  virtual: false,
};
const steady = [400, 402, 398, 401, 399];
const slow = [950, 955, 948, 952, 951];
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}T10:00:00.000Z`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'appdyno-results-'));
  vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const places = () => ({ measurements: join(dir, 'measurements'), perf: join(dir, 'perf') });
const results = (ask: Parameters<typeof resultsOf>[1] = {}) => resultsOf(places(), ask);

/** A measure kept as a tool keeps one: a launch's time, unless told otherwise. */
const records = (
  at: string,
  samples: number[],
  context: Partial<Parameters<typeof recordsOf>[0]> = {},
  metrics: Metric[] = [{ kind: 'launch.ttid_ms', unit: 'ms', samples }],
) =>
  recordsOf(
    {
      run: `r${at.replace(/\D/g, '')}`,
      app: 'dev.shop',
      scenario: 'launch',
      source: '',
      raw: '',
      device: phone,
      build: 'release',
      load: { host: [1, 1, 1], hostCpus: 10 },
      tool: '',
      at,
      ...context,
    },
    metrics,
  );
const measured = async (...given: Parameters<typeof records>) => {
  const made = records(...given);
  await saveRun(places().measurements, made);
  return made;
};

/** A run kept in a folder of that name, noted as one made here. */
const ran = (name: string, record: ReturnType<typeof aRecord>) => {
  const folder = join(dir, 'runs', name);
  mkdirSync(folder, { recursive: true });
  const text = JSON.stringify({ ...record, id: name });
  writeFileSync(join(folder, 'run.json'), text);
  noteRun(folder, text);
  return folder;
};

describe('the newest results', () => {
  it('are none on a Mac where nothing was run', async () => {
    expect(await results()).toEqual({ rows: [] });
  });

  it('say of a run what it came to, on what device, when, and the page that shows it', async () => {
    const folder = ran('one', aRecord([aCase('checkout.flow')], { ended: day(3) }));
    expect((await results()).rows).toEqual([
      {
        kind: 'run',
        at: Date.parse(day(3)),
        file: join(folder, 'index.html'),
        verdict: 'PASS',
        said: 'All passed',
        name: 'checkout',
        passed: 1,
        all: 1,
        serial: 'emulator-5554',
        device: 'Pixel 8',
      },
    ]);
  });

  it('count the files and the devices of a run of several', async () => {
    const other = { device: 'R58M' };
    ran('many', aRecord([aCase('a.flow'), failed('b.flow'), aCase('a.flow', other)]));
    const [row] = (await results()).rows;
    expect(row).toMatchObject({ verdict: 'FAIL', said: 'Some failed', passed: 2, all: 3 });
    expect(row).toMatchObject({ devices: 2 });
    expect(row).not.toHaveProperty('name');
    expect(row).not.toHaveProperty('device');
  });

  it('say of a measure what the runs before it make of it, one row for its app, scenario and kind of device', async () => {
    for (const n of [1, 2, 3, 4]) await measured(day(n), steady);
    await measured(day(5), slow);
    await measured(day(2), steady, { app: 'dev.other' });
    expect((await results()).rows).toEqual([
      {
        kind: 'measure',
        at: Date.parse(day(5)),
        app: 'dev.shop',
        measure: 'launch',
        verdict: 'slower',
        percent: 138,
        value: 951,
        unit: 'ms',
        serial: 'R58M',
        device: 'Pixel 9',
      },
      expect.objectContaining({ app: 'dev.other', verdict: 'first', value: 400 }),
    ]);
  });

  it('call a measure faster, the same, or one that cannot be told', async () => {
    const verdictOf = async (app: string, samples: number[], more = {}) => {
      for (const n of [1, 2, 3, 4]) await measured(day(n), steady, { app });
      await measured(day(5), samples, { app, ...more });
      return (await results()).rows.find((r) => r.kind === 'measure' && r.app === app);
    };
    expect(await verdictOf('a', [200, 202, 198, 201, 199])).toMatchObject({
      verdict: 'faster',
      percent: 50,
    });
    expect(await verdictOf('b', steady)).toMatchObject({ verdict: 'same' });
    expect(await verdictOf('c', [950, 955])).toMatchObject({ verdict: 'undecided' });
  });

  it('judge a flow by its whole time, against runs of the same steps alone', async () => {
    const flow = (at: string, samples: number[], key = 'pay') =>
      measured(
        at,
        samples,
        { scenario: 'checkout', steps: [{ key, action: 'tap', whole: false }] },
        [{ kind: 'journey.total_ms', unit: 'ms', samples }],
      );
    for (const n of [1, 2, 3, 4]) await flow(day(n), steady);
    await flow(day(5), slow);
    expect((await results()).rows).toMatchObject([
      { measure: 'flow', name: 'checkout', verdict: 'slower' },
    ]);
    // another step, and it is another flow's time
    await flow(day(6), slow, 'cart');
    expect((await results()).rows).toMatchObject([{ measure: 'flow', verdict: 'first' }]);
  });

  it('leave out a scenario with no number of its own', async () => {
    const only = [{ kind: 'memory.kb' as const, unit: 'kb' as const, samples: [1000] }];
    await measured(day(1), [], { scenario: 'memory' }, only);
    expect((await results()).rows).toEqual([]);
  });

  it('are the five newest of all kinds, and no more is judged than that', async () => {
    for (const n of [1, 3, 5, 7]) ran(`run${n}`, aRecord([aCase('a.flow')], { ended: day(n) }));
    for (const n of [2, 4, 6]) await measured(day(n), steady, { app: `dev.a${n}` });
    // one past the five that reads as no run: it is not looked at
    const late = join(places().measurements, 'runs', 'dev.old', 'launch', 'android-physical-x-16');
    mkdirSync(late, { recursive: true });
    writeFileSync(join(late, '2026-10-01T10-00-00-000Z-r.json'), 'broken');
    const { rows } = await results();
    expect(rows.map((r) => r.at)).toEqual([7, 6, 5, 4, 3].map((n) => Date.parse(day(n))));
  });

  it('pass over a measure that cannot be read', async () => {
    await measured(day(1), steady);
    const bad = join(places().measurements, 'runs', 'dev.bad', 'launch', 'android-physical-x-16');
    mkdirSync(bad, { recursive: true });
    writeFileSync(join(bad, '2026-11-09T10-00-00-000Z-r.json'), 'broken');
    expect((await results()).rows).toMatchObject([{ app: 'dev.shop' }]);
  });
});

describe('the flows of a folder', () => {
  it('are counted as a run takes them, a shared setup left out', async () => {
    const folder = join(dir, 'flows');
    mkdirSync(join(folder, 'deep'), { recursive: true });
    for (const f of ['a.flow', 'deep/b.flow', '_setup.flow', 'notes.txt'])
      writeFileSync(join(folder, f), '');
    expect(await results({ folder })).toMatchObject({ flows: { folder, count: 2 } });
  });

  it('are none in an empty folder, and not said of one that is not there', async () => {
    expect((await results({ folder: dir })).flows).toEqual({ folder: dir, count: 0 });
    expect((await results({ folder: join(dir, 'gone') })).flows).toEqual({
      folder: join(dir, 'gone'),
    });
  });
});

describe('whether the app got slower', () => {
  const ask = { app: 'dev.shop', device: 'R58M' };
  /** The old build measured three times, and kept as what the new one is held to. */
  const before = async (samples = [steady, steady, steady], installed = {}) => {
    const { perf } = places();
    let base: Parameters<typeof addToBaseline>[1];
    for (const [i, s] of samples.entries()) {
      const made = await measured(day(i + 1), s, { installed });
      const key = { app: 'dev.shop', scenario: 'launch', deviceClass: made[0]?.deviceClass ?? '' };
      base = addToBaseline(key, base, made);
    }
    if (base) await saveBaseline(perf, base);
  };

  it('is not asked yet where no old build was measured', async () => {
    await measured(day(1), steady);
    expect((await results(ask)).compared).toBeUndefined();
  });

  it('waits for the new build once the old one is measured', async () => {
    await before();
    expect((await results(ask)).compared).toEqual({
      app: 'dev.shop',
      measure: 'launch',
      stands: 'measured',
      builds: { before: { runs: 3 } },
      at: Date.parse(day(3)),
    });
  });

  it('says by how much, both numbers, and how each was measured', async () => {
    await before();
    await measured(day(4), slow);
    expect((await results(ask)).compared).toEqual({
      app: 'dev.shop',
      measure: 'launch',
      stands: 'compared',
      verdict: 'slower',
      percent: 138,
      before: 400,
      now: 951,
      unit: 'ms',
      builds: { before: { runs: 3 }, now: { runs: 1 } },
      at: Date.parse(day(4)),
    });
  });

  it('names both builds, and counts the runs of each', async () => {
    const made = '2026-12-12T09:00:00.000Z';
    await before(undefined, { version: '1.4 (3)', mark: 'a' });
    const now = { installed: { version: '1.5 (4)', made, mark: 'b' } };
    for (const n of [4, 5, 6]) await measured(day(n), slow, now);
    const named = {
      before: { version: '1.4 (3)', runs: 3 },
      now: { version: '1.5 (4)', made: Date.parse(made), runs: 3 },
    };
    const { compared, rows } = await results(ask);
    expect(compared).toMatchObject({ verdict: 'slower', builds: named });
    // measured once more, it is the newest three it goes by, as many as the old one
    await measured(day(7), slow, now);
    expect((await results(ask)).compared?.builds).toEqual(named);
    // what the list says of the same two is the same: the old build's first run is no build of its own there
    expect(rows).toMatchObject([{ verdict: 'slower', percent: 138, value: 951, builds: named }]);
  });

  it('takes no run of another build for one of the new, though they have one version', async () => {
    await before(undefined, { version: '1.4', mark: 'a' });
    await measured(day(4), slow, { installed: { version: '1.5', mark: 'b' } });
    await measured(day(5), steady, { installed: { version: '1.5', mark: 'c' } });
    expect((await results(ask)).compared).toMatchObject({
      verdict: 'same',
      builds: { now: { runs: 1 } },
    });
    // nor one that does not say which install it was of
    await measured(day(6), steady);
    expect((await results(ask)).compared?.builds.now).toEqual({ runs: 1 });
  });

  it('says it is faster, or no slower', async () => {
    await before();
    await measured(day(4), [200, 202, 198, 201, 199]);
    expect((await results(ask)).compared).toMatchObject({ verdict: 'faster', percent: 50 });
    await measured(day(5), steady);
    expect((await results(ask)).compared).toMatchObject({ verdict: 'same' });
  });

  it('says why it could not tell', async () => {
    const why = async () => {
      const { compared } = await results(ask);
      expect(compared?.verdict).toBe('undecided');
      return compared?.why;
    };
    await before();
    await measured(day(4), [950, 955]);
    expect(await why()).toBe('few');
    await measured(day(5), slow, { thermal: 3 });
    expect(await why()).toBe('busy');
    await measured(day(6), slow, { build: 'debug' });
    expect(await why()).toBe('unlike');
    await before([steady, [500, 502, 498, 501, 499], steady]);
    await measured(day(7), [600, 602, 598, 601, 599]);
    expect(await why()).toBe('varies');
  });

  it('says that another number of the same measure got worse', async () => {
    const both = (at: string, worst: number[]) =>
      measured(at, steady, {}, [
        { kind: 'launch.ttid_ms', unit: 'ms', samples: steady },
        { kind: 'launch.ttfd_ms', unit: 'ms', samples: worst },
      ]);
    let base: Parameters<typeof addToBaseline>[1];
    for (const n of [1, 2, 3]) {
      const made = await both(day(n), steady);
      const key = { app: 'dev.shop', scenario: 'launch', deviceClass: made[0]?.deviceClass ?? '' };
      base = addToBaseline(key, base, made);
    }
    if (base) await saveBaseline(places().perf, base);
    await both(day(4), slow);
    const { compared } = await results(ask);
    expect(compared).toMatchObject({ verdict: 'other', before: 400, now: 400 });
    expect(compared?.reason).toMatch(/^regression launch\.ttfd_ms/);
    expect((await results(ask)).rows).toMatchObject([{ verdict: 'other', value: 400 }]);
  });

  it('is of the device asked about, and of no other of its kind', async () => {
    await before();
    expect((await results({ ...ask, device: 'OTHER' })).compared).toBeUndefined();
  });

  it('goes by the goal open on the device, where the window chose no measure', async () => {
    await before();
    const goal = { path: 'check_slowdown' as const, dir, measure: 'launch', app: 'dev.shop' };
    await openPath('R58M', { ...goal, perf: places().perf });
    const elsewhere = { ...places(), perf: join(dir, 'hub') };
    // the goal was taken up by another process, which keeps its baselines in a folder of its own
    const { compared } = await resultsOf(elsewhere, { device: 'R58M' });
    expect(compared).toMatchObject({ app: 'dev.shop', stands: 'measured' });
    await measured(day(4), slow);
    expect((await resultsOf(elsewhere)).rows).toMatchObject([
      { verdict: 'slower', builds: { before: { runs: 3 } } },
    ]);
    expect((await resultsOf(elsewhere, { ...ask, measure: 'scroll' })).compared).toBeUndefined();
  });
});
