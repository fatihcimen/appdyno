import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type ActOptions, type MeasureSource } from '@appdyno/core';
import { latestRuns, runKeys, type PerfRecord } from '@appdyno/perf';
import { RunRecord } from '@appdyno/flows';
import { DeviceError, type ActParams } from '@appdyno/protocol';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, flowsFor, ServerContext, ToolError } from '../src/index.js';
import { journeyScenario } from '../src/flow/journey.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { onFakeTime } from '@appdyno/testing/fake-time.js';

// the Mac's load is this test's to set: what the gate says under it is part of what is tested
const host = vi.hoisted(() => ({ load: 1 }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [host.load, host.load, host.load],
}));

const fresh = () => mkdtempSync(join(tmpdir(), 'appdyno-journey-'));

beforeEach(() => {
  host.load = 1;
  vi.stubEnv('APPDYNO_STATE_DIR', fresh());
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/**
 * A phone whose tap on "Form" takes `formMs` and any other touch 200 ms, a little apart from one to the next. Its tap on
 * "Form" stops settling for as many times as `formNeverSettles` says, and answers at the tool's 3 s.
 */
class TimedPhone extends FakeDevice {
  formMs = 400;
  formNeverSettles = 0;
  private tick = 0;
  override async act(action: ActParams, opts: ActOptions = {}) {
    const onForm = action.kind === 'tap' && action.y >= 300 && action.y <= 400;
    const moving = onForm && this.formNeverSettles > 0;
    if (moving) this.formNeverSettles--;
    const r = await super.act(action, opts);
    const ms = moving ? 3_000 : (onForm ? this.formMs : 200) + (this.tick++ % 3);
    return { ...r, ...(r.settle && { settle: { ...r.settle, ms, settled: !moving } }) };
  }
}

function phone(overrides: Partial<MeasureSource> = {}, say?: (line: string) => void) {
  const device = new TimedPhone();
  device.virtual = false;
  Object.defineProperty(device, 'measure', {
    value: {
      ...device.measure,
      buildType: () => Promise.resolve('release'),
      vitals: () => Promise.resolve({ value: {}, raw: '', at: new Date().toISOString() }),
      ...overrides,
    } satisfies MeasureSource,
  });
  const measurements = fresh();
  const perf = fresh();
  const ctx = new ServerContext(
    DEFAULT_POLICY,
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial, app: 'dev.app', storage: { measurements, perf }, ...(say && { say }) },
  );
  return { device, ctx, measurements, perf, call: callerOf(ctx, onFakeTime) };
}

const JOURNEY = 'launch\ntap text="Form"\nassert text="Bilgiler"\n';

const flowFile = (text = JOURNEY, name = 'checkout.flow') => {
  const file = join(fresh(), name);
  writeFileSync(file, text);
  return file;
};

const newestRun = async (measurements: string) => {
  const [key] = await runKeys(measurements);
  assert(key);
  return must((await latestRuns(measurements, key))[0], 'the newest run');
};

const named = (run: PerfRecord[], part: string) => run.find((r) => r.kind.includes(part));

describe('a journey as a performance scenario', () => {
  it('keeps a time and what the device reads for each step, the first iteration left out', async () => {
    const { call, measurements, device } = phone();
    const file = flowFile();
    const r = await call('run_flow', { action: 'run', file, iterations: 5 });
    expect(r.data.journey?.scenario).toBe('journey-checkout');
    expect(r.data.journey?.iterations).toBe(5);
    expect(r.text).toContain('tap text="Form": 40');
    const run = await newestRun(measurements);
    expect(run[0]?.kind).toBe('journey.total_ms');
    expect(run[0]?.samples).toHaveLength(5);
    expect(named(run, '02_tap_text_Form.ms')?.samples).toHaveLength(5);
    expect(named(run, '02_tap_text_Form.ms')?.value).toBeCloseTo(401, 0);
    // what a device times itself is its own; what is timed on the Mac says so through the load it takes
    expect(named(run, '02_tap_text_Form.frames_p95_ms')?.samples).toEqual([18, 18, 18, 18, 18]);
    expect(named(run, '02_tap_text_Form.memory_kb')?.unit).toBe('kb');
    // the frames of a step are those of the step: reset before its action
    const names = device.calls.map((c) => c.name);
    expect(names.filter((n) => n === 'perf.reset')).toHaveLength(15);
    expect(names.filter((n) => n === 'launch')).toHaveLength(6);
  });

  it('names the step that got slower through the gate, and leaves the others alone', async () => {
    const { device, call, measurements } = phone();
    const file = flowFile();
    for (let i = 0; i < 3; i++) {
      await call('run_flow', { action: 'run', file, iterations: 5 });
      await call('compare_performance', { action: 'baseline', scenario: 'journey-checkout' });
    }
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const same = await call('compare_performance', { action: 'compare' });
    expect(same.data.exitCode).toBe(0);

    device.formMs = 1_100;
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const worse = await call('compare_performance', { action: 'compare' });
    expect(worse.data.exitCode).toBe(1);
    expect(worse.text).toMatch(/regression\s+journey\.02_tap_text_Form\.ms: 110\d ms against 40/);
    expect(worse.text).toMatch(/regression\s+journey\.total_ms/);
    expect(worse.text).not.toMatch(/regression\s+journey\.03_/);

    const dashboard = await call('compare_performance', { action: 'dashboard' });
    const page = readFileSync(must(dashboard.data.file, 'the dashboard'), 'utf8');
    const text = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Journeys');
    expect(text).toContain('3 steps, slowest 02 tap text Form');
    expect(text).toContain('02 tap text Form slower +');
    expect(page).toContain('class="split"');
    expect(page).toContain('Against the baseline');
    expect(await newestRun(measurements)).toBeDefined();
  });

  it('counts a step that never settled, and its whole, at the deadline, which it took at least', async () => {
    const { device, call, measurements } = phone();
    const r0 = call('run_flow', { action: 'run', file: flowFile(), iterations: 5 });
    // the warm-up settles, and the first two iterations do not
    const left = device.act.bind(device);
    let forms = 0;
    device.act = async (action, opts) => {
      if (action.kind === 'tap' && ++forms === 2) device.formNeverSettles = 2;
      return left(action, opts);
    };
    const r = await r0;
    const run = await newestRun(measurements);
    const form = must(named(run, '02_tap_text_Form.ms'), 'the step');
    expect(form.samples).toHaveLength(5);
    // the two that ran to the deadline are the two longest, and alike
    const [a, b, ...rest] = form.samples;
    expect(a).toBe(b);
    for (const x of rest) expect(x).toBeLessThan(must(a, 'a capped time'));
    expect(named(run, 'journey.total_ms')?.samples).toHaveLength(5);
    expect(named(run, 'journey.unsettled')?.samples).toEqual([1, 1, 0, 0, 0]);
    expect(r.data.journey?.steps[1]).toMatchObject({ unsettled: 2 });
    expect(r.data.journey?.note).toContain('step 2 never settled in 2 of 5');
    expect(r.text).toContain('(never settled in 2 of 5: counted at the deadline)');
    expect(r.text).toContain('at the deadline, which it took at least');
  });

  it('says a step that never settled at all at its deadline, and that it was so', async () => {
    const { device, call, measurements } = phone();
    device.formNeverSettles = Infinity;
    const r = await call('run_flow', { action: 'run', file: flowFile(), iterations: 5 });
    const run = await newestRun(measurements);
    const form = must(named(run, '02_tap_text_Form.ms'), 'the step');
    expect(new Set(form.samples).size).toBe(1);
    expect(named(run, 'journey.total_ms')?.samples).toHaveLength(5);
    expect(run[0]?.kind).toBe('journey.total_ms');
    expect(r.text).toMatch(
      /2\. tap text="Form": [\d,]+ ms \(never settled in 5 of 5: counted at the deadline\)/,
    );
  });

  it('calls a step that stopped settling a regression, though it left no time to compare', async () => {
    const { device, call } = phone();
    const file = flowFile();
    for (let i = 0; i < 3; i++) {
      await call('run_flow', { action: 'run', file, iterations: 5 });
      await call('compare_performance', { action: 'baseline', scenario: 'journey-checkout' });
    }
    device.formNeverSettles = Infinity;
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const worse = await call('compare_performance', { action: 'compare' });
    expect(worse.data.exitCode).toBe(1);
    expect(worse.text).toMatch(/regression\s+journey\.unsettled: 1 count against 0/);
  });

  it('on a loaded Mac a phone gates what it timed itself, and leaves out what went through the Mac', async () => {
    host.load = 10_000;
    const { device, call } = phone();
    const file = flowFile();
    for (let i = 0; i < 3; i++) {
      await call('run_flow', { action: 'run', file, iterations: 5 });
      const b = await call('compare_performance', {
        action: 'baseline',
        scenario: 'journey-checkout',
      });
      expect(b.data.exitCode).toBe(i < 2 ? 1 : 0);
      expect(b.text).toMatch(/left out, high-host-load: journey\.total_ms, journey\.01_launch\.ms/);
    }
    device.formMs = 1_100;
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const worse = await call('compare_performance', { action: 'compare' });
    expect(worse.text).toMatch(/regression\s+journey\.02_tap_text_Form\.ms/);
    expect(worse.text).toMatch(/new\s+journey\.01_launch\.ms/);
    expect(worse.data.exitCode).toBe(1);
  });

  it("takes a step's p95 and worst frame from the same frames, so that one cannot pass the other", async () => {
    const { frames } = phone().device.measure;
    const { call, measurements } = phone({
      frames: async () => {
        const read = await frames();
        return {
          ...read,
          value: {
            ...read.value,
            p95Ms: 61,
            frames: { count: 50, slow: 1, slowPercent: 2, p50Ms: 9, p95Ms: 30, worstMs: 38.4 },
          },
        };
      },
    });
    await call('run_flow', { action: 'run', file: flowFile(), iterations: 2 });
    const run = await newestRun(measurements);
    expect(named(run, '02_tap_text_Form.frames_p95_ms')?.samples).toEqual([30, 30]);
    expect(named(run, '02_tap_text_Form.frames_worst_ms')?.samples).toEqual([38.4, 38.4]);
  });

  it('a step after which the app does not run has no reading, and the run goes on', async () => {
    const gone = () => Promise.reject(new DeviceError('APP_NOT_RUNNING', 'dev.app is not running'));
    let up = true;
    const base = phone();
    const { frames, memory } = base.device.measure;
    const { call, measurements, device } = phone({
      frames: async () => (up ? frames() : gone()),
      memory: async () => (up ? memory() : gone()),
    });
    const terminate = device.terminate.bind(device);
    device.terminate = async (pkg: string) => {
      up = false;
      await terminate(pkg);
    };
    const launch = device.launch.bind(device);
    device.launch = async (pkg: string) => {
      up = true;
      return launch(pkg);
    };
    const r = await call('run_flow', {
      action: 'run',
      file: flowFile('stop\nlaunch\n'),
      iterations: 2,
    });
    expect(r.data.done).toBe('passed');
    const run = await newestRun(measurements);
    expect(named(run, '01_stop.ms')?.samples).toHaveLength(2);
    expect(named(run, '01_stop.memory_kb')).toBeUndefined();
    expect(named(run, '02_launch.memory_kb')?.samples).toHaveLength(2);
  });

  it('a read that takes a recording of seconds is not made between two steps, and the answer says so', async () => {
    const { device, call, measurements } = phone({
      slowReads: ['memory', 'frames', 'resetFrames'],
    });
    const r = await call('run_flow', { action: 'run', file: flowFile(), iterations: 1 });
    expect(r.data.journey?.note).toMatch(/time only for frames and memory/);
    expect(device.calls.some((c) => c.name === 'perf.memory')).toBe(false);
    const run = await newestRun(measurements);
    expect(named(run, 'memory_kb')).toBeUndefined();
    expect(named(run, '02_tap_text_Form.ms')).toBeDefined();
  });

  it('keeps what passed before an iteration failed, and the failure is the answer', async () => {
    const { device, call, measurements } = phone();
    let launches = 0;
    const launch = device.launch.bind(device);
    device.launch = async (pkg: string) => {
      if (++launches === 4) device.fail = new DeviceError('TIMEOUT', 'the phone went away');
      return launch(pkg);
    };
    const e = await call('run_flow', { action: 'run', file: flowFile(), iterations: 5 }).then(
      () => undefined,
      (x: unknown) => x as ToolError,
    );
    expect(e).toBeInstanceOf(ToolError);
    expect(e?.message).toContain('the phone went away');
    expect(e?.message).toContain('what passed before it is kept');
    device.fail = undefined;
    // the warm-up, then two that passed, then the one that failed
    expect((await newestRun(measurements))[0]?.samples).toHaveLength(2);
  });

  it('a warm-up that fails keeps nothing', async () => {
    const { device, call, measurements } = phone();
    device.fail = new DeviceError('TIMEOUT', 'the phone went away');
    await expect(
      call('run_flow', { action: 'run', file: flowFile(), iterations: 5 }),
    ).rejects.toBeInstanceOf(ToolError);
    device.fail = undefined;
    expect(await runKeys(measurements)).toEqual([]);
  });

  it('refuses a start half way and a flow with no owner, by name', async () => {
    const { call } = phone();
    await expect(
      call('run_flow', { action: 'run', file: flowFile(), iterations: 2, from: 2 }),
    ).rejects.toThrow(/runs whole/);
    const { device } = phone();
    const ctx = new ServerContext(DEFAULT_POLICY, [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ]);
    await expect(
      callerOf(ctx)('run_flow', { action: 'run', file: flowFile(), iterations: 2 }),
    ).rejects.toThrow(/names no app/);
  });

  it('keeps a named step by its name: one put in before it is new, and it keeps its history', async () => {
    const { call, measurements } = phone();
    const rest = 'tap text="Form" as=form.open\nassert text="Bilgiler" as=form.shown\n';
    const file = flowFile(`launch as=open\n${rest}`);
    for (let i = 0; i < 3; i++) {
      await call('run_flow', { action: 'run', file, iterations: 5 });
      await call('compare_performance', { action: 'baseline', scenario: 'journey-checkout' });
    }
    expect(named(await newestRun(measurements), 'journey.form.open.ms')?.steps).toEqual([
      { key: 'open', action: 'launch', whole: true, line: 'launch as=open' },
      { key: 'form.open', action: 'tap', whole: false, line: 'tap text="Form" as=form.open' },
      {
        key: 'form.shown',
        action: 'assert',
        whole: false,
        line: 'assert text="Bilgiler" as=form.shown',
      },
    ]);
    // every step named: one put in is new, and the whole is another journey's
    writeFileSync(file, `launch as=open\nwait_for text="Form" as=form.ready\n${rest}`);
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const kept = await call('compare_performance', { action: 'compare' });
    expect(kept.data.exitCode).toBe(0);
    expect(kept.text).toMatch(/ok\s+journey\.form\.open\.ms: 40\d ms against 40/);
    expect(kept.text).toMatch(/new\s+journey\.form\.ready\.ms/);
    expect(kept.text).toMatch(/new\s+journey\.total_ms: .*the flow's steps changed/);
    // the dashboard shows a step's name as it was given
    const page = await call('compare_performance', { action: 'dashboard' });
    const html = readFileSync(must(page.data.file, 'the dashboard'), 'utf8');
    expect(html).toContain('<tr><td>form.open</td>');
    expect(html).not.toContain('form open');
    // one unnamed: the steps kept by their place moved, and the flow says so once
    writeFileSync(file, `launch as=open\nwait_for text="Form"\n${rest}`);
    await call('run_flow', { action: 'run', file, iterations: 5 });
    const moved = await call('compare_performance', { action: 'compare' });
    expect(moved.data.exitCode).toBe(3);
    expect(moved.data.reasons).toContain(
      "steps-changed in dev.app journey-checkout: the flow's steps changed since its baseline (step 02 wait for text Form inserted); unnamed steps are compared by position. Name the steps you gate on with as=, then appdyno perf baseline --replace",
    );
    expect(moved.text).toMatch(/ok\s+journey\.form\.open\.ms/);
    const again = await call('compare_performance', {
      action: 'baseline',
      scenario: 'journey-checkout',
    });
    expect(again.text).toContain("not added, the flow's steps changed since its baseline");
  });

  it('a value given for a step does not change its key', async () => {
    const { call, measurements } = phone();
    const file = flowFile('param WHERE\nlaunch\ntap text="${WHERE}"\n');
    await call('run_flow', { action: 'run', file, iterations: 1, params: ['WHERE=Form'] });
    expect(named(await newestRun(measurements), '02_tap_text_WHERE.ms')).toBeDefined();
  });

  it('runs as a test, a case per file, with what it read in the case', async () => {
    const { ctx, measurements } = phone();
    const artifacts = fresh();
    const junit = join(artifacts, 'junit.xml');
    const logged: string[] = [];
    const r = await onFakeTime(
      flowsFor(ctx).test({
        files: [
          flowFile('launch\ntap text="Form" as=form.open\nassert text="Bilgiler"\n', 'a.flow'),
        ],
        devices: [],
        artifacts,
        junit,
        iterations: 2,
        log: (l) => logged.push(l),
      }),
    );
    expect(r.passed).toBe(true);
    expect(logged.join('\n')).toContain('journey-a: 2 iterations');
    expect(readFileSync(junit, 'utf8')).toContain('journey-a: 2 iterations');
    expect((await newestRun(measurements))[0]?.scenario).toBe('journey-a');
    // the record names each step that has a name, and what the gate said of the run kept
    const [kept] = RunRecord.parse(
      JSON.parse(readFileSync(join(artifacts, 'run.json'), 'utf8')),
    ).cases;
    expect(kept?.steps?.map((x) => x.id)).toEqual([undefined, 'form.open', undefined]);
    expect(kept?.measured).toEqual({
      scenario: 'journey-a',
      outcome: 'inconclusive',
      reasons: [
        'dev.app journey-a: no baseline and no budget, so nothing judged it: keep one with `perf baseline`',
      ],
      remeasured: 'not measured again: more samples decide none of its reasons',
    });
  });

  it('keeps two files of one name in two folders apart: their evidence, their cases and their scenarios', async () => {
    const repo = fresh();
    mkdirSync(join(repo, '.git'));
    const smoke = (folder: string) => {
      mkdirSync(join(repo, 'flows', folder), { recursive: true });
      const file = join(repo, 'flows', folder, 'smoke.flow');
      writeFileSync(file, 'launch\nassert text="Nowhere"\n');
      return file;
    };
    const files = [smoke('login'), smoke('checkout')];
    expect(files.map(journeyScenario)).toEqual([
      'journey-flows-login-smoke',
      'journey-flows-checkout-smoke',
    ]);
    // the same from the folder of the flows, as a name that moved with the shell would split one history in two
    expect(journeyScenario(join(repo, 'flows', 'login', '..', 'login', 'smoke.flow'))).toBe(
      'journey-flows-login-smoke',
    );
    expect(journeyScenario(join(repo, 'flows', 'x'.repeat(80) + '.flow'))).toHaveLength(60);

    const { ctx } = phone();
    const artifacts = fresh();
    const junit = join(artifacts, 'junit.xml');
    const r = await onFakeTime(
      flowsFor(ctx).test({ files, devices: [], artifacts, junit, log: () => undefined }),
    );
    expect(r.passed).toBe(false);
    const cases = readFileSync(junit, 'utf8');
    expect(cases).toContain('name="login/smoke.flow"');
    expect(cases).toContain('name="checkout/smoke.flow"');
    const [device] = readdirSync(artifacts).filter((f) => f !== 'junit.xml');
    expect(readdirSync(join(artifacts, must(device, 'a device folder'))).sort()).toEqual([
      'checkout_smoke.flow',
      'login_smoke.flow',
    ]);
  });
});

describe('a journey the gate could not decide', () => {
  /** Three runs of five kept as the baseline, as compare_performance keeps one. */
  const baselined = async (call: ReturnType<typeof phone>['call'], file: string) => {
    for (let i = 0; i < 3; i++) {
      await call('run_flow', { action: 'run', file, iterations: 5 });
      await call('compare_performance', { action: 'baseline', scenario: 'journey-checkout' });
    }
  };
  const launches = (device: FakeDevice) => device.calls.filter((c) => c.name === 'launch').length;

  it('measures a slower run short of samples again, and calls it on both goes pooled', async () => {
    const { device, call, ctx } = phone();
    const file = flowFile();
    await baselined(call, file);
    // past the floor, with three samples against fifteen: too few to call it
    device.formMs = 1_100;
    const once = await call('run_flow', { action: 'run', file, iterations: 3, remeasure: 0 });
    expect(once.data.journey).toMatchObject({ outcome: 'inconclusive' });
    expect(once.data.journey).not.toHaveProperty('goes');
    expect(once.data.journey).not.toHaveProperty('remeasured');
    expect(once.text).toMatch(
      /the gate: INCONCLUSIVE: few-samples journey\..*: 3 against 15 samples: .*; \d+ more in compare_performance\n/,
    );
    const before = launches(device);
    const r = await call('run_flow', { action: 'run', file, iterations: 3 });
    // a warm-up and three iterations, twice
    expect(launches(device) - before).toBe(8);
    expect(r.data.journey).toMatchObject({ outcome: 'regression', goes: 2 });
    expect(r.data.journey?.reasons).toContainEqual(
      expect.stringMatching(/^regression journey\.02_tap_text_Form\.ms in .*: \+70\d ms/),
    );
    expect(r.data.journey?.remeasured).toMatch(
      /^measured again once in \d+ s: regression, on 2 goes pooled$/,
    );
    expect(r.text).toMatch(
      /\nkept as journey-checkout; the gate: REGRESSION: .*\nmeasured again once in \d+ s: regression/,
    );
    // a test run keeps both in its record, and fails on it
    const artifacts = fresh();
    const { record } = await onFakeTime(
      flowsFor(ctx).test({ files: [file], devices: [], artifacts, iterations: 3 }),
    );
    expect(record.cases[0]?.measured).toMatchObject({ outcome: 'regression', goes: 2 });
    expect(record.cases[0]?.measured?.remeasured).toMatch(/^measured again once in \d+ s: /);
    expect(record.why).toEqual(['1 measured slower']);
  });

  it('ends with the failure of a go measured again, keeping what the first go kept', async () => {
    const { device, call } = phone();
    const file = flowFile();
    await baselined(call, file);
    device.formMs = 1_100;
    // the first go's warm-up and three iterations pass; the second's warm-up does not
    const failAt = launches(device) + 5;
    const launch = device.launch.bind(device);
    device.launch = async (pkg: string) => {
      if (launches(device) + 1 === failAt)
        device.fail = new DeviceError('TIMEOUT', 'the phone went away');
      return launch(pkg);
    };
    const e = await call('run_flow', { action: 'run', file, iterations: 3 }).then(
      () => undefined,
      (x: unknown) => x as ToolError,
    );
    device.fail = undefined;
    expect(e).toBeInstanceOf(ToolError);
    expect(e?.message).toContain('the phone went away');
    expect(e?.message).toContain('measured again: that go failed, and the file with it');
    expect(e?.message).toMatch(/the gate: INCONCLUSIVE: few-samples /);
  });

  it('never measures again a flow whose steps changed since its baseline, and says why', async () => {
    const { device, call } = phone();
    const file = flowFile();
    await baselined(call, file);
    writeFileSync(file, `launch\nwait_for text="Form"\n${JOURNEY.split('\n').slice(1).join('\n')}`);
    const before = launches(device);
    const r = await call('run_flow', { action: 'run', file, iterations: 5 });
    expect(launches(device) - before).toBe(6);
    expect(r.data.journey).toMatchObject({
      outcome: 'inconclusive',
      remeasured: 'not measured again: more samples decide none of its reasons',
    });
    expect(r.data.journey?.reasons).toContainEqual(expect.stringMatching(/^steps-changed /));
    expect(r.data.journey).not.toHaveProperty('goes');
  });

  it('measures nothing again while the Mac stays loaded, past the wait a client has for a host', async () => {
    const { device, call } = phone();
    device.virtual = true;
    const file = flowFile();
    await baselined(call, file);
    const before = launches(device);
    device.formMs = 1_100;
    host.load = 10_000;
    const r = await call('run_flow', { action: 'run', file, iterations: 5 });
    expect(launches(device) - before).toBe(6);
    expect(r.data.journey).toMatchObject({
      outcome: 'inconclusive',
      remeasured: 'not measured again: 1 minute passed',
    });
    expect(r.data.journey?.reasons[0]).toMatch(/^noisy .*: measured with high-host-load/);
  });

  it('waits for a quiet Mac before it measures a change seen under load again, and calls it then', async () => {
    const said: string[] = [];
    const { device, call } = phone({}, (line) => {
      said.push(line);
      // the load passes while it waits
      if (line.startsWith('waiting to measure again')) host.load = 1;
    });
    // every number of a virtual device shares this Mac's load
    device.virtual = true;
    const file = flowFile();
    await baselined(call, file);
    device.formMs = 1_100;
    host.load = 10_000;
    const r = await call('run_flow', { action: 'run', file, iterations: 5 });
    expect(said).toContain('waiting to measure again: high-host-load');
    expect(r.data.journey).toMatchObject({ outcome: 'regression', goes: 2 });
    expect(r.data.journey?.reasons).toContainEqual(
      expect.stringMatching(/^regression journey\.02_tap_text_Form\.ms/),
    );
    expect(r.data.journey?.remeasured).toMatch(
      /^measured again once in \d+ s: regression, on 2 goes pooled$/,
    );
  });
});

describe('a measure during a recording', () => {
  const recorded = async (
    call: ReturnType<typeof phone>['call'],
    actions: () => Promise<unknown>,
  ) => {
    const file = join(must(process.env.APPDYNO_STATE_DIR, 'the state folder'), 'a.flow');
    await call('run_flow', { action: 'record' });
    await actions();
    await call('run_flow', { action: 'stop' });
    await call('run_flow', { action: 'save', file });
    return readFileSync(file, 'utf8');
  };
  const stepsOf = (text: string) =>
    text.split('\n').filter((l) => l && !l.startsWith('app ') && !l.startsWith('param '));

  describe('a scroll of a list that ends', () => {
    const noFrames = () =>
      new DeviceError(
        'CHECK_FAILED',
        'the trace tool recorded no frames: nothing moved on the screen',
      );
    const frames = {
      totalFrames: 185,
      jankyFrames: 0,
      jankyPercent: 0,
      frozenFrames: 0,
      fewFrames: false,
    };
    /** A phone whose trace refuses these rounds, by the count of rounds asked for so far. */
    const refusing = (rounds: number[]) => {
      let asked = 0;
      return phone({
        framesDuring: async (_app, _seconds, during) => {
          await during();
          if (rounds.includes(++asked)) throw noFrames();
          return { value: frames, raw: 'frames', at: new Date().toISOString() };
        },
      });
    };
    const swipesOf = (text: string) => stepsOf(text).filter((s) => s.startsWith('swipe'));
    const rewound = (r: { data: { rounds: { rewound?: boolean }[] } }) =>
      r.data.rounds.map((x) => x.rewound === true);

    it('goes on past no frames: a list at its end draws them still, and they are of nothing', async () => {
      const { call, device } = phone();
      device.listEnd = 2;
      const r = await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 3 });
      expect(rewound(r)).toEqual([false, true, true]);
      expect(r.text).toContain('round 2 ran after the list was brought back');
      expect(r.text).toContain('round 3 ran after the list was brought back');
    });

    it('brings a list back only once it has ended, and a recording does the same', async () => {
      const { call, device } = phone();
      device.listEnd = 4;
      let r!: Awaited<ReturnType<typeof call<'measure_performance'>>>;
      const text = await recorded(call, async () => {
        r = await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 4 });
      });
      expect(rewound(r)).toEqual([false, false, true, true]);
      expect(swipesOf(text)).toEqual([
        ...Array<string>(4).fill('swipe up'),
        ...Array<string>(2).fill('swipe down'),
        ...Array<string>(2).fill('swipe up'),
        ...Array<string>(2).fill('swipe down'),
        ...Array<string>(2).fill('swipe up'),
      ]);
    });

    it('takes a phone that refuses a round with no frames as a list that did not move', async () => {
      const { call } = refusing([2]);
      const r = await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 3 });
      expect(rewound(r)).toEqual([false, true, true]);
    });

    it('keeps its good rounds when the list does not move even then', async () => {
      const { call } = refusing([2, 3]);
      const r = await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 3 });
      expect(r.data.rounds).toHaveLength(1);
      expect(r.text).toContain('1 of 3 rounds');
    });

    it('brings back a list at its end before the first round, and measures it', async () => {
      const { call } = refusing([1]);
      const r = await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 3 });
      expect(rewound(r)).toEqual([true, true, true]);
    });

    it('still refuses a first round that moves nothing either way: that screen does not scroll', async () => {
      const { call } = refusing([1, 2]);
      await expect(
        call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 3 }),
      ).rejects.toThrow('the swipes moved nothing on this screen');
    });
  });

  it('leaves what it did to the screen as plain steps, so a replay does not stop there', async () => {
    const { call } = phone();
    const text = await recorded(call, async () => {
      await call('measure_performance', { metric: 'launch', repeats: 1 });
      await call('measure_performance', { metric: 'scroll', swipes: 2, repeats: 2 });
      await call('measure_performance', { metric: 'frames', direction: 'down', seconds: 1 });
      await call('measure_performance', { metric: 'cpu', direction: 'up', seconds: 1 });
      await call('measure_performance', { metric: 'launch', mode: 'warm', repeats: 1 });
    });
    expect(stepsOf(text)).toEqual([
      'stop',
      'launch',
      ...Array<string>(4).fill('swipe up'),
      ...Array<string>(4).fill('swipe down'),
      ...Array<string>(4).fill('swipe up'),
      'launch',
    ]);
    const file = flowFile(text, 'b.flow');
    const r = await call('run_flow', { action: 'run', file });
    expect(r.data.done).toBe('passed');
  });

  it('writes nothing for what leaves the screen as it found it', async () => {
    const { call } = phone();
    const text = await recorded(call, async () => {
      await call('measure_performance', { metric: 'snapshot' });
      await call('measure_performance', { metric: 'frames', seconds: 1 });
      await call('measure_performance', { metric: 'cpu', seconds: 1 });
      await call('launch_app');
    });
    expect(stepsOf(text)).toEqual(['launch !running']);
  });
});
