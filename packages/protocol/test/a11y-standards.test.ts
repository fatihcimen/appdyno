import { describe, expect, it } from 'vitest';
import { BEYOND, CRITERIA, type CriterionRow } from '../src/a11y-standards.js';

const rows: readonly CriterionRow[] = CRITERIA;
const row = (sc: string) => rows.find((r) => r.sc === sc);
const scs = (list: readonly CriterionRow[]) => list.map((r) => r.sc);
const aa = rows.filter((r) => r.level !== 'AAA');
const inVersion = (v: '2.0' | '2.1' | '2.2') => aa.filter((r) => r.in[v]);

describe('the standards table', () => {
  it('holds every WCAG 2.2 criterion once, by level', () => {
    expect(rows).toHaveLength(87);
    expect(new Set(scs(rows)).size).toBe(87);
    const level = (l: string) => rows.filter((r) => r.level === l).length;
    // 4.1.1, which 2.2 removed, is one of the 32
    expect([level('A'), level('AA'), level('AAA')]).toEqual([32, 24, 31]);
  });

  it('says which version holds a criterion as its history does', () => {
    for (const r of rows)
      expect([r.sc, r.in]).toEqual([
        r.sc,
        { '2.0': r.since === '2.0', '2.1': r.since !== '2.2', '2.2': r.removed === undefined },
      ]);
    expect(scs(rows.filter((r) => r.removed))).toEqual(['4.1.1']);
    expect(scs(rows.filter((r) => r.since === '2.2' && r.level !== 'AAA'))).toEqual([
      '2.4.11',
      '2.5.7',
      '2.5.8',
      '3.2.6',
      '3.3.7',
      '3.3.8',
    ]);
  });

  it('counts what each standard counts', () => {
    expect(inVersion('2.0')).toHaveLength(38);
    expect(inVersion('2.1')).toHaveLength(50);
    expect(inVersion('2.2')).toHaveLength(55);
    expect(rows.filter((r) => r.in['2.2'])).toHaveLength(86);
    // EN 301 549: the WCAG version it builds on, less the clauses it leaves empty
    const voids = (v: 'v321' | 'v411', of: readonly CriterionRow[]) =>
      scs(of.filter((r) => r.en301549[v] === 'void'));
    expect(voids('v321', inVersion('2.1'))).toEqual([
      '2.4.1',
      '2.4.2',
      '2.4.5',
      '3.1.2',
      '3.2.3',
      '3.2.4',
    ]);
    expect(voids('v411', inVersion('2.2'))).toEqual(['2.4.1', '2.4.5', '3.1.2', '3.2.3', '3.2.6']);
    expect(scs(rows.filter((r) => r.section508 === 'exempt'))).toEqual([
      '2.4.1',
      '2.4.5',
      '3.2.3',
      '3.2.4',
    ]);
    expect(rows.filter((r) => r.section508 === 'E207.2')).toHaveLength(34);
    expect(scs(rows.filter((r) => r.section508 !== null))).toEqual(scs(inVersion('2.0')));
    expect(scs(rows.filter((r) => r.adaTitleII))).toEqual(scs(inVersion('2.1')));
  });

  it('gives every clause of EN 301 549 to a criterion of its version alone, and none to AAA', () => {
    for (const r of rows) {
      const { v321, v411 } = r.en301549;
      const clause = [r.sc, v321, v411];
      if (r.level === 'AAA') expect(clause).toEqual([r.sc, v321 && 'void', v411 && 'void']);
      else {
        expect([r.sc, v321 !== null, v411 !== null]).toEqual([r.sc, r.in['2.1'], true]);
        // a clause is the criterion's number under chapter 11, with V3.2.1's part for open functionality after it
        for (const c of [v321, v411])
          if (c && c !== 'void') expect(c.startsWith(`11.${r.sc}`), clause.join(' ')).toBe(true);
      }
    }
  });

  it('has the clauses the standards print', () => {
    const clauses = (sc: string) => [row(sc)?.en301549.v321, row(sc)?.en301549.v411];
    expect(clauses('1.4.3')).toEqual(['11.1.4.3', '11.1.4.3']);
    expect(clauses('1.1.1')).toEqual(['11.1.1.1.1', '11.1.1.1']);
    expect(clauses('2.5.8')).toEqual([null, '11.2.5.8']);
    expect(clauses('2.4.2')).toEqual(['void', '11.2.4.2']);
    expect(clauses('3.2.4')).toEqual(['void', '11.3.2.4']);
    expect(clauses('4.1.1')).toEqual(['11.4.1.1.1', 'void']);
    expect(clauses('3.2.6')).toEqual([null, 'void']);
  });

  it('names a rule in kebab case, the platform audit’s after its own prefix', () => {
    const rules = [...rows, ...BEYOND].flatMap((r) => r.checks.map((c) => c.rule));
    expect(rules.length).toBeGreaterThan(50);
    expect(rules.filter((r) => !/^([a-z0-9]+(-[a-z0-9]+)*|apple:[a-zA-Z]+)$/.test(r))).toEqual([]);
  });

  it('holds the clauses beyond WCAG that a finding can cite', () => {
    expect(BEYOND.map((b) => b.id)).toEqual([
      'EN 11.5.2.3',
      'EN 11.5.2.5',
      'EN 11.5.2.7',
      'EN 11.5.2.8',
      'EN 11.5.2.11',
      'EN 11.5.2.15',
      'EN 11.6.2',
      'EN 11.7',
      'EN 5.10',
    ]);
    // the one clause V4.1.1 turned from a requirement into a recommendation
    expect(BEYOND.filter((b) => b.v321 !== b.v411 && b.v321 === 'shall').map((b) => b.id)).toEqual([
      'EN 11.5.2.3',
    ]);
  });
});
