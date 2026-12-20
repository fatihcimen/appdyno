import { describe, expect, it } from 'vitest';
import { faultLines, RunRecord, suitesOf, verdictText, type FaultCase } from '../src/index.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

describe("the sweep's table", () => {
  const row = (fault: FaultCase, shot?: string) => ({
    device: 'emulator-5554',
    label: `list.flow@${fault.kind} ${fault.endpoint}`,
    fault,
    attempts: [{ evidence: shot ? { shot } : {} }],
  });
  it('lines up a row each go, a broken one in capitals with its picture, and is none with no go', () => {
    const lines = faultLines([
      { device: 'emulator-5554', label: 'list.flow', attempts: [] },
      row(
        { endpoint: 'GET api.test/promo', kind: '500', rule: 'r', outcome: 'crash', step: 3 },
        'emulator-5554/list/failure.png',
      ),
      row({
        endpoint: 'GET api.test/v1/items',
        kind: 'offline',
        rule: 'r',
        outcome: 'handled',
        step: 4,
        shows: 'Try again',
      }),
    ]);
    expect(lines).toEqual([
      'faults: 2 goes on 1 file, 1 broken',
      '  list.flow  GET api.test/promo     500      CRASH at step 3, emulator-5554/list/failure.png',
      '  list.flow  GET api.test/v1/items  offline  handled at step 4: Try again',
    ]);
    expect(faultLines([])).toEqual([]);
    // a go that fails nothing though its screen said nothing is counted apart from one that showed its failure
    expect(
      faultLines([
        row({ endpoint: 'GET a/b', kind: '500', rule: 'r', outcome: 'no error shown', step: 2 }),
        row({ endpoint: 'GET a/b', kind: 'offline', rule: 'r', outcome: 'held' }),
      ])[0],
    ).toBe('faults: 2 goes on 1 file, 0 broken, 1 with no error shown');
  });
});

describe("a fault's case", () => {
  const crash: FaultCase = {
    endpoint: 'GET api.test/promo',
    kind: 'offline',
    rule: '"api.test/promo" method=GET fail=offline',
    outcome: 'crash',
    step: 7,
  };
  const r = aRecord([
    aCase('list.flow'),
    failed('list.flow@offline GET api.test/promo', { fault: crash }),
    aCase('list.flow@500 GET api.test/items', {
      fault: { ...crash, endpoint: 'GET api.test/items', kind: '500', outcome: 'handled' },
    }),
  ]);

  it('is kept in the record, a JUnit case each, failed where broken', () => {
    expect(RunRecord.parse(r).cases[1]?.fault).toEqual(crash);
    const [suite] = suitesOf(r, (p) => p);
    expect(suite?.cases.map((c) => [c.name, c.failure !== undefined])).toEqual([
      ['list.flow', false],
      ['list.flow@offline GET api.test/promo', true],
      ['list.flow@500 GET api.test/items', false],
    ]);
  });

  it("puts the sweep's table in the verdict, after the run's line", () => {
    const text = verdictText(r, (p) => p);
    expect(text).toContain('faults: 2 goes on 1 file, 1 broken\n');
    expect(text).toMatch(
      / GET api\.test\/promo +offline +CRASH at step 7, emulator-5554\/list\.flow@offline GET api\.test\/promo\/screen\.png\n/,
    );
  });
});
