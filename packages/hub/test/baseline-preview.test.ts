import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_POLICY } from '@appdyno/ops';
import type { A11yScan } from '@appdyno/protocol';
import { afterEach, expect, it } from 'vitest';
import { baselinePreview, type Audit } from '../src/inspect-audit.js';

const folder = mkdtempSync(join(tmpdir(), 'appdyno-preview-'));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const known = (id: string, o: Record<string, unknown> = {}) => ({
  id,
  platform: 'android',
  app: 'dev.app',
  standard: 'wcag22-aa',
  rule: 'text-contrast',
  criteria: ['1.4.3'],
  anchor: `#${id}`,
  ...o,
});

/** The check shown, judged against `file`: what it says is new, and what of the file is fixed. */
const shown = (file: string, baseline?: Partial<NonNullable<A11yScan['baseline']>>, why?: string) =>
  ({
    all: true,
    scan: {
      platform: 'android',
      app: { id: 'dev.app' },
      standard: 'wcag22-aa',
      issues: [{ id: 'new1' }, { id: 'new2' }],
      ...(baseline && { baseline: { new: [], fixed: [], ...baseline } }),
    },
    baseline: { file, ...(why && { why }) },
  }) as unknown as Audit;

it("says what Update Baseline would put in and take out of the app's file, by the check shown, before it writes", () => {
  const file = join(folder, 'a11y-baseline.json');
  // the file's fixed one of this app and standard is taken out; one of the same id for another app stays
  const findings = [known('fix1'), known('fix1', { app: 'other.app' }), known('kno1')];
  writeFileSync(file, JSON.stringify({ version: 1, findings }));
  const o = { policy: DEFAULT_POLICY };
  expect(baselinePreview(o, shown(file, { new: ['new2'], fixed: ['fix1'] }))).toEqual({
    ok: true,
    file,
    added: ['new2'],
    removed: [{ id: 'fix1', rule: 'text-contrast', criteria: ['1.4.3'], anchor: '#fix1' }],
  });
  // a file not there yet takes in each finding shown
  const none = join(folder, 'none.json');
  expect(baselinePreview(o, shown(none, undefined, `no accessibility baseline ${none}`))).toEqual({
    ok: true,
    file: none,
    added: ['new1', 'new2'],
    removed: [],
  });
  // one that cannot be read says why, and nothing checked yet says so
  expect(baselinePreview(o, shown(file, undefined, `${file}: not JSON`))).toEqual({
    ok: false,
    text: `${file}: not JSON`,
  });
  expect(baselinePreview(o, undefined)).toEqual({
    ok: false,
    text: 'Nothing checked yet to write',
  });
});
