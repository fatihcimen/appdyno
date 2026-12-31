import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunRecord } from '@appdyno/ops';
import { aCase, aRecord } from '@appdyno/testing/run-records.js';
import { afterAll, describe, expect, it } from 'vitest';
import { failuresOf } from '../src/run-failures.js';

const root = mkdtempSync(join(tmpdir(), 'appdyno-run-failures-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

type Case = RunRecord['cases'][number];
type Failure = NonNullable<Case['attempts'][number]['failure']>;

let runs = 0;
/** The folder of a run of `cases`, as `test` leaves it. */
function runOf(...cases: Case[]) {
  const folder = join(root, `run ${++runs}`);
  mkdirSync(folder);
  writeFileSync(join(folder, 'run.json'), JSON.stringify(aRecord(cases)));
  return folder;
}

const go = (failure: Omit<Failure, 'detail'>, n = 1): Case['attempts'][number] => ({
  n,
  outcome: 'failed',
  ms: 900,
  failure: { detail: failure.message, ...failure },
  evidence: {},
});
const fell = (label: string, failure: Omit<Failure, 'detail'>, over: Partial<Case> = {}) =>
  aCase(label, { outcome: 'failed', attempts: [go(failure)], ...over });

const PAY = {
  message: 'line 6, step 4: no element matches {"text":"Pay"}; nearest: @e3 button "Paid"',
  line: 6,
  n: 4,
  step: 'tap text="Pay"',
  code: 'NOT_FOUND',
};

/** Each failure of a run as a person reads it, the values in their places. */
const saidOf = (folder: string) =>
  failuresOf(folder).map(({ name, says: [row, ...values], step, setup }) => {
    const words = values.reduce((said, v) => said.replace('%@', v), row);
    return `${name}: ${words}${step ? `, ${setup ? 'setup ' : ''}step ${step}` : ''}`;
  });

describe("a failed run's tests, for the page it was started on", () => {
  it('says each by its name, why it failed with what the step looked for, and its step', () => {
    const folder = runOf(aCase('login.flow'), fell('checkout.flow', PAY));
    expect(failuresOf(folder)).toEqual([
      {
        run: '20261116T101500Z-ab12',
        case: 1,
        name: 'checkout',
        says: ['“%@” is not on the screen', 'Pay'],
        step: 4,
        device: 'emulator-5554',
      },
    ]);
  });

  it('says what a wait, a check and a step with no target came to', () => {
    const folder = runOf(
      fell('wait.flow', {
        message: 'line 3, step 1: {"text":"Paid"} not shown after 4500 ms; nearest: @e1',
        n: 1,
        step: 'wait_for text="Paid" timeoutMs=4500',
        code: 'TIMEOUT',
      }),
      fell('check.flow', {
        message: 'line 9, step 7: {"text":"Total"} is not on the screen',
        n: 7,
        step: 'assert text="Total"',
        code: 'CHECK_FAILED',
      }),
      fell('type.flow', {
        message: 'line 4, step 2: dev.app is not running',
        n: 2,
        step: 'type "hi"',
        code: 'APP_NOT_RUNNING',
      }),
    );
    expect(saidOf(folder)).toEqual([
      'wait: “Paid” did not show in 4.5 s, step 1',
      'check: “Total” did not show, step 7',
      'type: The app closed, step 2',
    ]);
  });

  it("says its last go's failure, and what no code names by the run's own first words", () => {
    const later = { message: 'my shop.flow line 8, step 5: the sum is wrong; nearest: @e2', n: 5 };
    const folder = runOf(
      aCase('cart.flow', { outcome: 'failed', attempts: [go(PAY), go(later, 2)] }),
      aCase('flaky.flow', { outcome: 'flaky', attempts: [go(PAY)] }),
    );
    expect(saidOf(folder)).toEqual(['cart: the sum is wrong, step 5']);
  });

  it('says a step of a setup file as one, and one kept from its first step with no step', () => {
    const folder = runOf(
      fell('a.flow', { ...PAY, n: 2, phase: 'setup', file: '/f/_in.flow' }),
      fell('b.flow', { message: 'the phone is locked', code: 'DEVICE_LOCKED' }),
    );
    expect(saidOf(folder)).toEqual([
      'a: “Pay” is not on the screen, setup step 2',
      'b: The device is locked',
    ]);
  });

  it('says three at most, those that failed before those that did not run', () => {
    const folder = runOf(
      aCase('z.flow', { outcome: 'not_run', attempts: [], why: 'the one before left it changed' }),
      ...['a', 'b'].map((name) => fell(`${name}.flow`, PAY)),
      aCase('y.flow', { outcome: 'not_run', attempts: [], why: 'the one before left it changed' }),
    );
    expect(saidOf(folder)).toEqual([
      'a: “Pay” is not on the screen, step 4',
      'b: “Pay” is not on the screen, step 4',
      'z: Not run',
    ]);
  });

  it('names the device where one test failed on several', () => {
    const folder = runOf(
      fell('a.flow', PAY),
      fell('a.flow', PAY, { device: 'SIM-A' }),
      fell('b.flow', PAY),
    );
    expect(failuresOf(folder).map((f) => f.name)).toEqual(['a, Pixel 8', 'a, SIM-A', 'b']);
  });

  it('says none of a folder that holds no run, or whose run was cut short', () => {
    expect(failuresOf(join(root, 'nowhere'))).toEqual([]);
    const folder = runOf(fell('a.flow', PAY));
    writeFileSync(join(folder, 'run.json'), '{"schema": 1, "ca');
    expect(failuresOf(folder)).toEqual([]);
  });
});
