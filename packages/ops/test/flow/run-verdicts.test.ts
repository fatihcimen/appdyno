import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cameTo, mergeRecords, verdictOf, type RunCase, type RunRecord } from '@appdyno/flows';
import { describe, expect, it } from 'vitest';
import { testExit } from '../../src/index.js';
import { writeRun } from '../../src/flow/test-record.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

const gate = (outcome: 'regression' | 'inconclusive') => ({
  measured: { scenario: 'journey-cart', outcome, reasons: ['launch: too few samples'] },
});
const of = (cases: RunCase[], o: Parameters<typeof verdictOf>[1] = {}) =>
  aRecord(cases, { ...verdictOf(cases, o), left: o.left ?? [] });
const shard = (i: number, n: number, cases: RunCase[]) =>
  aRecord(cases, { shard: { i, n }, left: [], split: ['a.flow', 'b.flow'] });
const flaky = aCase('b.flow', { outcome: 'flaky' });
const short = mergeRecords([shard(1, 2, [aCase('a.flow')])]);

/** What a run came to, its word, and its exit with no policy and under `--inconclusive fail` and `pass`. */
type Row = [RunRecord, string, string, number, number, number];
const ROWS: Record<string, Row> = {
  'every file passed': [of([aCase('a.flow')]), 'All passed', 'PASS', 0, 0, 0],
  'a file passed on a retry': [of([flaky]), 'Some passed only on a retry', 'PASS', 0, 0, 0],
  'a flaky file refused': [
    of([aCase('a.flow'), flaky], { failOnFlaky: true }),
    'Some passed only on a retry',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'a file failed': [of([failed('a.flow')]), 'Some failed', 'FAIL', 1, 1, 1],
  'a teardown failed': [
    of([aCase('a.flow', { teardown: { ok: false, failed: ['left'] } })]),
    'Some failed',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'a file did not run': [
    of([aCase('a.flow', { outcome: 'not_run', attempts: [], why: 'no device' })]),
    'Run incomplete',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'a run stopped before a file': [
    of([aCase('a.flow')], { left: ['b.flow on S'] }),
    'Run incomplete',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'a shard did not run': [short, 'Run incomplete', 'FAIL', 1, 1, 1],
  'a shard did not run, merged again': [
    mergeRecords([short, aRecord([aCase('c.flow')])]),
    'Run incomplete',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'a lane opened no device': [
    of([aCase('a.flow')], { also: ['S2 opened no device: none'] }),
    'Run incomplete',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'only measured slower': [
    of([aCase('a.flow', gate('regression'))]),
    'Measured slower',
    'FAIL',
    ...[1, 1, 1],
  ] as Row,
  'the gate could not decide': [
    of([aCase('a.flow', gate('inconclusive'))]),
    'Measurement inconclusive',
    'INCONCLUSIVE',
    ...[3, 1, 0],
  ] as Row,
  'a shard of an earlier version cannot say it ended': [
    mergeRecords([
      { ...shard(1, 2, [aCase('a.flow')]), left: undefined, split: undefined },
      shard(2, 2, [aCase('b.flow')]),
    ]),
    'Passed, but may be incomplete',
    'PASS, but may be incomplete',
    ...[0, 0, 0],
  ] as Row,
  'no file fell to the shard': [
    aRecord([], { shard: { i: 3, n: 3 }, left: [] }),
    'No file to run',
    'PASS',
    ...[0, 0, 0],
  ] as Row,
};

describe("a run's verdict", () => {
  it.each(Object.entries(ROWS))('is one in every report where %s', (_, row) => {
    const [record, came, word, ...exits] = row;
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-verdicts-'));
    writeRun(dir, record);
    const read = (name: string) => readFileSync(join(dir, name), 'utf8');
    expect(cameTo(record)).toBe(came);
    expect(read('verdict.txt')).toMatch(new RegExp(`^${word}: `));
    expect(read('pr.md')).toContain(`## appdyno test: ${word}\n`);
    const page = read('index.html');
    expect(page).toContain(`<title>appdyno test ${word}</title>`);
    expect(page).toMatch(new RegExp(`<p class="verdict[^"]*">${word}</p>`));
    // why it failed, or may not be whole, stands right under the verdict, before any count
    if (word !== 'PASS' && word !== 'INCONCLUSIVE')
      expect(page).toMatch(/<p class="verdict[^>]*>[^<]+<\/p>\n<p class="(?:bad|flaky)">/);
    const xml = read('junit.xml');
    expect(xml.includes('<failure '), 'JUnit fails where the verdict does').toBe(word === 'FAIL');
    expect(xml.includes('<skipped ')).toBe(word === 'INCONCLUSIVE');
    expect([testExit(record), testExit(record, 'fail'), testExit(record, 'pass')]).toEqual(exits);
  });
});
