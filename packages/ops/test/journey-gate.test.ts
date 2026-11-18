import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { must, xmlText } from '@appdyno/core';
import { gateLines } from '@appdyno/flows';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flowsFor, measuredAgain, testExit, ToolError } from '../src/index.js';
import type { FakeDevice } from '@appdyno/testing/fake-device.js';
import { onFakeTime } from '@appdyno/testing/fake-time.js';
import { flowFile, fresh, JOURNEY, phone } from './journey-phone.js';

// the Mac's load is this test's to set: what the gate says under it is part of what is tested
const host = vi.hoisted(() => ({ load: 1 }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [host.load, host.load, host.load],
}));

beforeEach(() => {
  host.load = 1;
  vi.stubEnv('APPDYNO_STATE_DIR', fresh());
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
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
  /**
   * `file` measured by a test run alone, then by a parallel one, whose measured phase runs it here as it holds the tag
   * every lane leaves out: each run's record, the lines it said, and a file of its folder.
   */
  const aloneAndInLanes = async (
    ctx: ReturnType<typeof phone>['ctx'],
    file: string,
    iterations: number,
  ) => {
    const go = async (more: { parallel?: { command: string[]; words: string[] } }) => {
      const artifacts = fresh();
      const lines: string[] = [];
      const log = (line: string) => void lines.push(line);
      const files = [file];
      const { record } = await onFakeTime(
        flowsFor(ctx).test({ files, devices: [], artifacts, iterations, log, ...more }),
      );
      return { record, lines, read: (f: string) => readFileSync(join(artifacts, f), 'utf8') };
    };
    return [await go({}), await go({ parallel: { command: ['false'], words: [] } })] as const;
  };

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
    // a test run keeps both in its record, and fails on it, alone and in a parallel run's measured phase
    writeFileSync(file, `tag perf\n${JOURNEY}`);
    const runs = await aloneAndInLanes(ctx, file, 3);
    for (const { record, lines, read } of runs) {
      expect(record.cases[0]?.measured).toMatchObject({ outcome: 'regression', goes: 2 });
      expect(record.cases[0]?.measured?.remeasured).toMatch(/^measured again once in \d+ s: /);
      expect(record.why).toEqual(['1 measured slower']);
      // every report of the run says it: a failing case of the gate's own in JUnit, its line, the page, the exit code
      const said = must(gateLines(record)[0], "the gate's line");
      expect(said).toMatch(
        /^REGRESSION .* checkout\.flow: regression journey\..*; measured again once in \d+ s: regression, on 2 goes pooled$/,
      );
      const reason = said.slice(said.indexOf('checkout.flow: ') + 'checkout.flow: '.length);
      // the file's own case passed, as its steps did
      const [own, gate] = read('junit.xml').split('<testcase name="checkout.flow (measure)"');
      expect(own).toContain('<testcase name="checkout.flow" ');
      expect(own).not.toContain('<failure');
      expect(gate).toContain(`<failure message="${reason}">`);
      expect(own).toContain('<testsuites tests="2" failures="1"');
      expect(read('verdict.txt')).toContain(`because: 1 measured slower\n${said}\n`);
      expect(read('pr.md')).toContain(`- ${said}`);
      expect(read('index.html')).toContain('<span class="bad">measured: regression</span>');
      expect([testExit(record), testExit(record, 'pass')]).toEqual([1, 1]);
      // the run's count is JUnit's: the file's case passed, and the gate's failed
      expect(lines).toContain('1 passed, 0 flaky, 1 failed');
    }
    expect(runs[1].read(join('measured', 'junit.xml'))).toContain(
      '<testcase name="checkout.flow (measure)" ',
    );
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

  it("measures again at a person's ask the run a call kept once, and calls both goes pooled", async () => {
    const { device, call, ctx } = phone();
    const file = flowFile();
    await baselined(call, file);
    device.formMs = 1_100;
    const once = await call('run_flow', { action: 'run', file, iterations: 3, remeasure: 0 });
    expect(once.data.journey).toMatchObject({ outcome: 'inconclusive' });
    const before = launches(device);
    const go = async () =>
      (await call('run_flow', { action: 'run', file, iterations: 3, remeasure: 0 })).data.journey;
    const s = must(ctx.openSession, 'its session');
    const { last, gate } = await onFakeTime(
      measuredAgain(ctx, s, 'journey-checkout', go, (j) => j !== undefined),
    );
    // one go: a warm-up and three iterations
    expect(launches(device) - before).toBe(4);
    // the go alone could not call it; with the one before it can
    expect(last).toMatchObject({ outcome: 'inconclusive' });
    expect(gate).toMatchObject({ outcome: 'regression', goes: 2 });
    expect(gate.remeasured).toMatch(/^measured again once in \d+ s: regression, on 2 goes pooled$/);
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

  it('says in every report of a test run that a file passed only once measured again', async () => {
    // the load passes while it waits, and the slowness it made with it
    const quiet = (line: string) => {
      if (!line.includes('waiting to measure again')) return;
      host.load = 1;
      device.formMs = 400;
    };
    const { device, call, ctx } = phone({}, quiet);
    device.virtual = true;
    const file = flowFile();
    await baselined(call, file);
    device.formMs = 1_100;
    host.load = 10_000;
    const artifacts = fresh();
    const { record } = await onFakeTime(
      flowsFor(ctx).test({ files: [file], devices: [], artifacts, iterations: 5, log: quiet }),
    );
    expect(record.cases[0]?.measured).toMatchObject({ outcome: 'pass', goes: 2 });
    // run again, it is measured again, as JUnit's appdyno.rerun and the page say
    expect(record.cases[0]?.rerun).toMatch(/ --measure$/);
    const read = (f: string) => readFileSync(join(artifacts, f), 'utf8');
    const said = must(gateLines(record)[0], "the gate's line");
    expect(said).toMatch(
      /^PASS .* checkout\.flow: journey-checkout; measured again once in \d+ s: pass, on 2 goes pooled$/,
    );
    expect(read('verdict.txt')).toMatch(/^PASS: 1 passed, 0 flaky, 0 failed /);
    expect(read('verdict.txt')).toContain(`\n${said}\n`);
    expect(read('pr.md')).toContain(`- ${said}`);
    expect(read('index.html')).toContain(`<p class="facts">${said}</p>`);
    // JUnit's case is the file's, passed, and its steps' text says the goes
    expect(read('junit.xml')).not.toMatch(/\(measure\)|<failure|<skipped/);
    expect(read('junit.xml')).toMatch(/measured again once in \d+ s: pass, on 2 goes pooled/);
    expect(testExit(record)).toBe(0);
  });

  it("says steps changed in every report of a test run, alone and in a parallel run's measured phase", async () => {
    const { call, ctx } = phone();
    const file = flowFile();
    await baselined(call, file);
    const steps = JOURNEY.split('\n').slice(1).join('\n');
    writeFileSync(file, `tag perf\nlaunch\nwait_for text="Form"\n${steps}`);
    const runs = await aloneAndInLanes(ctx, file, 5);
    for (const { record: r, lines, read } of runs) {
      const said = must(gateLines(r)[0], "the gate's line");
      expect(said).toMatch(
        /^INCONCLUSIVE .* checkout\.flow: steps-changed in .*; not measured again: more samples decide none of its reasons$/,
      );
      const reason = said.slice(said.indexOf('checkout.flow: ') + 'checkout.flow: '.length);
      const [own, gate] = read('junit.xml').split('<testcase name="checkout.flow (measure)"');
      expect(own).not.toMatch(/<failure|<skipped/);
      expect(gate).toContain(`<skipped message="inconclusive: ${xmlText(reason)}"/>`);
      expect(own).toContain('failures="0" errors="0" skipped="1"');
      expect(read('verdict.txt')).toMatch(/^INCONCLUSIVE: 1 passed, 0 flaky, 0 failed /);
      expect(read('verdict.txt')).toContain(`\n${said}\n`);
      expect(read('pr.md')).toContain(`- ${said}`);
      expect(read('index.html')).toContain('<span class="flaky">measured: inconclusive</span>');
      // a pipeline that wants two states changes the exit code alone
      expect([testExit(r), testExit(r, 'fail'), testExit(r, 'pass')]).toEqual([3, 1, 0]);
      // the run's count: the gate's skipped case is neither passed nor failed
      expect(lines).toContain('1 passed, 0 flaky, 0 failed');
    }
    expect(runs[1].read(join('measured', 'junit.xml'))).toContain(
      '<testcase name="checkout.flow (measure)" ',
    );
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
