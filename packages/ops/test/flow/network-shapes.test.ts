import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { flowFiles } from '../../src/index.js';
import { shapePaths } from '../../src/network-body.js';
import { driftOf } from '../../src/flow/test-shapes.js';
import { probeSetup } from './fake-probe.js';
import { ANYWHERE, callerOf, flowsFor } from './harness.js';

describe('the paths of some JSON answers', () => {
  it("are each place with every kind found there, a list's elements as one, and no value", () => {
    const answers = [
      { total: 12.5, items: [{ id: 7, name: 'Boot' }, { id: 8 }], next: null, 'first name': 'Ada' },
      { total: null, items: [] },
    ];
    expect(shapePaths(answers, 'response')).toEqual({
      response: 'object',
      'response.total': 'null | number',
      'response.items': 'array',
      'response.items[]': 'object',
      'response.items[].id': 'number',
      'response.items[].name': 'absent | string',
      'response.next': 'absent | null',
      'response["first name"]': 'absent | string',
    });
  });

  it('take a map keyed by ids as one place, and say no id', () => {
    const shape = shapePaths(
      [
        {
          byId: {
            '1042': { name: 'Ada' },
            '7f3c9a1e-0b2d-4c5e-8f6a-1b2c3d4e5f60': { name: 'Grace', admin: true },
          },
        },
        { byId: {} },
      ],
      'response',
    );
    expect(shape).toEqual({
      response: 'object',
      'response.byId': 'object',
      'response.byId.{id}': 'object',
      'response.byId.{id}.name': 'string',
      'response.byId.{id}.admin': 'absent | boolean',
    });
    expect(JSON.stringify(shape)).not.toMatch(/1042|7f3c|Ada|Grace/);
  });
});

describe('where answers changed shape', () => {
  const CART = 'GET api.test/v1/cart';
  const base = {
    [CART]: {
      response: 'object',
      'response.total': 'number',
      'response.coupon': 'absent | string',
      'response.items': 'array',
      'response.items[]': 'object',
      'response.items[].price': 'number',
      'response.owner': 'object',
      'response.owner.name': 'string',
    },
  };
  const now = (...answers: unknown[]) => ({ [CART]: shapePaths(answers, 'response') });

  it('is a type changed or a field gone, each once, and no new field or kind the baseline knows', () => {
    expect(driftOf(base, now({ total: '12.50', items: [{ price: 3 }], extra: 1 }))).toEqual([
      `${CART}: response.total was number, now string`,
      `${CART}: response.owner was object, now absent`,
    ]);
    const unnamed = now({ total: 1, items: [], owner: { name: null }, coupon: 'X' });
    expect(driftOf(base, unnamed)).toEqual([`${CART}: response.owner.name was string, now null`]);
  });

  it('says nothing of what the go did not see: under a list that came empty or a null, an endpoint not called', () => {
    expect(driftOf(base, now({ total: 1, items: [], owner: { name: 'x' } }))).toEqual([]);
    expect(driftOf(base, now({ total: 1, items: [], owner: null }))).toEqual([
      `${CART}: response.owner was object, now null`,
    ]);
    expect(driftOf(base, { 'GET api.test/v1/other': { response: 'array' } })).toEqual([]);
  });

  it('says 10 places, and counts the rest', () => {
    const wide = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`response.f${i}`, 'number'] as const),
    );
    const lines = driftOf({ [CART]: { response: 'object', ...wide } }, now({}));
    expect(lines).toHaveLength(11);
    expect(lines.at(-1)).toBe('2 more paths differ');
  });
});

describe("a test run's network baseline", () => {
  const at = probeSetup();
  const { context } = at.helpers;
  const ENDPOINT = 'GET api.test/v1/carts/{id}?session';
  const CART: NetworkEntry = {
    at: '2026-01-01T00:00:01.000Z',
    method: 'GET',
    url: 'https://api.test/v1/carts/1042?session=s3cr3t',
    status: 200,
    ms: 40,
  };
  const BASE = JSON.stringify({
    version: 1,
    flows: {
      'flows/a.flow': {
        [ENDPOINT]: {
          response: 'object',
          'response.total': 'number',
          'response.owner': 'object',
          'response.owner.name': 'string',
        },
      },
    },
  });
  const answered = (body: unknown): NetworkDetail => ({
    requestHeaders: {},
    responseHeaders: {},
    responseBody: JSON.stringify(body),
  });
  const baseline = () => join(at.dir, '.appdyno', 'network-baseline.json');
  /** The project keeps the file: the flow's folder is under the one that holds `.appdyno`. */
  const keep = (text = '{"version": 1}\n') => {
    mkdirSync(join(at.dir, '.appdyno'), { recursive: true });
    writeFileSync(baseline(), text);
  };
  const kept = () =>
    (JSON.parse(readFileSync(baseline(), 'utf8')) as { flows: Record<string, unknown> }).flows;
  /** A run of the project's flows, as `appdyno test` is: its end stops the capture its mock step started. */
  const testRun = async (updateBaselines = false) => {
    const ctx = context([], { updateBaselines });
    const lines: string[] = [];
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    return { r, lines, artifacts };
  };

  it('writes the shapes of the JSON answers the server gave a go that passed, by endpoint and with no value', async () => {
    keep();
    at.flowFile('mock api.test/v1/other status=204');
    at.probe.entries = [
      CART,
      { ...CART, url: 'https://api.test/v1/carts/2077?session=t0k3n' },
      { ...CART, url: 'https://cdn.test/a.png' },
      { ...CART, how: 'mocked' },
      { ...CART, status: 500 },
    ];
    at.probe.details = {
      0: answered({ total: 12.5, owner: { name: 'Ada' }, items: [{ price: 3 }] }),
      1: answered({ total: 7, owner: { name: 'Grace' }, items: [] }),
      2: answered({ picture: true }),
      3: answered({ total: 'mocked' }),
      4: answered({ error: 'down' }),
    };
    const { r, lines } = await testRun(true);
    expect(r.passed).toBe(true);
    // the file asks the capture the mock step starts to keep bodies
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
    expect(kept()).toEqual({
      'flows/a.flow': {
        [ENDPOINT]: {
          response: 'object',
          'response.items': 'array',
          'response.items[]': 'object',
          'response.items[].price': 'number',
          'response.owner': 'object',
          'response.owner.name': 'string',
          'response.total': 'number',
        },
      },
    });
    const text = readFileSync(baseline(), 'utf8');
    expect(text).not.toMatch(/1042|2077|s3cr3t|t0k3n|Ada|Grace|12\.5|picture|mocked|down/);
    expect(lines).toContain('  .appdyno/network-baseline.json: 1 endpoint of flows/a.flow written');
    // the same go again changes no byte
    await testRun(true);
    expect(readFileSync(baseline(), 'utf8')).toBe(text);
  });

  it('warns where an answer changed shape, in the output, verdict.txt, the page, pr.md and JUnit, and passes', async () => {
    keep(BASE);
    at.flowFile('mock api.test/v1/other status=204');
    at.probe.entries = [CART];
    at.probe.details = { 0: answered({ total: '12.50' }) };
    const { r, lines, artifacts } = await testRun();
    expect(r.passed).toBe(true);
    const total = `${ENDPOINT}: response.total was number, now string`;
    const owner = `${ENDPOINT}: response.owner was object, now absent`;
    expect(r.record.verdict).toBe('PASS');
    expect(r.record.cases[0]?.drift).toEqual([total, owner]);
    const said = [`DRIFT emulator-5580 a.flow: ${total}`, `DRIFT emulator-5580 a.flow: ${owner}`];
    expect(lines.filter((l) => l.startsWith('DRIFT'))).toEqual(said);
    const read = (name: string) => readFileSync(join(artifacts, name), 'utf8');
    expect(read('verdict.txt')).toContain(`\n${said.join('\n')}\n`);
    expect(read('pr.md')).toContain(`- DRIFT emulator-5580 a.flow: ${total}\n`);
    expect(read('index.html')).toContain('<span class="flaky">drift</span>');
    expect(read('j.xml')).toContain(`drift: ${total}\ndrift: ${owner}</system-out>`);
    expect(read('j.xml')).toContain('failures="0"');
  });

  it('keeps every kind a field held, so that one sometimes null warns once', async () => {
    keep();
    at.flowFile('mock api.test/v1/other status=204');
    at.probe.entries = [CART];
    at.probe.details = { 0: answered({ coupon: 'SPRING' }) };
    await testRun(true);
    at.probe.details = { 0: answered({ coupon: null }) };
    expect((await testRun()).r.record.cases[0]?.drift).toEqual([
      `${ENDPOINT}: response.coupon was string, now null`,
    ]);
    await testRun(true);
    expect(kept()).toEqual({
      'flows/a.flow': { [ENDPOINT]: { response: 'object', 'response.coupon': 'null | string' } },
    });
    at.probe.details = { 0: answered({ coupon: 'AUTUMN' }) };
    expect((await testRun()).r.record.cases[0]?.drift).toBeUndefined();
  });

  it('writes nothing of a go that failed', async () => {
    keep();
    at.flowFile('mock api.test/v1/other status=204\nassert id=none timeoutMs=300');
    at.probe.entries = [CART];
    at.probe.details = { 0: answered({ total: 1 }) };
    expect((await testRun(true)).r.passed).toBe(false);
    expect(readFileSync(baseline(), 'utf8')).toBe('{"version": 1}\n');
  });

  it('asks for no body and writes nothing where the project keeps no such file', async () => {
    at.flowFile('mock api.test/v1/other status=204');
    at.probe.entries = [CART];
    at.probe.details = { 0: answered({ total: 1 }) };
    const { r } = await testRun(true);
    expect(r.passed).toBe(true);
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: false }]);
    expect(r.record.cases[0]?.drift).toBeUndefined();
    expect(existsSync(baseline())).toBe(false);
  });

  it('reads no body of a capture that keeps none, as one a flow with no mock step finds running', async () => {
    keep(BASE);
    await callerOf(context())('capture_network', { action: 'start', via: 'probe', bodies: false });
    // the request comes while the flow runs
    at.probe.read = ((first) => () => {
      const entries = first ? [] : [{ ...CART, id: 0 }];
      first = false;
      return Promise.resolve({ entries });
    })(true);
    at.probe.details = { 0: answered({ total: '12.50' }) };
    at.flowFile('launch');
    const { r } = await testRun();
    expect(r.passed).toBe(true);
    expect(r.record.cases[0]?.drift).toBeUndefined();
  });

  it('fails each file where the file is no baseline, saying what it holds', async () => {
    keep('{"version": 2}');
    at.flowFile('mock api.test/v1/other status=204');
    const { r, lines } = await testRun();
    expect(r.passed).toBe(false);
    const out = lines.join('\n');
    expect(out).toContain('network-baseline.json: ✖ version 1 is what this appdyno reads');
    expect(out).toContain('hint: it holds {"version": 1, "flows": {');
    expect(at.probe.started).toEqual([]);
  });
});
