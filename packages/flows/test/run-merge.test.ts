import { describe, expect, it } from 'vitest';
import {
  cameTo,
  junitXml,
  mergeRecords,
  prBody,
  RunRecord,
  suitesOf,
  verdictOf,
  verdictText,
  type RunCase,
} from '../src/index.js';
import { aCase, aRecord } from '@appdyno/testing/run-records.js';

const ALL = ['a.flow', 'b.flow', 'c.flow', 'd.flow'];
const app = (build: string) => ({ id: 'dev.app', version: '1.0', build });

/** Shard `i` of two over `ALL`, of the files it ran and those it had left. */
const part = (i: number, ran: string[], over: Partial<RunRecord> = {}) =>
  aRecord(
    ran.map((l) => aCase(l)),
    { shard: { i, n: 2 }, split: ALL, left: [], ...over },
  );
const whole = (under: string) => under;

describe('a split merged', () => {
  it('passes where every file of it ran, and says nothing more', () => {
    const r = mergeRecords([part(1, ['a.flow', 'c.flow']), part(2, ['b.flow', 'd.flow'])]);
    expect(r).toMatchObject({ verdict: 'PASS', why: [], left: [], split: ALL });
    expect(r.notes).toBeUndefined();
    expect(RunRecord.parse(r)).toEqual(r);
  });

  it('fails where a shard stopped before a file of its own, and names it in each report', () => {
    const left = ['c.flow on emulator-5554'];
    const short = part(1, ['a.flow'], { left, ...verdictOf([], { left }) });
    expect(short.why).toEqual(['stopped before c.flow on emulator-5554']);
    const r = mergeRecords([short, part(2, ['b.flow', 'd.flow'])]);
    const why = 'shard 1/2 stopped before c.flow on emulator-5554';
    expect(r).toMatchObject({ verdict: 'FAIL', why: [why], left });
    expect(verdictText(r, whole)).toContain(`because: ${why}\n`);
    expect(prBody(r)).toContain(`Because: ${why}.`);
    expect(junitXml(suitesOf(r, whole))).toContain(`<failure message="${why}">`);
    expect(cameTo(r)).toBe('Run incomplete');
  });

  it('keeps what a shard left when merged again, until a run of it is there', () => {
    const left = ['c.flow on emulator-5554'];
    const first = mergeRecords([part(1, ['a.flow'], { left }), part(2, ['b.flow', 'd.flow'])]);
    const again = mergeRecords([first, aRecord([aCase('e.flow')])]);
    expect(again).toMatchObject({ verdict: 'FAIL', left });
    expect(again.why).toHaveLength(1);
    expect(mergeRecords([first, aRecord([aCase('c.flow')], { left: [] })])).toMatchObject({
      verdict: 'PASS',
      why: [],
      left: [],
    });
  });

  it('names the first of many files left, and says how many more', () => {
    const left = ['a', 'b', 'c', 'd', 'e'].map((l) => `${l}.flow on S`);
    expect(verdictOf([], { left }).why).toEqual(['stopped before a.flow on S and 4 more']);
  });

  it('fails where no shard took a file of the split, as two jobs split by two timings', () => {
    const r = mergeRecords([part(1, ['a.flow', 'c.flow']), part(2, ['b.flow'])]);
    expect(r).toMatchObject({ verdict: 'FAIL', why: ['no shard ran d.flow'] });
    // a shard that is not there yet has its files: the split is looked at once it is whole
    const one = mergeRecords([part(1, ['a.flow', 'c.flow'])]);
    expect(one.why).toEqual(['shard 2/2 did not run']);
    expect(mergeRecords([one, part(2, ['b.flow', 'd.flow'])]).verdict).toBe('PASS');
    expect(mergeRecords([one, part(2, ['b.flow'])]).why).toEqual(['no shard ran d.flow']);
  });

  it('refuses shards of two selections, or says so where they may be mixed', () => {
    const parts = [part(1, ['a.flow', 'c.flow']), part(2, ['b.flow'], { split: ALL.slice(0, 3) })];
    expect(() => mergeRecords(parts)).toThrow(
      'the shards are of different selections of files (d.flow is not in each): --allow-mixed',
    );
    const r = mergeRecords(parts, { allowMixed: true });
    expect(r.verdict).toBe('PASS');
    expect(r.notes).toEqual([
      'the shards are of different selections of files: d.flow is not in each',
    ]);
  });

  it('says whose end an earlier version did not keep, and passes it as it did', () => {
    const old = aRecord([aCase('a.flow'), aCase('c.flow')], {
      shard: { i: 1, n: 2 },
      tool: { version: '1.6.0' },
    });
    const r = mergeRecords([old, part(2, ['b.flow', 'd.flow'])]);
    const note =
      'shard 1/2 may have files that did not run: recorded by an earlier version, which does not say';
    expect(r).toMatchObject({ verdict: 'PASS', notes: [note] });
    expect(r.left).toBeUndefined();
    for (const said of [verdictText(r, whole), prBody(r)]) expect(said).toContain(note);
    expect(cameTo(r)).toBe('Passed, but may be incomplete');
    // the first line alone says so, as a job's log may show no more, and the note stands before the rest
    expect(verdictText(r, whole).split('\n').slice(0, 2)).toEqual([
      'PASS, but may be incomplete: 4 passed, 0 flaky, 0 failed on 1 device in 6m12s',
      `NOTE ${note}`,
    ]);
    expect(prBody(r)).toMatch(/^## appdyno test: PASS, but may be incomplete\n/);
    expect(mergeRecords([r, aRecord([aCase('e.flow')])]).notes).toEqual([note]);
    const both = mergeRecords([
      old,
      part(2, ['b.flow', 'd.flow'], { left: undefined, split: undefined }),
    ]);
    expect(both.notes).toEqual([note.replace('1/2', '1/2 and 2/2')]);
    // the other shard's split still tells of a file the old one did not come to
    const short = { ...old, cases: old.cases.slice(0, 1) };
    expect(mergeRecords([short, part(2, ['b.flow', 'd.flow'])])).toMatchObject({
      verdict: 'FAIL',
      why: ['no shard ran c.flow'],
    });
  });

  it('says where an app is not one build, and nothing where two platforms have a build each', () => {
    const on = (label: string, build: string, over: Partial<RunCase> = {}) =>
      aCase(label, { app: app(build), ...over });
    const r = mergeRecords([
      part(1, [], { cases: [on('a.flow', '41'), on('c.flow', '41')] }),
      part(2, [], { cases: [on('b.flow', '42'), on('d.flow', '42')] }),
    ]);
    expect(r).toMatchObject({
      verdict: 'PASS',
      notes: ['dev.app is not one build on android: 1.0 (41) and 1.0 (42)'],
    });
    const ios = aRecord([on('b.flow', '7', { device: 'SIM' })], {
      devices: aRecord([]).devices.map((d) => ({ ...d, serial: 'SIM', platform: 'ios' })),
    });
    expect(mergeRecords([aRecord([on('a.flow', '41')]), ios]).notes).toBeUndefined();
  });
});
