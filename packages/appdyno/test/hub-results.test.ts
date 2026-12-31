import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { noteRun } from '@appdyno/ops';
import { addToBaseline, recordsOf, saveBaseline, saveRun } from '@appdyno/perf';
import { aCase, aRecord } from '@appdyno/testing/run-records.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openPath } from '../../hub/src/path-state.js';
import { policyOf } from '../src/serve.js';
import { hubServices } from '../src/hub-services.js';

describe("the results the hub's Tests page asks for", () => {
  let home: string;
  let services: ReturnType<typeof hubServices>;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'appdyno-results-'));
    vi.stubEnv('APPDYNO_STATE_DIR', join(home, 'state'));
    services = hubServices({
      home,
      env: {},
      mcpCommand: [process.execPath, 'x', 'mcp'],
      policy: policyOf({}, {}),
      doctor: () => Promise.resolve([]),
      measurements: join(home, 'measurements'),
      perf: join(home, 'perf'),
    });
  });
  afterEach(async () => {
    await services.end();
    rmSync(home, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  const ask = async (more = {}) => {
    const told: Record<string, unknown>[] = [];
    await services.act({ do: 'results', ...more }, (said) => told.push(said));
    expect(told).toHaveLength(1);
    return told[0]?.results;
  };

  it('are none on a Mac where nothing was done yet, and an empty field asks for nothing', async () => {
    expect(await ask({ app: '', device: '', folder: '', by: '' })).toEqual({ rows: [] });
  });

  it('count the flows of a folder as a command run from the window would find it', async () => {
    const folder = join(home, 'flows');
    mkdirSync(folder);
    writeFileSync(join(folder, 'a.flow'), '');
    for (const given of [folder, 'flows'])
      expect(await ask({ folder: given })).toEqual({ rows: [], flows: { folder, count: 1 } });
  });

  it('hold the runs, the measures and how far a comparison is', async () => {
    const folder = join(home, 'run');
    mkdirSync(folder);
    const text = JSON.stringify(aRecord([aCase('checkout.flow')]));
    writeFileSync(join(folder, 'run.json'), text);
    noteRun(folder, text);
    let base: Parameters<typeof addToBaseline>[1];
    for (const day of ['01', '02', '03']) {
      const device = { serial: 'S', platform: 'ios' as const, model: 'M', os: '26', virtual: true };
      const made = recordsOf(
        {
          ...{ run: `r${day}`, app: 'dev.shop', scenario: 'scroll', source: '', raw: '', tool: '' },
          ...{ device, build: 'release', load: { host: [1], hostCpus: 10 } },
          at: `2026-11-${day}T10:00:00.000Z`,
        },
        [{ kind: 'frames.jank_percent', unit: 'percent', samples: [4, 4, 5, 4, 4] }],
      );
      await saveRun(join(home, 'measurements'), made);
      const deviceClass = made[0]?.deviceClass ?? '';
      base = addToBaseline({ app: 'dev.shop', scenario: 'scroll', deviceClass }, base, made);
    }
    if (base) await saveBaseline(join(home, 'perf'), base);
    expect(await ask({ app: 'dev.shop', device: 'S', by: 'scroll' })).toMatchObject({
      rows: [
        { kind: 'run', name: 'checkout', device: 'Pixel 8' },
        { kind: 'measure', app: 'dev.shop', measure: 'scroll', verdict: 'same' },
      ],
      compared: { app: 'dev.shop', measure: 'scroll', stands: 'measured', runs: 3 },
    });
  });

  /** What a command run from the window is told of where the baselines are. */
  const perfOf = async (more: Record<string, unknown>) => {
    await services.end();
    services = hubServices({
      home,
      env: {},
      mcpCommand: [process.execPath, 'x', 'mcp'],
      self: [process.execPath, '-e', 'console.log(process.env.APPDYNO_PERF_DIR)'],
      policy: policyOf({}, {}),
      doctor: () => Promise.resolve([]),
      measurements: join(home, 'measurements'),
      perf: join(home, 'perf'),
    });
    let said = '';
    await new Promise<void>((done) => {
      void services.act({ do: 'run', name: 'why', app: 'dev.shop', ...more }, ({ run }) => {
        const { text, code } = run as { text?: string; code?: number };
        said += text ?? '';
        if (code !== undefined) done();
      });
    });
    return said.trim();
  };

  it('are of the baselines a command run from the window is held to, an open goal its own', async () => {
    expect(await perfOf({ device: 'S' })).toBe(join(home, 'perf'));
    await openPath('S', { path: 'check_slowdown', dir: home, perf: join(home, 'project') });
    expect(await perfOf({ device: 'S' })).toBe(join(home, 'project'));
    expect(await perfOf({ device: 'T' })).toBe(join(home, 'perf'));
    expect(await perfOf({})).toBe(join(home, 'perf'));
  });
});
