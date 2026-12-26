import { describe, expect, it } from 'vitest';
import {
  junitXml,
  MergeError,
  mergeRecords,
  RunRecord,
  suitesOf,
  timingsOf,
  verdictOf,
} from '../src/index.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

describe("a run's verdict", () => {
  it('passes when every case passed, a flaky one too', () => {
    expect(verdictOf([aCase('a.flow'), aCase('b.flow', { outcome: 'flaky' })])).toEqual({
      verdict: 'PASS',
      why: [],
    });
  });

  it('fails for a case that failed or did not run, and says how many', () => {
    const v = verdictOf([
      aCase('a.flow'),
      failed('b.flow'),
      aCase('c.flow', { outcome: 'not_run' }),
    ]);
    expect(v).toEqual({ verdict: 'FAIL', why: ['1 failed', '1 not run'] });
  });

  it('fails for a flaky case only where asked', () => {
    const flaky = [aCase('a.flow', { outcome: 'flaky' })];
    expect(verdictOf(flaky, { failOnFlaky: true })).toEqual({
      verdict: 'FAIL',
      why: ['failed by --fail-on-flaky: 1 flaky'],
    });
  });

  it('fails for a teardown that failed under a case that passed', () => {
    const left = aCase('a.flow', {
      teardown: { ok: false, failed: ['teardown line 2, step 1: x'] },
    });
    expect(verdictOf([left])).toEqual({ verdict: 'FAIL', why: ['1 teardown failed'] });
  });

  it('fails for a measured file the gate calls slower, and not for one it could not decide', () => {
    const gate = (outcome: string) => ({ scenario: 'journey-flows-a', outcome, reasons: ['x'] });
    const slower = aCase('a.flow', { measured: gate('regression') });
    const undecided = aCase('b.flow', { measured: gate('inconclusive') });
    // a busy host kept it from running: the gate could not decide it, and the file did not fail
    const busy = aCase('c.flow', { outcome: 'not_run', measured: gate('inconclusive') });
    expect(verdictOf([slower, undecided, busy])).toEqual({
      verdict: 'FAIL',
      why: ['1 measured slower'],
    });
    expect(verdictOf([undecided, busy])).toEqual({ verdict: 'PASS', why: [] });
    // a file a device that would not open kept from running is still no pass
    expect(verdictOf([busy, aCase('d.flow', { outcome: 'not_run' })]).why).toEqual(['1 not run']);
  });

  it('fails for what a case could not clean up, whatever its own outcome', () => {
    const left = aCase('a.flow', {
      cleanup: { ok: false, failed: ['put back failed: dark_mode (was off): it reads on'] },
    });
    expect(verdictOf([left])).toEqual({ verdict: 'FAIL', why: ['1 cleanup failed'] });
  });

  it('passes where answers changed shape, as that warns and fails nothing', () => {
    const drift = ['GET api.example.com/v1/cart: response.total was number, now string'];
    expect(verdictOf([aCase('a.flow', { drift })])).toEqual({ verdict: 'PASS', why: [] });
    expect(verdictOf([failed('b.flow', { drift })]).why).toEqual(['1 failed']);
  });
});

describe('records merged', () => {
  const shard = (i: number, n: number, labels: string[]) =>
    aRecord(
      labels.map((l) => aCase(l)),
      { shard: { i, n } },
    );

  it('are one record of every case: shards on the same serial with different files', () => {
    const whole = mergeRecords([shard(1, 2, ['a.flow', 'c.flow']), shard(2, 2, ['b.flow'])]);
    expect(whole.cases.map((c) => c.label)).toEqual(['a.flow', 'c.flow', 'b.flow']);
    expect(whole.verdict).toBe('PASS');
    expect(whole.shard).toBeUndefined();
    expect(whole.devices).toHaveLength(1);
    expect(whole.contents.shots).toBe(2);
    expect(RunRecord.parse(whole)).toEqual(whole);
  });

  it("of a parallel run keep its lanes' devices and what its measured files' steps and gate said", () => {
    const lane = aRecord([aCase('a.flow')], {
      devices: [
        {
          serial: 'emulator-5554',
          name: 'Pixel 8',
          platform: 'android',
          os: 'Android 15',
          virtual: true,
          pool: true,
          lane: 1,
          conditions: {},
        },
      ],
    });
    const measured = aRecord([
      aCase('checkout.flow', {
        attempts: [{ n: 1, outcome: 'passed', ms: 1200, evidence: { shot: 'measured/x.png' } }],
        steps: [
          { n: 1, line: 1, step: 'launch', ms: 900 },
          { n: 2, line: 2, step: 'tap id=pay as=checkout.pay', ms: 300, id: 'checkout.pay' },
        ],
        measured: {
          scenario: 'journey-checkout',
          outcome: 'inconclusive',
          reasons: ['steps-changed in dev.app journey-checkout: ...'],
        },
      }),
    ]);
    const whole = RunRecord.parse(mergeRecords([lane, measured], { allowMixed: true }));
    expect(whole.devices[0]).toMatchObject({ pool: true, lane: 1 });
    const [, kept] = whole.cases;
    expect(kept?.steps?.[1]?.id).toBe('checkout.pay');
    expect(kept?.measured?.outcome).toBe('inconclusive');
    expect(kept?.measured?.reasons).toHaveLength(1);
  });

  it('fail when a part failed, and when a shard of the split is not among them', () => {
    const bad = aRecord([failed('b.flow')], { shard: { i: 2, n: 2 } });
    expect(mergeRecords([shard(1, 2, ['a.flow']), bad]).why).toEqual(['1 failed']);
    const short = mergeRecords([shard(1, 3, ['a.flow']), shard(3, 3, ['c.flow'])]);
    expect(short).toMatchObject({ verdict: 'FAIL', why: ['shard 2/3 did not run'] });
  });

  it('keep a shard that did not run when the merge is merged again, and take it once it is there', () => {
    // shard 2/3 never came: the first merge says so, and holds no shard of its own
    const first = mergeRecords([shard(1, 3, ['a.flow']), shard(3, 3, ['c.flow'])]);
    expect(first.shard).toBeUndefined();
    const again = mergeRecords([first, aRecord([aCase('d.flow')])]);
    expect(again).toMatchObject({ verdict: 'FAIL', why: ['shard 2/3 did not run'] });
    // the shard that did not run, merged in later, makes the split whole
    expect(mergeRecords([first, shard(2, 3, ['b.flow'])])).toMatchObject({
      verdict: 'PASS',
      why: [],
    });
    expect(() => mergeRecords([first, shard(1, 3, ['e.flow'])])).toThrow('shard 1/3');
  });

  it('keep what a part said beside its cases, as a lane that opened no device', () => {
    const lane = aRecord([aCase('a.flow')], {
      verdict: 'FAIL',
      why: ['emulator-5556 ran nothing: no device'],
    });
    expect(mergeRecords([lane, aRecord([aCase('b.flow')])])).toMatchObject({
      verdict: 'FAIL',
      why: ['emulator-5556 ran nothing: no device'],
    });
  });

  it('keep a part that failed by --fail-on-flaky failed', () => {
    const flaky = aRecord([aCase('a.flow', { outcome: 'flaky' })], {
      verdict: 'FAIL',
      why: ['failed by --fail-on-flaky: 1 flaky'],
    });
    expect(mergeRecords([flaky, aRecord([aCase('b.flow')])]).verdict).toBe('FAIL');
  });

  it('refuse the same file on the same device twice, a shard twice, and two splits', () => {
    const twice = () => mergeRecords([aRecord([aCase('a.flow')]), aRecord([aCase('a.flow')])]);
    expect(twice).toThrow(MergeError);
    expect(twice).toThrow('a.flow on emulator-5554');
    expect(() => mergeRecords([shard(1, 2, ['a.flow']), shard(1, 2, ['b.flow'])])).toThrow(
      'shard 1/2',
    );
    expect(() => mergeRecords([shard(1, 2, ['a.flow']), shard(2, 3, ['b.flow'])])).toThrow(
      'different splits',
    );
    expect(() => mergeRecords([])).toThrow(MergeError);
  });

  it('refuse two commits unless told they may be mixed', () => {
    const other = aRecord([aCase('b.flow')], {
      repo: { commit: 'b'.repeat(40), dirty: false },
    });
    const parts = [aRecord([aCase('a.flow')]), other];
    expect(() => mergeRecords(parts)).toThrow('different commits');
    expect(mergeRecords(parts, { allowMixed: true }).cases).toHaveLength(2);
  });
});

describe('a record as JUnit', () => {
  const r = aRecord(
    [
      aCase('a.flow', { out: '1. launch: 5 ms' }),
      failed('b.flow'),
      aCase('c.flow', { teardown: { ok: false, failed: ['teardown line 2, step 1: left'] } }),
      aCase('d.flow', {
        cleanup: { ok: false, failed: ['put back failed: dark_mode (was off): it reads on'] },
      }),
      aCase('e.flow', { outcome: 'not_run', attempts: [], why: 'd.flow was not cleaned up after' }),
    ],
    { shard: { i: 2, n: 4 } },
  );
  const xml = junitXml(
    suitesOf(r, (under) => `out/${under}`),
    'shard 2/4',
  );

  it('fails a shard that did not run as a case of its own', () => {
    const merged = mergeRecords([aRecord([aCase('a.flow')], { shard: { i: 1, n: 2 } })]);
    const shards = junitXml(suitesOf(merged, (under) => under));
    expect(shards).toContain('<testsuite name="shards" tests="1" failures="1"');
    expect(shards).toContain('<testcase name="shard 2/2 did not run"');
  });

  it('names the shard, the device, the commit and the command that runs a case again', () => {
    expect(xml).toContain('<testsuites name="shard 2/4" tests="7" failures="4"');
    expect(xml).toContain('<property name="appdyno.device" value="emulator-5554"/>');
    expect(xml).toContain(`<property name="appdyno.commit" value="${'a'.repeat(40)}"/>`);
    expect(xml).toContain('<property name="appdyno.shard" value="2/4"/>');
    expect(xml).toContain(
      '<property name="appdyno.rerun" value="appdyno test flows/b.flow --device emulator-5554"/>',
    );
  });

  it("attaches a failure's files in both forms, the picture first, each line its own", () => {
    expect(xml).toContain(
      '<property name="attachment" value="out/emulator-5554/b.flow/screen.png"/>',
    );
    expect(xml).toContain(
      '<system-out>[[ATTACHMENT|out/emulator-5554/b.flow/screen.png]]\n[[ATTACHMENT|out/emulator-5554/b.flow/tree.json]]</system-out>',
    );
    expect(xml.indexOf('<properties>')).toBeLessThan(xml.indexOf('<failure '));
  });

  it('keeps a teardown or a cleanup that failed a case of its own, and a passed case as it was', () => {
    expect(xml).toContain('<testcase name="c.flow (teardown)"');
    expect(xml).toContain('<testcase name="d.flow (cleanup)"');
    expect(xml).toContain(
      '<failure message="put back failed: dark_mode (was off): it reads on">put back failed: dark_mode (was off): it reads on</failure>',
    );
    expect(xml).toContain('<system-out>1. launch: 5 ms</system-out>');
    // a run that skipped nothing reads as it did before a case could be skipped
    expect(xml).not.toContain('skipped');
  });

  it('fails a file that did not run, with why', () => {
    expect(xml).toContain('<failure message="not run: d.flow was not cleaned up after">');
  });

  it("says where answers changed shape in the case's output, and fails or skips nothing for it", () => {
    const line = 'GET api.example.com/v1/cart: response.total was number, now string';
    const shaped = aRecord([
      aCase('a.flow', { out: '1. launch: 5 ms', drift: [line] }),
      aCase('b.flow', { drift: [line] }),
    ]);
    const out = junitXml(suitesOf(shaped, (under) => under));
    expect(out).toContain('<testsuite name="emulator-5554" tests="2" failures="0"');
    expect(out).toContain(`<system-out>1. launch: 5 ms\ndrift: ${line}</system-out>`);
    expect(out).toContain(`<system-out>drift: ${line}</system-out>`);
    expect(out).not.toContain('skipped');
  });
});

describe('a measured run as JUnit', () => {
  const gate = (
    outcome: string,
    reasons: string[],
    more: { goes?: number; remeasured?: string } = {},
  ) => ({ scenario: 'journey-flows-a', outcome, reasons, ...more });
  const slower = aCase('slower.flow', {
    measured: gate(
      'regression',
      [
        'regression journey.total_ms in dev.app journey-flows-a: +40 ms',
        'over-budget journey.02_tap.ms in dev.app journey-flows-a: 900 (800)',
      ],
      { goes: 2, remeasured: 'measured again once in 52 s: regression, on 2 goes pooled' },
    ),
  });
  const noisy = aCase('noisy.flow', {
    measured: gate(
      'inconclusive',
      ['noisy journey.total_ms in dev.app journey-flows-a: measure again'],
      { goes: 2, remeasured: 'measured again once in 40 s: still noisy' },
    ),
  });
  const changed = aCase('changed.flow', {
    measured: gate('inconclusive', [
      'steps-changed in dev.app journey-flows-a: the flow’s steps changed since its baseline (step 3 inserted)',
    ]),
  });
  const passed = aCase('passed.flow', { measured: gate('pass', []) });
  const twice = aCase('twice.flow', {
    measured: gate('pass', [], {
      goes: 2,
      remeasured: 'measured again once in 40 s: pass, on 2 goes pooled',
    }),
  });
  const busyReason = 'host busy, pid 7 (appdyno test) runs functional files: nothing was measured';
  const busy = aCase('busy.flow', {
    outcome: 'not_run',
    measured: gate('inconclusive', [busyReason]),
    attempts: [
      {
        n: 1,
        outcome: 'failed',
        ms: 0,
        failure: { message: `inconclusive: ${busyReason}`, detail: `inconclusive: ${busyReason}` },
        evidence: {},
      },
    ],
  });
  const record = aRecord([slower, noisy, changed, passed, twice, busy], {
    verdict: 'FAIL',
    why: ['1 measured slower'],
  });
  const suites = suitesOf(record, (under) => under);
  const xml = junitXml(suites);
  const caseOf = (name: string) => {
    const c = suites[0]?.cases.find((x) => x.name === name);
    if (!c) throw new Error(`no case ${name}`);
    return c;
  };

  it("fails a case of the gate's own where it calls a file slower, its reason and what measuring again did the message", () => {
    expect(caseOf('slower.flow').failure).toBeUndefined();
    expect(caseOf('slower.flow (measure)').failure).toEqual({
      message:
        'regression journey.total_ms in dev.app journey-flows-a: +40 ms; measured again once in 52 s: regression, on 2 goes pooled',
      detail: [...(slower.measured?.reasons ?? []), slower.measured?.remeasured].join('\n'),
    });
    expect(xml).toContain('<testsuites tests="9" failures="1" errors="0" skipped="3"');
  });

  it('skips a case of its own, inconclusive, where the gate could not decide: noisy, measured again, or steps changed', () => {
    expect(caseOf('noisy.flow (measure)').skipped).toBe(
      'inconclusive: noisy journey.total_ms in dev.app journey-flows-a: measure again; measured again once in 40 s: still noisy',
    );
    expect(xml).toContain(
      '<skipped message="inconclusive: steps-changed in dev.app journey-flows-a: the flow’s steps changed since its baseline (step 3 inserted)"/>',
    );
    for (const name of ['noisy.flow', 'changed.flow']) expect(caseOf(name).skipped).toBeUndefined();
  });

  it('adds no case for a gate that passed, on one go or on more, whose file says it', () => {
    const names = suites[0]?.cases.map((c) => c.name);
    expect(names).not.toContain('passed.flow (measure)');
    expect(names).not.toContain('twice.flow (measure)');
  });

  it('skips the file a busy host kept from being measured, with the inconclusive line, and fails nothing for it', () => {
    expect(caseOf('busy.flow')).toMatchObject({ skipped: `inconclusive: ${busyReason}` });
    expect(caseOf('busy.flow').failure).toBeUndefined();
    expect(caseOf('busy.flow').retried).toBeUndefined();
    expect(suites[0]?.cases.map((c) => c.name)).not.toContain('busy.flow (measure)');
    expect(xml).toContain(`<skipped message="inconclusive: ${busyReason}"/>`);
    expect(xml).toContain('flakes="0" skipped="3"');
  });

  it('says the same once merged with another part', () => {
    const other = aRecord([{ ...noisy, device: 'emulator-5556' }]);
    const merged = suitesOf(mergeRecords([aRecord([slower, busy]), other]), (u) => u);
    expect(
      merged.flatMap((s) => s.cases).map((c) => [c.name, !!c.failure, c.skipped !== undefined]),
    ).toEqual([
      ['slower.flow', false, false],
      ['slower.flow (measure)', true, false],
      ['busy.flow', false, true],
      ['noisy.flow', false, false],
      ['noisy.flow (measure)', false, true],
    ]);
  });
});

describe("a run's timings", () => {
  it("are each file's middle time over its devices, a case that did not run aside", () => {
    const on = (device: string, ms: number) => ({ device, ms });
    const r = aRecord([
      aCase('a.flow', on('one', 1000)),
      aCase('a.flow', on('two', 3001)),
      failed('b.flow', on('one', 400)),
      aCase('b.flow', { ...on('two', 0), outcome: 'not_run' }),
      aCase('c.flow', { ...on('one', 0), outcome: 'not_run' }),
    ]);
    expect(timingsOf(r)).toEqual({ 'a.flow': 2001, 'b.flow': 400 });
  });
});
