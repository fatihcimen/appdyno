import type { RunAudit, RunFinding } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { ANNOTATIONS_MOST, escapeData, escapeProperty, githubAnnotations } from '../src/index.js';
import { aCase, aRecord, failed } from '@appdyno/testing/run-records.js';

const asIs = (file: string) => file;

const finding = (id: string, over: Partial<RunFinding> = {}): RunFinding => ({
  id,
  type: 'contrast',
  rule: 'text-contrast',
  message: '1.673:1 #C8C8C8 on #FFFFFF',
  label: 'Pay',
  outcome: 'failed',
  confidence: 'certain',
  class: 'wcag',
  criteria: ['1.4.3'],
  ...over,
});

const audit = (line: number, issues: RunFinding[]): RunAudit => ({
  line,
  screen: 'c0ffee12',
  ms: 40,
  gate: 'certain',
  standard: 'wcag22-aa',
  issues,
});

describe("GitHub's workflow commands", () => {
  it('escapes a message as GitHub reads it: the percent sign first, then a line end of either kind', () => {
    expect(escapeData('50% of\r\nthe: rows, all')).toBe('50%25 of%0D%0Athe: rows, all');
    // the percent sign of an escape is not escaped again
    expect(escapeData('%0A\n')).toBe('%250A%0A');
  });

  it('escapes a property as a message, and the colon and comma that part one property from the next', () => {
    expect(escapeProperty('a,b: 50%\r\nc')).toBe('a%2Cb%3A 50%25%0D%0Ac');
    expect(escapeProperty('flows/a b.flow')).toBe('flows/a b.flow');
  });

  it('prints an error at each step that failed and a warning at the audit step of each finding its gate counted', () => {
    const lines = githubAnnotations(
      aRecord([
        failed('login.flow'),
        aCase('pay.flow', {
          a11y: [
            audit(7, [
              finding('k3f9'),
              finding('m2x1', { confidence: 'likely' }),
              finding('p8q7', { outcome: 'cantTell', confidence: 'needs-human' }),
            ]),
          ],
        }),
      ]),
      asIs,
    );
    expect(lines).toEqual([
      '::error file=flows/login.flow,line=14,title=appdyno%3A login.flow failed on Pixel 8::line 14, step 6: no element matches {"text":"Continue"}',
      '::warning file=flows/pay.flow,line=7,title=appdyno accessibility%3A text-contrast::1.673:1 #C8C8C8 on #FFFFFF "Pay" (WCAG 1.4.3; certain; id k3f9)',
    ]);
  });

  it('keeps a command on one line whatever a failure or a label says, and a path with a comma one property', () => {
    const bad = failed('a,b.flow');
    const f = bad.attempts[0]?.failure;
    if (f) f.message = '100% wrong::error file=x::\rnext';
    const lines = githubAnnotations(
      aRecord([
        bad,
        aCase('pay.flow', { a11y: [audit(7, [finding('k3f9', { label: 'Pay\nnow' })])] }),
      ]),
      asIs,
    );
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).not.toMatch(/[\r\n]/);
    expect(lines[0]).toBe(
      '::error file=flows/a%2Cb.flow,line=14,title=appdyno%3A a%2Cb.flow failed on Pixel 8::100%25 wrong::error file=x::%0Dnext',
    );
    // a label is written as JSON, whose line end is two characters
    expect(lines[1]).toContain('"Pay\\nnow"');
  });

  it('has no line for a failure before any step, and none at all for a run with nothing to say', () => {
    const none = failed('b.flow');
    const f = none.attempts[0]?.failure;
    if (f) delete f.line;
    expect(githubAnnotations(aRecord([none]), asIs)[0]).toMatch(
      /^::error file=flows\/b\.flow,title=/,
    );
    expect(githubAnnotations(aRecord([aCase('a.flow')]), asIs)).toEqual([]);
  });

  it('prints the first 50, the failed steps before the findings, and one notice of how many more', () => {
    const issues = Array.from({ length: 60 }, (_, k) => finding(`f${String(k).padStart(3, '0')}`));
    const r = aRecord([
      aCase('pay.flow', { a11y: [audit(7, issues)] }),
      failed('a.flow'),
      failed('b.flow'),
    ]);
    const lines = githubAnnotations(r, asIs);
    expect(ANNOTATIONS_MOST).toBe(50);
    expect(lines).toHaveLength(51);
    expect(lines.filter((l) => l.startsWith('::error '))).toHaveLength(2);
    expect(lines.slice(0, 2).every((l) => l.startsWith('::error '))).toBe(true);
    expect(lines.filter((l) => l.startsWith('::warning '))).toHaveLength(48);
    expect(lines.at(-1)).toBe(
      "::notice title=appdyno::12 more annotations are not shown here: the run's verdict and a11y.json have every one",
    );
    // at the cap exactly, none is left to say
    expect(githubAnnotations(r, asIs, 62)).toHaveLength(62);
    expect(githubAnnotations(r, asIs, 61).at(-1)).toContain('1 more annotation is not shown');
  });
});
