import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { flowFiles } from '../../src/index.js';
import { checkTest } from '../../src/flow/test-run.js';
import { scenariosOf } from '../../src/flow/test-plan.js';
import { probeSetup } from './fake-probe.js';
import { ANYWHERE, callerOf, flowsFor } from './harness.js';

describe("a scenario's rules", () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  /** A scenario's file in `appdyno-network/`, where `--scenarios` finds it by its name. */
  const scenario = (name: string, ...lines: string[]) => {
    mkdirSync(join(at.dir, 'appdyno-network'), { recursive: true });
    const file = join(at.dir, 'appdyno-network', `${name}.rules`);
    writeFileSync(file, `${lines.join('\n')}\n`);
    return file;
  };
  const statuses = (c = at.probe.told) => c?.rules.map((r) => r.status ?? r.fail) ?? [];

  it('are its lines, a comment and a blank passed over, a file it answers with found beside it', async () => {
    const file = scenario(
      'offline',
      '# the catalog is down',
      '',
      'api.test/v1/items fail=offline',
      'api.test/v1/me status=503 body=@me.json',
    );
    writeFileSync(join(at.dir, 'appdyno-network', 'me.json'), '{"name":"Ada"}');
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    const made = await call('capture_network', { action: 'mock', from: 'offline.rules' });
    expect(made.data.added).toEqual([
      '"api.test/v1/items" fail=offline',
      `"api.test/v1/me" status=503 body=@${join(at.dir, 'appdyno-network', 'me.json')}`,
    ]);
    expect(made.text).toContain(`2 rules from ${file}`);
    scenario('broken', 'api.test/v1/items fail=offline', 'api.test/v1/me fail=sometimes');
    const wrong = await refusal(call('capture_network', { action: 'mock', from: 'broken.rules' }));
    expect(wrong.message).toMatch(
      new RegExp(`^${join(at.dir, 'appdyno-network', 'broken.rules')}:2: `),
    );
  });

  it('run each file once in each scenario, a case and a JUnit case each, its own rules first', async () => {
    scenario('down', 'api.test/v1/items status=500');
    scenario('slow', 'api.test/v1/items status=200 delayMs=2000');
    at.flowFile('mock api.test/v1/own status=204');
    const ctx = context();
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      scenarios: ['down', 'slow'],
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    expect(r.passed).toBe(true);
    expect(r.record.cases.map((c) => c.label)).toEqual(['a.flow@down', 'a.flow@slow']);
    const junit = readFileSync(join(artifacts, 'j.xml'), 'utf8');
    expect(junit.match(/<testcase name="a\.flow@(down|slow)"/g)).toHaveLength(2);
    // each go: its scenario's rule, then the file's own before it
    const set = at.probe.controls.filter((c) => c.rules.length === 2).map((c) => statuses(c));
    expect(set).toEqual([
      [204, 500],
      [204, 200],
    ]);
    expect(statuses()).toEqual([]);
    expect(r.record.cases[0]?.rerun).toContain(
      `--scenarios ${join(at.dir, 'appdyno-network', 'down.rules')}`,
    );
  });

  it("switch in a file at its own mock from=, the scenario's rules there taken out and the rest kept", async () => {
    scenario('down', 'api.test/v1/items status=500');
    scenario('teapot', 'api.test/v1/items status=418');
    at.flowFile('mock api.test/v1/own status=204\nmock from=teapot.rules');
    const ctx = context();
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      scenarios: ['down'],
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    expect(r.passed).toBe(true);
    expect(at.probe.controls.map((c) => statuses(c))).toEqual([
      [500],
      [204, 500],
      [204],
      [204, 418],
      [],
    ]);
  });

  it('are refused where one is missing, named twice, or with a recording or a measure', () => {
    expect(() => scenariosOf(['nowhere'])).toThrow(
      'no scenario nowhere: appdyno-network/nowhere.rules',
    );
    scenario('down', 'api.test/v1/items status=500');
    expect(() => scenariosOf(['down', join(at.dir, 'appdyno-network', 'down.rules')])).toThrow(
      '--scenarios names down twice',
    );
    expect(() => scenariosOf(['x.har'])).toThrow('a scenario is a .rules file');
    expect(() => checkTest({ devices: [], scenarios: ['down'], network: 'replay' })).toThrow(
      "--scenarios runs each file on a scenario's rules: it goes without --replay-network",
    );
    expect(() => checkTest({ devices: [], scenarios: ['down'], iterations: 3 })).toThrow(
      'it goes without --measure',
    );
  });
});
