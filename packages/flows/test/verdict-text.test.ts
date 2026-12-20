import { describe, expect, it } from 'vitest';
import {
  driftLines,
  factsOf,
  holdsLines,
  prBody,
  took,
  verdictLine,
  verdictText,
  verdictWord,
} from '../src/index.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

const under = (path: string) => `appdyno-artifacts/${path}`;

describe('verdict.txt', () => {
  it('opens with the verdict and the counts, in one form', () => {
    const r = aRecord([aCase('a.flow'), aCase('b.flow', { outcome: 'flaky' })]);
    expect(verdictLine(r)).toBe('PASS: 1 passed, 1 flaky, 0 failed on 1 device in 6m12s');
    expect(verdictLine({ ...r, shard: { i: 2, n: 4 } })).toMatch(/ in 6m12s, shard 2\/4$/);
    expect(took(42_400)).toBe('42s');
  });

  it('has a line for each case to look at: what failed, its picture, and how to run it again', () => {
    const r = aRecord([aCase('a.flow'), failed('login.flow', { needs: ['PASSWORD'] })], {
      why: ['1 failed'],
    });
    expect(verdictText(r, under).split('\n')).toEqual([
      'FAIL: 1 passed, 0 flaky, 1 failed on 1 device in 6m12s',
      'because: 1 failed',
      'FAIL emulator-5554 login.flow line 14, step 6: no element matches {"text":"Continue"} | appdyno-artifacts/emulator-5554/login.flow/screen.png | rerun: appdyno test flows/login.flow --device emulator-5554 (set PASSWORD in the environment or an env file)',
      '',
    ]);
  });

  it('names a flaky case and a teardown that failed, and no case that passed clean', () => {
    const flaky = failed('b.flow', { outcome: 'flaky' });
    const left = aCase('c.flow', { teardown: { ok: false, failed: ['teardown line 2: left'] } });
    const text = verdictText(aRecord([aCase('a.flow'), flaky, left]), under);
    expect(text).toContain('FLAKY emulator-5554 b.flow line 14, step 6');
    expect(text).toContain('TEARDOWN FAILED emulator-5554 c.flow teardown line 2: left');
    expect(text).not.toContain('a.flow');
  });

  it('names a cleanup that failed beside the case’s own outcome, and a file not run with why', () => {
    const left = 'put back failed: dark_mode (was off): it reads on';
    const text = verdictText(
      aRecord([
        aCase('a.flow', { cleanup: { ok: false, failed: [left] } }),
        failed('b.flow', { cleanup: { ok: false, failed: [left] } }),
        aCase('c.flow', {
          outcome: 'not_run',
          attempts: [],
          why: 'a.flow was not cleaned up after',
        }),
      ]),
      under,
    );
    expect(text).toContain(`CLEANUP FAILED emulator-5554 a.flow ${left} |`);
    expect(text).toContain(
      `FAIL emulator-5554 b.flow line 14, step 6: no element matches {"text":"Continue"}; ${left} |`,
    );
    expect(text).toContain('NOT RUN emulator-5554 c.flow a.flow was not cleaned up after |');
  });

  it('stops at 30 cases, and says how many more the page has', () => {
    const many = Array.from({ length: 42 }, (_, i) => failed(`f${i}.flow`));
    const lines = verdictText(aRecord(many), under).trimEnd().split('\n');
    expect(lines).toHaveLength(32);
    expect(lines.at(-1)).toBe('and 12 more: see appdyno-artifacts/index.html');
  });
});

describe('a measured run', () => {
  const gate = (outcome: string, reason: string) => ({
    scenario: 'journey-flows-a',
    outcome,
    reasons: [reason],
  });
  const undecided = aCase('a.flow', {
    measured: gate(
      'inconclusive',
      'noisy journey.total_ms in dev.app journey-flows-a: measure again',
    ),
  });
  const busy = aCase('b.flow', {
    outcome: 'not_run',
    measured: gate('inconclusive', 'host busy, pid 7 (appdyno) measures: nothing was measured'),
    attempts: [
      {
        n: 1,
        outcome: 'failed',
        ms: 0,
        failure: {
          message: 'inconclusive: host busy, pid 7 (appdyno) measures: nothing was measured',
          detail: '',
        },
        evidence: {},
      },
    ],
  });

  it('opens INCONCLUSIVE where it failed nothing and the gate could not decide a file, with why', () => {
    const r = aRecord([undecided, busy]);
    expect(verdictWord(r)).toBe('INCONCLUSIVE');
    expect(verdictText(r, under).split('\n')).toEqual([
      'INCONCLUSIVE: 1 passed, 0 flaky, 0 failed, 1 not run on 1 device in 6m12s',
      'INCONCLUSIVE emulator-5554 a.flow: noisy journey.total_ms in dev.app journey-flows-a: measure again',
      'NOT RUN emulator-5554 b.flow inconclusive: host busy, pid 7 (appdyno) measures: nothing was measured | rerun: appdyno test flows/b.flow --device emulator-5554',
      '',
    ]);
    expect(prBody(r)).toContain('## appdyno test: INCONCLUSIVE');
  });

  it('opens FAIL where the gate calls a file slower, which is the reason', () => {
    const slower = aCase('c.flow', {
      measured: gate(
        'regression',
        'regression journey.total_ms in dev.app journey-flows-c: +40 ms',
      ),
    });
    const r = aRecord([undecided, slower], { verdict: 'FAIL', why: ['1 measured slower'] });
    expect(verdictWord(r)).toBe('FAIL');
    const text = verdictText(r, under);
    expect(text).toContain('because: 1 measured slower\n');
    expect(text).toContain(
      'REGRESSION emulator-5554 c.flow: regression journey.total_ms in dev.app journey-flows-c: +40 ms',
    );
    expect(prBody(r)).toContain(
      '- REGRESSION emulator-5554 c.flow: regression journey.total_ms in dev.app journey-flows-c: +40 ms',
    );
  });

  it('says a pass that took more goes, and no pass on one', () => {
    const once = aCase('d.flow', { measured: { scenario: 'journey-flows-d', outcome: 'pass' } });
    const twice = aCase('e.flow', {
      measured: {
        scenario: 'journey-flows-e',
        outcome: 'pass',
        goes: 2,
        remeasured: 'measured again once in 40 s: pass, on 2 goes pooled',
      },
    });
    const r = aRecord([once, twice]);
    const line =
      'PASS emulator-5554 e.flow: journey-flows-e; measured again once in 40 s: pass, on 2 goes pooled';
    expect(verdictText(r, under).split('\n')).toEqual([
      'PASS: 2 passed, 0 flaky, 0 failed on 1 device in 6m12s',
      line,
      '',
    ]);
    expect(prBody(r)).toContain(`\n- ${line}\n`);
  });
});

describe('answers that changed shape', () => {
  const total = 'GET api.example.com/v1/cart: response.total was number, now string';
  const coupon = 'GET api.example.com/v1/cart: response.coupon was string, now absent';
  const r = aRecord([aCase('a.flow'), aCase('cart.flow', { drift: [total, coupon] })]);

  it('are a line each beside the verdict, which they leave a pass', () => {
    expect(verdictWord(r)).toBe('PASS');
    expect(driftLines(r)).toEqual([
      `DRIFT emulator-5554 cart.flow: ${total}`,
      `DRIFT emulator-5554 cart.flow: ${coupon}`,
    ]);
    expect(verdictText(r, under).split('\n')).toEqual([
      'PASS: 2 passed, 0 flaky, 0 failed on 1 device in 6m12s',
      `DRIFT emulator-5554 cart.flow: ${total}`,
      `DRIFT emulator-5554 cart.flow: ${coupon}`,
      '',
    ]);
  });

  it("are a pull request's list under its verdict line, and name no case to look at", () => {
    const body = prBody(r);
    expect(body).toContain(
      `in 6m12s\n\n- DRIFT emulator-5554 cart.flow: ${total}\n- DRIFT emulator-5554 cart.flow: ${coupon}\n`,
    );
    expect(body).not.toContain('To run each again');
  });
});

describe("a pull request's text", () => {
  const r = aRecord([aCase('a.flow'), failed('login|x.flow', { needs: ['PASSWORD'] })], {
    why: ['1 failed'],
  });
  const body = prBody(r);

  it('has the verdict, each case with a link inside the folder, and the commands', () => {
    expect(body).toContain('## appdyno test: FAIL');
    expect(body).toContain('[picture](emulator-5554/login|x.flow/screen.png)');
    expect(body).toContain('| FAIL | emulator-5554 | login\\|x.flow |');
    expect(body).toContain('```sh\nappdyno test flows/login|x.flow --device emulator-5554\n```');
    expect(body).toContain('set PASSWORD in the environment or an env file');
    expect(body).not.toMatch(/!\[/);
  });

  it('says what was tested and what the report holds', () => {
    expect(body).toContain('- commit: aaaaaaaaaaaa on main');
    expect(body).toContain('- device: Pixel 8 (emulator-5554), Android 15, virtual; dark_mode off');
    const [d] = r.devices;
    const lane = d && {
      ...r,
      devices: [{ ...d, lane: 2, memMb: { start: 2900, peak: 3174, end: 3000 } }],
    };
    expect(lane && prBody(lane)).toContain(
      '- device: Pixel 8 (emulator-5554), Android 15, virtual, memory 3.1 GB at the peak; dark_mode off',
    );
    expect(body).toContain('1 picture: painted over where');
    expect(body).toContain('2.0 MB. Listed secrets: 2.');
    const host = {
      os: 'darwin 25.6.0',
      arch: 'arm64',
      tools: { Xcode: '27.2 (27B52)', adb: '37.0.1' },
      load1: 2.5,
    };
    expect(factsOf(aRecord([], { host })).at(-1)).toBe(
      'appdyno 1.3.0 on darwin 25.6.0 arm64, Xcode 27.2 (27B52), adb 37.0.1, load 2.5',
    );
  });
});

describe('what a folder holds', () => {
  it('says first that a video is not painted, and only where there is one', () => {
    const { contents } = aRecord([]);
    expect(holdsLines(contents).join('\n')).not.toContain('video');
    const lines = holdsLines({ ...contents, videos: 2, without: ['logs'] });
    expect(lines[0]).toBe(
      '2 videos, NOT painted: anything shown on screen is in them, typed passwords included',
    );
    expect(lines).toContain('left out of this copy: logs');
  });
});
