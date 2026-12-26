import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { importMaestro, type MaestroImport } from '../src/index.js';

afterEach(() => vi.unstubAllEnvs());

it('makes flows of a folder of Maestro YAML from code, where the program names it, with no device', () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-from-maestro-'));
  vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
  const at = join(dir, '.maestro');
  mkdirSync(at);
  const yaml = (says: string) => `appId: dev.app\n---\n- tapOn: ${says}\n- evalScript: \${1}\n`;
  writeFileSync(join(at, 'a.yaml'), yaml('Go'));
  const shown: MaestroImport = importMaestro({ file: at });
  expect(shown).toMatchObject({
    flows: [{ from: join(at, 'a.yaml'), to: join(at, 'a.flow'), steps: 2 }],
    notes: [{ file: join(at, 'a.yaml'), line: 4, command: 'evalScript', kind: 'none' }],
    counts: { same: 1, differs: 0, none: 1 },
    refused: [],
  });
  const to = join(dir, 'flows');
  const [made] = importMaestro({ file: at, to }).flows;
  expect(readFileSync(join(to, 'a.flow'), 'utf8')).toBe(made?.text);
  expect(made?.text).toBe(shown.flows[0]?.text);
  expect(() => importMaestro({ file: at, to })).toThrow('exists');
  expect(importMaestro({ file: at, to, overwrite: true }).flows).toHaveLength(1);
  // a listed secret is in no flow, and its refusal does not say it
  writeFileSync(join(at, 'b.yaml'), yaml('hunter2'));
  expect(() => importMaestro({ file: at, secrets: ['hunter2'] })).toThrow(/SECRET_1(?!.*hunter2)/s);
});
