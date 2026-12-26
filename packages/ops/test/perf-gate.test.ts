import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { must, startOf, stateDir, type DeviceProvider, type MeasureSource } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Baseline } from '@appdyno/perf';
import { describe, expect, it } from 'vitest';
import { leakSignal } from '../src/perf/scroll.js';
import {
  DEFAULT_POLICY,
  pauseAsked,
  removeMirrorFile,
  ServerContext,
  windowPaused,
  writeMirrorFile,
} from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'appdyno-gate-'));

/** Launches of a set length, as a device's measure would answer them, counted, of a build that can be changed. */
function context(
  startup: { ms: number; state?: string },
  measurements: string,
  perf: string,
  vitals: Record<string, unknown> = {},
  samples = 6,
  serial?: string,
  minSamples?: number,
) {
  const device = new FakeDevice(serial);
  const m = device.measure;
  const build = { type: 'release' as 'release' | 'debug' };
  let launched = 0;
  device.virtual = false;
  Object.defineProperty(device, 'measure', {
    value: {
      ...m,
      // a physical device: the host's load, whatever it is right now, does not make its numbers noisy
      buildType: () => Promise.resolve(build.type),
      vitals: () => Promise.resolve({ value: vitals, raw: '', at: new Date().toISOString() }),
      launch: () =>
        Promise.resolve(++launched).then(() => ({
          value: {
            mode: 'cold',
            samples: Array.from({ length: samples }, (_, i) => ({
              totalMs: startup.ms + i,
              state: startup.state ?? 'COLD',
            })),
            medianMs: startup.ms,
          },
          raw: 'TotalTime',
          at: new Date().toISOString(),
        })),
    } satisfies MeasureSource,
  });
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    {
      device: device.serial,
      app: 'dev.appdyno.fixture',
      storage: { measurements, perf },
      ...(minSamples && { minSamples }),
    },
  );
  const ops = checkedOps(ctx);
  const measure = must(ops.measure_performance, 'measure_performance');
  return {
    launch: {
      handler: (args: Record<string, unknown>) => measure.handler({ metric: 'launch', ...args }),
    },
    snapshot: {
      handler: (args: Record<string, unknown>) => measure.handler({ metric: 'snapshot', ...args }),
    },
    gate: must(ops.compare_performance, 'compare_performance'),
    launches: () => launched,
    build,
  };
}

/**
 * A window another process streams a device in, as its parent keeps its file: a live process not this one, whose stream
 * stops while a measure asks, as the hub's window stops it. `stops: false`: one that never does.
 */
function windowElsewhere(serial: string, stops = true) {
  const file = { pid: process.ppid, started: startOf(process.ppid), session: 'w', serial };
  const say = (state: 'live' | 'paused') =>
    writeMirrorFile({ ...file, status: { state, since: 0, inputDropped: 0, inputFailed: 0 } });
  say('live');
  const look = setInterval(() => say(stops && pauseAsked(serial) ? 'paused' : 'live'), 20);
  return () => {
    clearInterval(look);
    removeMirrorFile(serial);
  };
}

const text = (r: { blocks: { type: string; text?: string }[] }) =>
  must(r.blocks[0]?.text, 'its text');
/** The gate's JSON, as it writes it. */
const gateJson = (r: Parameters<typeof text>[0]) =>
  JSON.parse(text(r)) as {
    failed: boolean;
    outcome: string;
    reasons: string[];
    reports: { scenario: string; deviceClass: string; comparisons: { verdict: string }[] }[];
  };

describe('the gate', () => {
  it('compares what was measured last where no scenario is named, and says what else is kept', async () => {
    const dir = fresh();
    const project = fresh();
    const ops = context({ ms: 500 }, dir, project);
    for (let i = 0; i < 3; i++) await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    // an idle snapshot with no baseline, then the launch measured again
    await ops.snapshot.handler({});
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const after = await ops.gate.handler({ action: 'compare', format: 'text', last: 1 });
    expect(text(after).split('\n')[0]).toBe('PASS');
    expect(after.data.reports).toEqual([expect.objectContaining({ scenario: 'launch-cold' })]);
    expect(text(after)).toMatch(
      /\nthe scenario measured last; others kept, which scenario names: idle$/,
    );
    // a gate's own formats judge every scenario kept, as does one where nothing was measured, as a command line's
    const json = await ops.gate.handler({ action: 'compare', format: 'json', last: 1 });
    expect(
      gateJson(json)
        .reports.map((r) => r.scenario)
        .sort(),
    ).toEqual(['idle', 'launch-cold']);
    const gate = context({ ms: 500 }, dir, project).gate;
    const every = await gate.handler({ action: 'compare', format: 'text', last: 1 });
    expect(text(every).split('\n')[0]).toMatch(/^INCONCLUSIVE: .* idle: no baseline/);
  });

  it('measures, keeps a baseline, stays quiet on no change and fails on a regression', async () => {
    const dir = fresh();
    const project = fresh();
    const startup = { ms: 500 };
    const ops = context(startup, dir, project);
    for (let i = 0; i < 3; i++) await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const b = await ops.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    expect(text(b)).toMatch(/baselines\/dev\.appdyno\.fixture\/launch-cold\/.*: 3 runs$/m);

    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const same = await ops.gate.handler({ action: 'compare', format: 'text', last: 1 });
    expect(text(same)).toMatch(/^\s+ok\s+launch\.ttid_ms/m);
    expect(same.data.exitCode).toBe(0);
    expect(same.data).toMatchObject({ outcome: 'pass', reasons: [] });
    expect(text(same).split('\n')[0]).toBe('PASS');

    startup.ms = 900;
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const worse = await ops.gate.handler({ action: 'compare', format: 'text', last: 1 });
    expect(text(worse)).toMatch(/regression\s+launch\.ttid_ms: 902.5 ms against 502.5/);
    expect(worse.data.exitCode).toBe(1);
    expect(worse.data.outcome).toBe('regression');
    expect(text(worse).split('\n')[0]).toMatch(
      /^REGRESSION: regression launch\.ttid_ms in dev\.appdyno\.fixture launch-cold: \+400/,
    );
    const junit = await ops.gate.handler({ action: 'compare', format: 'junit', last: 1 });
    expect(text(junit)).toContain('<failure message="regression');
    const json = await ops.gate.handler({ action: 'compare', format: 'json', last: 1 });
    expect(gateJson(json)).toMatchObject({ failed: true, outcome: 'regression' });

    writeFileSync(
      join(project, 'budgets.json'),
      JSON.stringify([{ kind: 'launch.ttid_ms', max: 800 }]),
    );
    const budget = await ops.gate.handler({ action: 'budget', format: 'text', last: 1 });
    expect(text(budget)).toMatch(/over budget launch\.ttid_ms: 902.5 \(max 800\)/);
    expect(budget.data.exitCode).toBe(1);
  });

  it('sets a budget with no run measured, in place of the one it replaces, and holds the next run to it', async () => {
    const project = fresh();
    const ops = context({ ms: 900 }, fresh(), project);
    const rule = { action: 'budget', format: 'text', last: 1, kind: 'launch.ttid_ms' } as const;
    const scope = { app: 'dev.appdyno.fixture', scenario: 'launch-cold' };
    await ops.gate.handler({ ...rule, ...scope, max: 150 });
    const set = await ops.gate.handler({ ...rule, ...scope, max: 200 });
    expect(text(set)).toBe(
      `budget launch.ttid_ms max 200 for dev.appdyno.fixture, launch-cold, in ${join(project, 'budgets.json')}\nno run is kept yet to hold to it: it holds from the next one`,
    );
    expect(set.data.exitCode).toBe(0);
    expect(JSON.parse(readFileSync(join(project, 'budgets.json'), 'utf8'))).toEqual([
      { kind: 'launch.ttid_ms', max: 200, ...scope },
    ]);
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const over = await ops.gate.handler({ action: 'budget', format: 'text', last: 1 });
    expect(text(over)).toMatch(/over budget launch\.ttid_ms: 902.5 \(max 200\)/);
    expect(over.data.exitCode).toBe(1);
    const other = await ops.gate.handler({ ...rule, kind: 'frames.p95_ms', max: 20 });
    expect(text(other)).toContain('no run kept here has frames.p95_ms: they have launch.ttid_ms');
    await expect(
      ops.gate.handler({ ...rule, kind: 'launch.cold_ms', max: 200 }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'no kind launch.cold_ms',
      hint: expect.stringContaining('launch.ttid_ms') as unknown,
    });
    await expect(
      ops.gate.handler({ action: 'compare', format: 'text', last: 1, max: 9 }),
    ).rejects.toThrow('kind, max and min set a budget');
  });

  it('takes a check of budgets that held no number to a limit for no pass, in every format', async () => {
    const project = fresh();
    const ops = context({ ms: 900 }, fresh(), project);
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const check = (format: 'text' | 'json' | 'junit') =>
      ops.gate.handler({ action: 'budget', format, last: 1 });
    const none = await check('text');
    expect(text(none).split('\n')[0]).toMatch(/^INCONCLUSIVE: /);
    expect(none.data).toMatchObject({ outcome: 'inconclusive', exitCode: 3 });
    expect(gateJson(await check('json'))).toMatchObject({ failed: true, outcome: 'inconclusive' });
    // a rule for another scenario holds nothing here
    const rule = { action: 'budget', format: 'text', last: 1, kind: 'launch.ttid_ms' } as const;
    await ops.gate.handler({ ...rule, scenario: 'login', max: 2_000 });
    expect((await check('text')).data.exitCode).toBe(3);
    await ops.gate.handler({ ...rule, max: 2_000 });
    expect((await check('text')).data).toMatchObject({ outcome: 'pass', exitCode: 0 });
  });

  it('counts a run once, however often it is asked for', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh());
    const runs = (b: { data: { baselines?: string[] } }) =>
      must(
        Object.values(
          (JSON.parse(readFileSync(must(b.data.baselines?.[0], 'a baseline'), 'utf8')) as Baseline)
            .metrics,
        )[0],
        'its metric',
      ).runs.length;
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    const again = await ops.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    expect(runs(again)).toBe(1);
    expect(text(again)).toContain('1 already in it, not added again');
    expect(text(again)).toContain('only 1 of the 3 runs asked for is kept');
  });

  it('is not done until it can call a regression, and says what is missing', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh());
    const add = async () => {
      await ops.launch.handler({ mode: 'cold', repeats: 5 });
      return ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    };
    const first = await add();
    expect(text(first)).toContain('1 of the 3 runs a comparison needs, 2 missing');
    expect(first.data.exitCode).toBe(1);
    expect(first.data.failed).toBe(true);
    const second = await add();
    expect(text(second)).toContain('2 of the 3 runs a comparison needs, 1 missing');
    expect(second.data.exitCode).toBe(1);
    const third = await add();
    expect(text(third)).toMatch(/: 3 runs$/m);
    expect(third.data.exitCode).toBe(0);
  });

  it('keeps a baseline from measure_performance launch alone when asked, and says of every run what it is kept as', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh());
    const one = await ops.launch.handler({ mode: 'cold', repeats: 5 });
    expect(one.data.next).toBe(
      'kept as one run of launch-cold, not as a baseline: it has none; measure_performance launch with baseline: true measures 3 runs and keeps them as one',
    );
    const kept = await ops.launch.handler({ mode: 'cold', repeats: 5, baseline: true });
    expect(text(kept)).toMatch(/^run 3 of 3:$/m);
    expect(text(kept)).toMatch(
      /^baseline: .*baselines\/dev\.appdyno\.fixture\/launch-cold\/.*: 3 runs$/m,
    );
    expect(existsSync(String(kept.data.baselineFile))).toBe(true);
    expect(kept.data.next).toBe(
      'compare_performance with scenario launch-cold compares a later run with it',
    );
    const later = await ops.launch.handler({ mode: 'cold', repeats: 5 });
    expect(later.data.next).toBe(
      'compare_performance with scenario launch-cold compares this run with its baseline of 3 runs',
    );
    const same = await ops.gate.handler({ action: 'compare', format: 'text', last: 1 });
    expect(text(same)).toMatch(/^\s+ok\s+launch\.ttid_ms/m);
  });

  it('says in its next step why the runs it measured for a baseline are none yet', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh(), { thermalStatus: 3 });
    const kept = await ops.launch.handler({ mode: 'cold', repeats: 5, baseline: true });
    expect(kept.data.next).toMatch(
      // each of the three loud runs is said once, with how many
      /^not a baseline yet: not added, hot-device: measure launch-cold again ×3; baseline unchanged: 0 of the 3 runs a comparison needs, 3 missing/,
    );
    expect(kept.data.baselineFile).toBeUndefined();
  });

  it("keeps a baseline beside another process's window on the device, which stops its stream for each go", async () => {
    const ops = context({ ms: 500 }, fresh(), fresh(), {}, 6, 'emulator-5791');
    const off = windowElsewhere('emulator-5791');
    try {
      const kept = await ops.launch.handler({ mode: 'cold', repeats: 5, baseline: true });
      expect(text(kept)).not.toMatch(/mirrored/);
      expect(existsSync(String(kept.data.baselineFile))).toBe(true);
      // the window is asked nothing once the measure has ended
      expect(pauseAsked('emulator-5791')).toBeUndefined();
    } finally {
      off();
    }
  });

  it('measures beside a window that does not stop in time, and one of its own process is asked nothing', async () => {
    const off = windowElsewhere('emulator-5792', false);
    try {
      const asked = await windowPaused(
        'emulator-5792',
        () => Promise.resolve(pauseAsked('emulator-5792')),
        50,
      );
      expect(asked?.pid).toBe(process.pid);
      expect(pauseAsked('emulator-5792')).toBeUndefined();
    } finally {
      off();
    }
    writeMirrorFile({
      pid: process.pid,
      started: startOf(process.pid),
      session: 'w',
      serial: 'emulator-5793',
      status: { state: 'live', since: 0, inputDropped: 0, inputFailed: 0 },
    });
    try {
      await expect(
        windowPaused('emulator-5793', () => Promise.resolve(pauseAsked('emulator-5793'))),
      ).resolves.toBeUndefined();
    } finally {
      removeMirrorFile('emulator-5793');
    }
  });

  it('is not done on runs of a sample each, however many: no comparison could call them', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh(), {}, 1);
    const add = async () => {
      await ops.launch.handler({ mode: 'cold', repeats: 1 });
      return ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    };
    await add();
    await add();
    const third = await add();
    expect(text(third)).toContain('3 runs, with 3 of the 5 samples a comparison needs');
    expect(third.data.exitCode).toBe(1);
    await add();
    const fifth = await add();
    expect(text(fifth)).toMatch(/: 5 runs$/m);
    expect(fifth.data.exitCode).toBe(0);
  });

  it('says what it holds when a noisy run adds nothing to a baseline still short', async () => {
    const vitals: Record<string, unknown> = {};
    const ops = context({ ms: 500 }, fresh(), fresh(), vitals);
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    vitals.thermalStatus = 3;
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const r = await ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    expect(text(r)).toContain('1 of the 3 runs a comparison needs, 2 missing');
    expect(r.data.exitCode).toBe(1);
  });

  it('takes a change it could not judge for no pass, in every format', async () => {
    const startup = { ms: 500 };
    const ops = context(startup, fresh(), fresh());
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    startup.ms = 900;
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const asked = (format: 'text' | 'json' | 'junit') =>
      ops.gate.handler({ action: 'compare', format, last: 1 });
    const said = await asked('text');
    expect(text(said)).toMatch(/few-samples\s+launch\.ttid_ms/);
    expect(text(said)).toMatch(/^the gate could not judge \d+ of these: this is no pass/m);
    expect(said.data.exitCode).toBe(3);
    expect(said.data.failed).toBe(true);
    expect(said.data.outcome).toBe('inconclusive');
    expect(text(said).split('\n')[0]).toMatch(
      /^INCONCLUSIVE: few-samples launch\.ttid_ms in dev\.appdyno\.fixture launch-cold: the baseline has 1 of the 3 runs/,
    );
    expect(gateJson(await asked('json'))).toMatchObject({ failed: true, outcome: 'inconclusive' });
    const junit = text(await asked('junit'));
    expect(junit).toContain('<skipped message="inconclusive: few-samples');
    expect(junit).not.toContain('<failure');
  });

  it('takes a change it saw under noise for no pass, and says to measure again', async () => {
    const startup = { ms: 500 };
    const vitals: Record<string, unknown> = {};
    const ops = context(startup, fresh(), fresh(), vitals);
    for (let i = 0; i < 3; i++) await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    startup.ms = 900;
    vitals.thermalStatus = 3;
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const asked = (format: 'text' | 'json' | 'junit') =>
      ops.gate.handler({ action: 'compare', format, last: 1 });
    const said = await asked('text');
    expect(text(said)).toMatch(/noisy\s+launch\.ttid_ms/);
    expect(text(said)).toMatch(
      /^the gate could not judge \d+ of these: measured under load or noise/m,
    );
    expect(text(said)).toContain('measure again');
    expect(said.data.exitCode).toBe(3);
    expect(said.data.failed).toBe(true);
    expect(said.data.reasons).toEqual([
      'noisy launch.ttid_ms in dev.appdyno.fixture launch-cold: measured with hot-device: measure again',
      'few-samples launch.worst_cold_ms in dev.appdyno.fixture launch-cold: 1 against 3 samples: at least 5 each are needed to call it',
    ]);
    expect(gateJson(await asked('json')).failed).toBe(true);
    expect(text(await asked('junit'))).toContain('<skipped message="inconclusive: noisy');
  });

  it('says which classes have runs when the one asked for has none', async () => {
    const dir = fresh();
    const ops = context({ ms: 500 }, dir, fresh());
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    await expect(
      ops.gate.handler({
        action: 'compare',
        deviceClass: 'nope',
        format: 'text',
        last: 1,
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringMatching(
        /^no runs of device class nope: they are under \S+$/,
      ) as unknown,
      hint: 'give one of those as deviceClass, or leave deviceClass out',
    });
  });

  it('adds no run measured with noise to a baseline', async () => {
    const project = fresh();
    const ops = context({ ms: 500 }, fresh(), project, { thermalStatus: 3 });
    await ops.launch.handler({ mode: 'cold', repeats: 5 });
    const r = await ops.gate.handler({ action: 'baseline', format: 'text', last: 1 });
    expect(text(r)).toMatch(/not added, hot-device: measure launch-cold again/);
    expect(r.data.exitCode).toBe(1);
    expect(existsSync(join(project, 'baselines'))).toBe(false);
  });

  it('says when there is nothing measured', async () => {
    const ops = context({ ms: 1 }, fresh(), fresh());
    await expect(
      ops.gate.handler({ action: 'compare', format: 'text', last: 1 }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringMatching(/no measured runs/) as string,
      hint: expect.stringMatching(/^run measure_performance /) as string,
    });
  });

  it('keeps context with a run: the kind of device, the build, the source', async () => {
    const dir = fresh();
    const ops = context({ ms: 500 }, dir, fresh());
    await ops.launch.handler({ mode: 'cold', repeats: 5, scenario: 'first-open' });
    const json = await ops.gate.handler({
      action: 'compare',
      scenario: 'first-open',
      format: 'json',
      last: 1,
    });
    const [r] = gateJson(json).reports;
    expect(r?.scenario).toBe('first-open');
    expect(r?.deviceClass).toMatch(/physical/);
    expect(r?.comparisons[0]?.verdict).toBe('new');
  });
});

describe('a run kept under a scenario', () => {
  /** Every text block of an answer, as a client reads them in turn. */
  const said = (r: Parameters<typeof text>[0]) => r.blocks.map((b) => b.text ?? '').join('\n');

  /** Three runs of three starts each as the baseline, and a counter of the starts measured. */
  const based = async (startup: { ms: number; state?: string }) => {
    const ops = context(startup, fresh(), fresh(), {}, 3);
    for (let i = 0; i < 3; i++) await ops.launch.handler({ mode: 'cold', repeats: 3 });
    await ops.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    return ops;
  };

  it('is judged as it is kept, and measured again where too few samples could not call a change', async () => {
    const startup = { ms: 500 };
    const ops = await based(startup);
    const same = await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    expect(same.data.gate).toEqual({ outcome: 'pass', reasons: [] });
    expect(said(same)).toContain('\nkept as launch-cold; the gate: PASS');
    startup.ms = 900;
    const once = await ops.launch.handler({
      mode: 'cold',
      repeats: 3,
      scenario: 'launch-cold',
      remeasure: 0,
    });
    expect(once.data.gate).toMatchObject({ outcome: 'inconclusive' });
    expect(once.data.gate).not.toHaveProperty('goes');
    const before = ops.launches();
    const again = await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    // three against nine starts, then six, pooled from two goes
    expect(ops.launches() - before).toBe(2);
    const gate = again.data.gate as { outcome: string; goes?: number; remeasured?: string };
    expect([gate.outcome, gate.goes]).toEqual(['regression', 2]);
    expect(gate.remeasured).toMatch(/^measured again once in \d+ s: regression, on 2 goes pooled$/);
    expect(said(again)).toMatch(
      /\nkept as launch-cold; the gate: REGRESSION: regression launch\.ttid_ms in .*\nmeasured again once in \d+ s: regression/,
    );
  });

  it("holds a pass to a release's samples where the command line asks for them, and measures again for them", async () => {
    const startup = { ms: 500 };
    const kept = [fresh(), fresh()] as const;
    const daily = context(startup, ...kept, {}, 3);
    for (let i = 0; i < 3; i++) await daily.launch.handler({ mode: 'cold', repeats: 3 });
    await daily.gate.handler({ action: 'baseline', format: 'text', last: 3 });
    const go = { mode: 'cold', repeats: 3, scenario: 'launch-cold' };
    const release = context(startup, ...kept, {}, 3, undefined, 5);
    const once = await release.launch.handler({ ...go, remeasure: 0 });
    expect(once.data.gate).toMatchObject({
      outcome: 'inconclusive',
      reasons: [
        expect.stringMatching(
          /^few-samples launch\.ttid_ms .* with 3 samples against 9, where a pass is to have 5 on each side$/,
        ),
      ],
    });
    // the same kept run, as each gate reads it
    const by = async (ops: typeof daily) =>
      (await ops.gate.handler({ action: 'compare', format: 'text' })).data;
    expect(await by(release)).toMatchObject({ outcome: 'inconclusive', exitCode: 3 });
    expect(await by(daily)).toMatchObject({ outcome: 'pass', exitCode: 0 });
    const again = await release.launch.handler(go);
    expect(again.data.gate).toMatchObject({ outcome: 'pass', goes: 2 });
  });

  it('is judged by no older run where every start was timed as another state, and none of it was kept', async () => {
    const startup: { ms: number; state?: string } = { ms: 500 };
    const ops = await based(startup);
    await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    startup.state = 'UNKNOWN';
    const none = await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    expect(said(none)).toContain('of 0 of the 3 starts');
    expect(none.data).not.toHaveProperty('gate');
    expect(said(none)).not.toContain('the gate:');
  });

  it('is not pooled with itself where the go measured again kept no number', async () => {
    // the first go's three starts are timed as asked, the next go's as another state: a chooser came in front
    let cold = Infinity;
    const startup = {
      ms: 500,
      get state() {
        return cold-- > 0 ? 'COLD' : 'UNKNOWN';
      },
    };
    const ops = await based(startup);
    startup.ms = 900;
    cold = 3;
    const r = await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    expect(r.data.gate).toMatchObject({
      outcome: 'inconclusive',
      remeasured: 'measured again: that go kept no number',
    });
    expect(r.data.gate).not.toHaveProperty('goes');
    // the answer is of the go that was kept and judged
    expect(said(r)).not.toContain('of 0 of the 3 starts');
  });

  it('is judged under the key it was kept by: a first snapshot is judged by nothing, and says so', async () => {
    const ops = context({ ms: 500 }, fresh(), fresh());
    const r = await ops.snapshot.handler({ scenario: 'idle' });
    expect(r.data.gate).toMatchObject({
      outcome: 'inconclusive',
      reasons: [expect.stringMatching(/idle: no baseline and no budget, so nothing judged it/)],
      remeasured: 'not measured again: more samples decide none of its reasons',
    });
  });

  it('never measures again what no sample decides, and is asked for 3 goes more at most', async () => {
    const startup = { ms: 500 };
    const ops = await based(startup);
    startup.ms = 900;
    // a run of a debug build, against a baseline of release builds: refused, whatever is measured
    ops.build.type = 'debug';
    const before = ops.launches();
    const refused = await ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold' });
    expect(ops.launches() - before).toBe(1);
    expect(refused.data.gate).toMatchObject({
      outcome: 'inconclusive',
      remeasured: 'not measured again: more samples decide none of its reasons',
    });
    await expect(
      ops.launch.handler({ mode: 'cold', repeats: 3, scenario: 'launch-cold', remeasure: 4 }),
    ).rejects.toThrow();
  });
});

describe('compare_performance query', () => {
  it('reads only kept traces, and asks the driver that knows the file', async () => {
    const dir = fresh();
    const device = new FakeDevice();
    const asked: unknown[] = [];
    const ctx = new ServerContext(
      DEFAULT_POLICY,
      [
        {
          list: () => Promise.resolve([]),
          handles: () => false,
          open: () => device,
          queryTrace: () => Promise.resolve(undefined),
        },
        {
          list: () => Promise.resolve([]),
          handles: () => false,
          open: () => device,
          queryTrace: (tracePath, q) => {
            asked.push([tracePath, q]);
            return Promise.resolve({
              tracePath,
              source: 'trace processor',
              columns: ['a'],
              rows: [['1']],
              dropped: 2,
            });
          },
        },
      ],
      { storage: { measurements: dir } },
    );
    const gate = must(checkedOps(ctx).compare_performance, 'compare_performance');
    const query = {
      handler: (args: Record<string, unknown>) => gate.handler({ action: 'query', ...args }),
    };
    const refused = query.handler({ trace: '/etc/passwd', sql: 'SELECT 1', limit: 5 });
    await expect(refused).rejects.toThrow(/not a kept trace/);
    const inside = join(stateDir(), 'traces', 'x.pftrace');
    const r = await query.handler({ trace: inside, sql: 'SELECT 1', limit: 5 });
    expect(text(r)).toBe('a\n1\n(2 more rows left out)\nfrom: trace processor');
    expect(asked).toEqual([[inside, { sql: 'SELECT 1', limit: 5 }]]);
  });

  it('says why it reads no trace, and what to give it instead', async () => {
    const device = new FakeDevice();
    const provider = (queryTrace: NonNullable<DeviceProvider['queryTrace']>): DeviceProvider => ({
      list: () => Promise.resolve([]),
      handles: () => false,
      open: () => device,
      queryTrace,
    });
    const query = (queryTrace: NonNullable<DeviceProvider['queryTrace']>) =>
      must(
        checkedOps(
          new ServerContext(DEFAULT_POLICY, [provider(queryTrace)], {
            storage: { measurements: fresh() },
          }),
        ).compare_performance,
        'compare_performance',
      );
    const none = query(() => Promise.resolve(undefined));
    // a measurement's id, as a measure_performance answer starts with, is no trace: what was given is wrong, nothing denied it
    for (const trace of ['/etc/passwd', 'pm-0123abcd'])
      await expect(
        none.handler({ action: 'query', trace, sql: 'SELECT 1', limit: 5 }),
      ).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
        hint: 'give the file a measure_performance answer names on its "trace (compare_performance query):" line, not a measurement\'s id',
      });
    const probe = join(stateDir(), 'traces', 'x.jsonl');
    await expect(none.handler({ action: 'query', trace: probe, limit: 5 })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining('.pftrace') as unknown,
      hint: expect.stringMatching(/\w/) as unknown,
    });
    const bare = query(() =>
      Promise.reject(new DeviceError('INVALID_ARGUMENT', 'not a table name')),
    );
    const inside = join(stateDir(), 'traces', 'x.trace');
    await expect(
      bare.handler({ action: 'query', trace: inside, table: 'a"b', limit: 5 }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      hint: expect.stringContaining('an Instruments trace (.trace) a table') as unknown,
    });
    // as xctrace said of a trace it could not export, on a Mac where its recording hung
    const unread = query(() =>
      Promise.reject(new DeviceError('UNSUPPORTED', 'the trace tool could not read the trace')),
    );
    await expect(
      unread.handler({ action: 'query', trace: inside, limit: 5 }),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: expect.stringContaining('record it again') as unknown,
    });
  });
});

describe('leak signal', () => {
  it('names objects that rise every round, not a flat or a single rise', () => {
    expect(leakSignal([{ activities: 1 }, { activities: 2 }, { activities: 3 }])).toEqual([
      'Activities rose every round (1 → 2 → 3): likely a leak',
    ]);
    expect(leakSignal([{ activities: 2 }, { activities: 2 }, { activities: 2 }])).toEqual([]);
    expect(leakSignal([{ activities: 1 }, { activities: 2 }, { activities: 2 }])).toEqual([]);
    expect(leakSignal([{}, {}])).toEqual([]);
  });
});
