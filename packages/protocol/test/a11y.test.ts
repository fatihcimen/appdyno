import { describe, expect, it } from 'vitest';
import { A11yScan, A11yFinding, Observed, STANDARDS } from '../src/a11y.js';
import { AuditIssue } from '../src/audit.js';

const contrast = {
  kind: 'contrast',
  ratio: 4.49995,
  fg: '#6D6D6D',
  bg: '#EFEFEF',
  colours: 'pixels',
  profile: 'Display P3',
} as const;

const finding = {
  type: 'contrast',
  rule: 'text-contrast',
  message: '4.4999:1 #6D6D6D on #EFEFEF',
  id: '7kq2',
  outcome: 'failed',
  confidence: 'likely',
  class: 'wcag',
  criteria: ['1.4.3'],
  measured: { ...contrast, need: 4.5, textSize: 'bounded' },
  source: 'appdyno',
};

describe('a finding', () => {
  it('keeps a measured value as it was measured', () => {
    expect(A11yFinding.parse(finding).measured).toMatchObject({ ratio: 4.49995 });
  });

  it('is failed or for a person: a pass is never said of an element', () => {
    expect(A11yFinding.safeParse({ ...finding, outcome: 'passed' }).success).toBe(false);
  });

  it('needs what its rule decided of a contrast, which an observation does not have yet', () => {
    expect(A11yFinding.safeParse({ ...finding, measured: contrast }).success).toBe(false);
    expect(Observed.parse(contrast)).toEqual(contrast);
  });
});

describe('an observation', () => {
  const issue = { type: 'contrast', rule: 'android.textContrast', message: 'm' };

  it('is an audit issue with what was measured', () => {
    const seen = {
      ...issue,
      measured: contrast,
      key: { kind: 'id', value: 'app:id/faint' },
      source: 'appdyno',
    };
    expect(AuditIssue.parse(seen)).toEqual(seen);
  });

  it('is still an issue as an agent of before 1.5 sends one', () => {
    expect(AuditIssue.parse(issue)).toEqual(issue);
  });

  it('has no measure of a kind no rule reads', () => {
    expect(AuditIssue.safeParse({ ...issue, measured: { kind: 'colour' } }).success).toBe(false);
  });
});

describe('a scan', () => {
  const scan = {
    standard: 'wcag22-aa',
    platform: 'android',
    device: { serial: 'emulator-5554', os: '16', virtual: true },
    at: '2026-11-29T00:00:00.000Z',
    settings: { text_size: '1.0' },
    issues: [finding],
    rules: [
      {
        rule: 'text-contrast',
        version: 1,
        ran: true,
        targets: 3,
        failed: 1,
        cantTell: 0,
        passed: 2,
        inapplicable: 0,
        notMeasured: 0,
      },
    ],
    criteria: [{ sc: '1.4.3', outcome: 'failed' }],
    tested: ['1.4.3'],
    untested: ['1.2.1'],
    notMeasured: [{ why: 'cut', count: 1 }],
    compared: { at: '2026-11-28T00:00:00.000Z', otherScreen: true },
    truncated: false,
    elapsedMs: 120,
  };

  it('holds its findings, its counts and what it did not test', () => {
    expect(A11yScan.parse(scan)).toEqual(scan);
  });

  it('is against a standard this release counts, and no other', () => {
    for (const standard of STANDARDS)
      expect(A11yScan.safeParse({ ...scan, standard }).success).toBe(true);
    expect(A11yScan.safeParse({ ...scan, standard: 'wcag30' }).success).toBe(false);
  });
});
