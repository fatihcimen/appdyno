import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callSignal, must, startOf, stoppable } from '@appdyno/core';
import { latestRuns, NO_BASELINE, runKeys, type Outcome } from '@appdyno/perf';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActOptions } from '@appdyno/core';
import type { ActParams } from '@appdyno/protocol';
import { gateWords, NOT_AGAIN, UNDECIDED, windowMeasures } from '../src/measures.js';
import { openPath as openGoal, pathState } from '../src/path-state.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { DEFAULT_POLICY, holder, liveMirror, ServerContext, writeMirrorFile } from '@appdyno/ops';
import { callerOf } from '@appdyno/testing/calls.js';
import { fakeTimed, onFakeTime } from '@appdyno/testing/fake-time.js';

const opened = vi.hoisted(() => vi.fn());
// the page goes to the host's opener, which a test never reaches
vi.mock('@appdyno/core', async (real) => ({
  ...(await real<typeof import('@appdyno/core')>()),
  openPath: opened,
}));
// the Mac's load is this test's to set: what the gate says under it is part of what is tested
const host = vi.hoisted(() => ({ load: 1 }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [host.load, host.load, host.load],
}));

/**
 * The window of a device, as its parent keeps it: a live mirror of this process, its file written with each status, and
 * paused while a measure of its own runs.
 */
function windowOf(serial: string) {
  const file = { pid: process.pid, started: startOf(process.pid), session: 'window', serial };
  const say = (state: 'live' | 'paused') =>
    writeMirrorFile({ ...file, status: { state, since: 0, inputDropped: 0, inputFailed: 0 } });
  say('live');
  const stream = {
    paused: 0,
    resumed: 0,
    pause: () => {
      stream.paused++;
      say('paused');
      return Promise.resolve();
    },
    resume: () => {
      stream.resumed++;
      say('live');
    },
  };
  return stream;
}

/** A phone whose tap on "Form" settles in `formMs` and any other in 200 ms, a little apart from one to the next. */
class TimedPhone extends FakeDevice {
  formMs = 400;
  private tick = 0;
  override async act(action: ActParams, opts: ActOptions = {}) {
    const r = await super.act(action, opts);
    const ms =
      (action.kind === 'tap' && action.y >= 300 && action.y <= 400 ? this.formMs : 200) +
      (this.tick++ % 3);
    return { ...r, ...(r.settle && { settle: { ...r.settle, ms } }) };
  }
}

describe('what a window measures', () => {
  let state: string;
  let measurements: string;
  /** The person's own folder, where the window's open panel picks a flow: none the server reads in. */
  let picked: string;

  beforeEach(() => {
    host.load = 1;
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    measurements = join(state, 'runs');
    picked = mkdtempSync(join(tmpdir(), 'appdyno-picked-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  const measuresOn = (device: FakeDevice, stream?: ReturnType<typeof windowOf>) =>
    windowMeasures(
      new ServerContext(DEFAULT_POLICY, [], {
        storage: { measurements, perf: join(state, 'perf') },
      }),
      device,
      stream && (() => stream),
    );

  it('pauses its window while it measures, and lets it go however the measure ends', async () => {
    const device = new FakeDevice();
    const stream = windowOf(device.serial);
    let during: string | undefined;
    const open = device.open.bind(device);
    device.open = async () => {
      during = liveMirror(device.serial)?.status.state;
      return open();
    };
    await measuresOn(device, stream).launch('dev.app', () => undefined);
    expect(during).toBe('paused');
    expect(liveMirror(device.serial)?.status.state).toBe('live');
    device.open = () => Promise.reject(new Error('the device went'));
    await expect(measuresOn(device, stream).scroll('dev.app', () => undefined)).rejects.toThrow(
      'the device went',
    );
    expect(stream).toMatchObject({ paused: 2, resumed: 2 });
    expect(liveMirror(device.serial)?.status.state).toBe('live');
  });

  it('lets its window go outside the call that a Stop ended, whose end would reach the picture too', async () => {
    const device = new FakeDevice();
    const stop = new AbortController();
    const stream = windowOf(device.serial);
    const resume = stream.resume.bind(stream);
    let within: AbortSignal | undefined | 'not resumed' = 'not resumed';
    stream.resume = () => {
      within = callSignal();
      resume();
    };
    device.open = () => {
      stop.abort();
      return Promise.reject(new Error('stopped'));
    };
    await expect(
      stoppable(stop.signal, () => measuresOn(device, stream).launch('dev.app', () => undefined)),
    ).rejects.toThrow();
    expect(within).toBeUndefined();
  });

  it(
    "makes a goal's measures in one hold of the device, and says which run it is at",
    fakeTimed(async () => {
      const device = new FakeDevice();
      const stream = windowOf(device.serial);
      const measures = measuresOn(device, stream);
      const run = {
        tool: 'measure_performance' as const,
        args: { metric: 'launch', scenario: 'launch', app: 'dev.app' },
      };
      const keep = { action: 'baseline', scenario: 'launch', last: 3, app: 'dev.app' };
      const at: unknown[] = [];
      const said: string[] = [];
      const goal = (calls: Parameters<typeof measures.goal>[0]) =>
        measures.goal(
          calls,
          'dev.app',
          (r) => at.push([r.at, r.of]),
          (line) => said.push(line),
        );
      // each call as an agent makes it, all of them while the window's picture waits once
      expect(await goal([run, run, run, { tool: 'compare_performance', args: keep }])).toEqual({});
      expect(at).toEqual([
        [1, 3],
        [2, 3],
        [3, 3],
      ]);
      expect(stream).toMatchObject({ paused: 1, resumed: 1 });
      // a launch measures a baseline's runs by itself, and says each
      at.length = 0;
      said.length = 0;
      expect(await goal([{ ...run, args: { ...run.args, baseline: true } }])).toEqual({});
      expect(at).toEqual([
        [1, 3],
        [2, 3],
        [3, 3],
      ]);
      // in a person's words: what a baseline takes is an agent's to know
      expect(said.filter((line) => line.startsWith('run '))).toEqual([
        'run 1 of 3',
        'run 2 of 3',
        'run 3 of 3',
      ]);
      // under load no number can stand for the old build
      host.load = 900;
      expect(await goal([{ ...run, args: { ...run.args, baseline: true } }])).toEqual({
        busy: true,
      });
      expect(
        await goal([
          run,
          run,
          run,
          { tool: 'compare_performance', args: { ...keep, replace: true } },
        ]),
      ).toEqual({ busy: true });
      await expect(
        goal([{ ...run, args: { ...run.args, metric: 'nothing' } }]),
      ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }),
  );

  it(
    'waits for the load before each run of either build, says that it waits, and measures none under it',
    fakeTimed(async () => {
      const device = new FakeDevice();
      const measures = measuresOn(device, windowOf(device.serial));
      const run = {
        tool: 'measure_performance' as const,
        args: { metric: 'launch', scenario: 'launch', app: 'dev.app', remeasure: 0 },
      };
      const at: unknown[] = [];
      const began: unknown[] = [];
      const goal = () =>
        measures.goal(
          [run, run, run],
          'dev.app',
          (r) => {
            at.push(r);
            if (!r.waits) began.push(device.calls.filter((c) => c.name === 'launch').length);
          },
          () => undefined,
        );
      const kept = async () => {
        const [key] = await runKeys(measurements, { app: 'dev.app' });
        return key ? (await latestRuns(measurements, key, 9)).length : 0;
      };
      host.load = 900;
      expect(await goal()).toEqual({ busy: true });
      expect(at).toEqual([
        { at: 1, of: 3 },
        { at: 1, of: 3, waits: true },
      ]);
      expect(await kept()).toBe(0);
      // it comes down while it waits
      at.length = 0;
      setTimeout(() => (host.load = 1), 20_000);
      expect(await goal()).toEqual({});
      expect(at).toEqual([
        { at: 1, of: 3 },
        { at: 1, of: 3, waits: true },
        { at: 1, of: 3 },
        { at: 2, of: 3 },
        { at: 3, of: 3 },
      ]);
      expect(await kept()).toBe(3);
    }),
  );

  it("carries the pane's Stop to each call its measure makes, as an agent's cancel is carried", async () => {
    const device = new FakeDevice();
    let signal: AbortSignal | undefined;
    const open = device.open.bind(device);
    device.open = async () => {
      signal = callSignal();
      return open();
    };
    const stop = new AbortController();
    await stoppable(stop.signal, () => measuresOn(device).launch('dev.app', () => undefined));
    expect(signal?.aborted).toBe(false);
    stop.abort();
    expect(signal?.aborted).toBe(true);
  });

  it("ends a scroll at the pane's Stop between two rounds at the latest", async () => {
    const device = new FakeDevice();
    const said: string[] = [];
    const stop = new AbortController();
    const act = device.act.bind(device);
    // the Stop comes as the second round swipes
    device.act = (action: ActParams, opts?: ActOptions) => {
      if (said.includes('scroll round 2 of 3')) stop.abort();
      return act(action, opts);
    };
    const scroll = () => measuresOn(device).scroll('dev.app', (line) => said.push(line));
    await expect(stoppable(stop.signal, scroll)).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(said).toContain('scroll round 2 of 3');
    expect(said).not.toContain('scroll round 3 of 3');
  });

  it(
    'measures a journey with its window paused: no mirror stands behind it, the gate calls it slower, and Measure Again is offered where a wait would decide it',
    fakeTimed(async () => {
      // a virtual device's numbers are this Mac's to make: they are judged by its load
      const device = new TimedPhone();
      const file = join(picked, 'checkout.flow');
      writeFileSync(file, 'launch\ntap text="Form"\n');
      const ctx = new ServerContext(
        DEFAULT_POLICY,
        [
          {
            list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
            handles: () => true,
            open: () => device,
          },
        ],
        { device: device.serial, storage: { measurements, perf: join(state, 'perf') } },
      );
      const call = callerOf(ctx, onFakeTime);
      const stream = windowOf(device.serial);
      const measures = windowMeasures(ctx, device, () => stream);
      const heard: string[] = [];
      const journey = async () =>
        (await measures.journey(file, 'dev.app', (line) => heard.push(line))).said;
      for (let i = 0; i < 3; i++) {
        await journey();
        await call('compare_performance', { action: 'baseline', scenario: 'journey-checkout' });
      }
      // which step it is at, with no name an agent calls it by
      expect(heard).toContain('step 2 of 2');
      expect(heard.filter((line) => /^step .*:/.test(line))).toEqual([]);
      device.formMs = 1_100;
      const slower = await measures.journey(file, 'dev.app', () => undefined);
      expect(slower.ran.noise).not.toContain('mirrored');
      expect(slower.said).toMatchObject({ verdict: 'regression', again: false });
      expect(slower.said.detail).toMatch(/^Regression found, median of 5/);
      host.load = 10_000;
      expect(await journey()).toMatchObject({
        verdict: 'inconclusive',
        again: true,
        detail: expect.stringMatching(/^Could not judge: measured under load/) as unknown,
      });
      // its window's picture running, as it ran before it paused: the gate can call nothing, and nothing more decides it
      host.load = 1;
      const beside = await windowMeasures(ctx, device).journey(file, 'dev.app', () => undefined);
      expect(beside.ran.noise).toContain('mirrored');
      expect(beside.said).toMatchObject({ verdict: 'inconclusive', again: false });
      expect(beside.said.detail).toMatch(/^Could not judge: measured with a mirror running/);
      expect(stream).toMatchObject({ paused: 5, resumed: 5 });
    }),
  );

  it('finds what it just measured among what was measured before', async () => {
    const device = new FakeDevice();
    const measures = measuresOn(device);
    await measures.launch('dev.app', () => undefined);
    expect((await measures.history('dev.app')).map((line) => line.title)).toEqual(['Cold launch']);
  });

  it("keeps a launch as the open goal's step where a launch measures its slowdown, and lists it all the same", async () => {
    const device = new FakeDevice();
    const measures = measuresOn(device);
    const scenarios = async () =>
      (await runKeys(measurements, { app: 'dev.app' })).map((k) => k.scenario).sort();
    await measures.launch('dev.app', () => undefined);
    expect(await scenarios()).toEqual(['launch-cold']);
    const goal = { path: 'check_slowdown', dir: state, app: 'dev.app', measure: 'launch' } as const;
    await openGoal(device.serial, goal);
    const goalRuns = async () =>
      (await pathState(device.serial, { measurements, perfDir: join(state, 'perf') }))?.perf?.runs;
    expect(await goalRuns()).toEqual([]);
    await measures.launch('dev.app', () => undefined);
    expect(await scenarios()).toEqual(['launch', 'launch-cold']);
    // the run the goal's Measure the build after ticks on, where it comes after the new build
    expect(await goalRuns()).toHaveLength(1);
    expect((await measures.history('dev.app')).map((line) => line.title)).toEqual([
      'Cold launch',
      'Cold launch',
    ]);
  });

  it('measures a device the allow list let in by another of its names, as its window was', async () => {
    const device = new FakeDevice();
    const ctx = new ServerContext({ ...DEFAULT_POLICY, devices: /^Pixel_8$/ }, [], {
      storage: { measurements, perf: join(state, 'perf') },
    });
    ctx.allowAs(device.serial);
    const words = await windowMeasures(ctx, device).launch('dev.app', () => undefined);
    expect(words.title).toBe('Cold launch');
  });

  it("runs the tool an agent calls, on the window's own device, and keeps its run", async () => {
    const device = new FakeDevice();
    const open = vi.spyOn(device, 'open');
    const said: string[] = [];
    const words = await measuresOn(device).launch('dev.app', (line) => said.push(line));
    expect(open).toHaveBeenCalled();
    expect(words.title).toBe('Cold launch');
    expect(words.value).toMatch(/\d+ ms|not measured/);
    expect(words.why).toContain('dev.app');
    expect(words.why).toContain('compare only with its kind');
    const [key] = await runKeys(measurements, { app: 'dev.app' });
    assert(key);
    expect(await latestRuns(measurements, key, 1)).toHaveLength(1);
  });

  it('passes on what the tool found: that a measure ran is no verdict', async () => {
    const device = new FakeDevice();
    const framesDuring = device.measure.framesDuring.bind(device.measure);
    vi.spyOn(device, 'measure', 'get').mockReturnValue(
      Object.assign(Object.create(device.measure) as typeof device.measure, {
        framesDuring: async (...a: Parameters<typeof framesDuring>) => {
          const m = await framesDuring(...a);
          return { ...m, value: { ...m.value, jankyPercent: 72.31, totalFrames: 500 } };
        },
      }),
    );
    const words = await measuresOn(device).scroll('dev.app', () => undefined);
    expect(words.value).toContain('72% jank');
    expect(words.flagged).toBe(true);
  });

  it(
    'says of a list that stopped moving how many of the rounds asked for it ran',
    fakeTimed(async () => {
      /** A list that a swipe back does not bring back: past its first round, nothing moves it. */
      class Stuck extends FakeDevice {
        override act(...[a, o]: Parameters<FakeDevice['act']>) {
          const back = a.kind === 'swipe' && a.to.y > a.from.y;
          return super.act(back ? { kind: 'tap', x: 5, y: 2390 } : a, o);
        }
      }
      const device = new Stuck();
      device.listEnd = 1;
      const said: string[] = [];
      const words = await measuresOn(device).scroll('dev.app', (line) => said.push(line));
      expect(said).toContain('scroll round 2 of 3');
      expect(words.detail).toMatch(/^1 of 3 rounds/);
      const full = await measuresOn(new FakeDevice()).scroll('dev.app', () => undefined);
      expect(full.detail).toMatch(/^3 rounds/);
    }),
  );

  it(
    'says a journey that never settled as at least its deadlines, for a person to look at',
    fakeTimed(async () => {
      const device = new FakeDevice();
      device.settles = false;
      const file = join(picked, 'moving.flow');
      writeFileSync(file, 'launch\ntap text="Form"\n');
      const { ran, said } = await measuresOn(device).journey(file, 'dev.app', () => undefined);
      expect(ran.steps.some((x) => x.unsettled)).toBe(true);
      expect(said).toMatchObject({
        value: expect.stringMatching(/^at least \d+ ms$/) as unknown,
        flagged: true,
      });
    }),
  );

  it('holds the device only while it runs, and leaves the window its device', async () => {
    const device = new FakeDevice();
    const close = vi.spyOn(device, 'close');
    let during: unknown;
    const open = device.open.bind(device);
    device.open = async () => {
      during = holder(device.serial);
      return open();
    };
    await measuresOn(device).launch('dev.app', () => undefined);
    expect(during).toMatchObject({ tool: 'appdyno window' });
    expect(holder(device.serial)).toBeUndefined();
    expect(close).not.toHaveBeenCalled();
  });

  it('is refused by name while something else holds the device', async () => {
    const device = new FakeDevice();
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    const pid = must(other.pid, "the other's pid");
    try {
      const claims = join(state, 'claims');
      mkdirSync(claims, { recursive: true });
      writeFileSync(
        join(claims, `${device.serial}.json`),
        JSON.stringify({
          pid,
          started: startOf(pid),
          tool: 'appdyno mcp',
          since: '2026-11-03T00:00:00Z',
        }),
      );
      await expect(measuresOn(device).scroll('dev.app', () => undefined)).rejects.toThrow(
        `held by pid ${pid} (appdyno mcp)`,
      );
    } finally {
      other.kill();
    }
  });

  it('opens the page of every kept run', async () => {
    await measuresOn(new FakeDevice()).dashboard();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(String(opened.mock.calls[0]?.[0])).toContain('index.html');
  });

  it(
    'says what the gate made of a journey, and measures none again where no go would decide it',
    fakeTimed(async () => {
      const file = join(picked, 'form.flow');
      writeFileSync(file, 'launch\ntap text="Form"\n');
      const measures = measuresOn(new FakeDevice());
      const { ran, said } = await measures.journey(file, 'dev.app', () => undefined);
      // no baseline: nothing judged it, and more samples would not either
      expect(said).toMatchObject({ verdict: 'inconclusive', again: false });
      expect(said.detail).toMatch(/^Could not judge: no baseline yet, median of 5/);
      const kept = { file, app: 'dev.app', scenario: ran.scenario };
      expect(await measures.again(kept, () => undefined)).toEqual({
        title: 'Not measured again',
        detail: NOT_AGAIN.cure,
      });
    }),
  );
});

describe("a journey's gate in a person's words", () => {
  it('says no regression, one, or what it could not decide by its first reason', () => {
    const judged = (outcome: Outcome, reason = '') => gateWords({ outcome, reasons: [reason] });
    expect(judged('pass')).toBe('No regression');
    expect(judged('regression', 'regression journey.x.ms in a s: +9 ms')).toBe('Regression found');
    expect(judged('inconclusive', 'noisy journey.x.ms in a s: +9 ms')).toBe(UNDECIDED.noisy);
    // the window's own stream marks what it measures: said as the mirror, not a load
    expect(
      judged('inconclusive', 'noisy journey.x.ms in a s: measured with mirrored: measure again'),
    ).toBe(UNDECIDED.mirrored);
    expect(
      judged(
        'inconclusive',
        'noisy journey.x.ms in a s: past the floor, but the samples overlap too much to call it (p 0.03, under 0.01 needed): measure again, with more repeats',
      ),
    ).toBe(UNDECIDED.overlap);
    expect(judged('inconclusive', "steps-changed in a s: the flow's steps changed")).toBe(
      UNDECIDED['steps-changed'],
    );
    expect(judged('inconclusive', `a s: ${NO_BASELINE}`)).toBe(UNDECIDED['no-baseline']);
    expect(judged('inconclusive', 'what no later version says')).toBe('Could not judge');
  });
});
