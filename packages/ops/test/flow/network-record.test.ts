import { existsSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { flowFiles } from '../../src/index.js';
import { checkTest } from '../../src/flow/test-run.js';
import { probeSetup } from './fake-probe.js';
import { ANYWHERE, callerOf, flowsFor } from './harness.js';

const CART: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'POST',
  url: 'https://api.test/graphql',
  status: 200,
  ms: 40,
};
const OTHER = 'mock api.test/v1/other status=204';
/** A GraphQL operation's request, a credential in it, and its answer. */
const cart = (id: string, total: number): NetworkDetail => ({
  requestHeaders: { Authorization: 'Bearer s3cr3t' },
  requestBody: JSON.stringify({ operationName: 'Cart', variables: { id, password: 'hunter2' } }),
  responseHeaders: { 'content-type': 'application/json' },
  responseBody: JSON.stringify({ total }),
});

describe("a test run's network, recorded and replayed", () => {
  const at = probeSetup();
  const { context } = at.helpers;
  const har = () => join(at.dir, 'flows', 'a.har');
  /** A run of the project's flows, as `appdyno test` is: its end stops the capture the run started. */
  const testRun = async (network: 'record' | 'replay') => {
    const ctx = context();
    const lines: string[] = [];
    const artifacts = join(at.dir, 'artifacts');
    const r = await flowsFor(ctx).test({
      files: flowFiles(ANYWHERE, [join(at.dir, 'flows')]),
      devices: [],
      artifacts,
      junit: join(artifacts, 'j.xml'),
      network,
      log: (l) => lines.push(l),
    });
    await callerOf(ctx)('capture_network', { action: 'stop' }).catch(() => undefined);
    return { r, lines };
  };
  const recorded = async () => {
    at.flowFile(OTHER);
    at.probe.entries = [
      CART,
      { ...CART, status: 201 },
      { ...CART, url: 'https://api.test/v1/other', status: 204, how: 'mocked' },
      { ...CART, status: 0, error: 'offline' },
    ];
    at.probe.details = { 0: cart('7', 1), 1: cart('8', 2) };
    return testRun('record');
  };

  it('records the answers its server gave a go that passed, beside the file and cleaned, none a rule gave', async () => {
    const { r, lines } = await recorded();
    expect(r.passed).toBe(true);
    // the run starts the capture, which keeps bodies, before the file's first step
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
    expect(lines).toContain('  flows/a.har: 2 requests recorded, 2 rules on a replay');
    const text = readFileSync(har(), 'utf8');
    const { log } = JSON.parse(text) as { log: { entries: { response: { status: number } }[] } };
    expect(log.entries.map((e) => e.response.status)).toEqual([200, 201]);
    expect(text).not.toMatch(/s3cr3t|hunter2|v1\/other/);
  });

  it('says how many of the answers it holds no body of, as a replay gives them with none', async () => {
    at.flowFile(OTHER);
    at.probe.entries = ['/logo', '/file', '/none'].map((path) => ({
      ...CART,
      method: 'GET',
      url: `https://api.test${path}`,
    }));
    const headers = { requestHeaders: {}, responseHeaders: { 'content-type': 'image/png' } };
    at.probe.details = {
      0: { ...headers, responseBodySize: 5_000_000 },
      1: { ...headers, unsaid: ['response'] },
      2: { ...headers, responseBodySize: 0 },
    };
    const { lines } = await testRun('record');
    expect(lines).toContain(
      '  flows/a.har: 3 requests recorded, 3 rules on a replay; 2 answers are no text or were not kept, and a replay gives them with no body',
    );
  });

  it('writes nothing of a go that failed', async () => {
    at.flowFile(`${OTHER}\nassert text="Nowhere" timeoutMs=200`);
    at.probe.entries = [CART];
    at.probe.details = { 0: cart('7', 1) };
    const { r, lines } = await testRun('record');
    expect(r.passed).toBe(false);
    expect(existsSync(har())).toBe(false);
    expect(lines).toContain('  flows/a.har: not written, as the go failed');
  });

  it('replays a file on its recording, a request it does not hold failing, its own rules first, and puts all back', async () => {
    await recorded();
    at.probe.controls = [];
    const { r } = await testRun('replay');
    expect(r.passed).toBe(true);
    const during = at.probe.controls.filter((c) => c.unmatched === 'fail');
    const last = during.at(-1);
    // the file's own rule, then the recording's, each Cart by its id: one of another id was never answered
    expect(last?.rules.map((rule) => [rule.status, rule.has?.map((h) => h.text)])).toEqual([
      [204, undefined],
      [200, ['variables.id=7', 'operationName=Cart']],
      [201, ['variables.id=8', 'operationName=Cart']],
    ]);
    expect(JSON.stringify(last)).not.toMatch(/s3cr3t|hunter2/);
    // once the file has run, none of it stays
    expect(at.probe.told?.rules).toEqual([]);
    expect(at.probe.told?.unmatched).toBeUndefined();
    expect(r.record.cases[0]?.rerun).toMatch(/ --replay-network$/);
  });

  /** One address answered 401, then 201, by bodies that differ and that nothing in them tells apart from a third's. */
  const MIXED: [number, object][] = [
    [401, { x: 1 }],
    [200, { x: 1, y: 2 }],
    [201, { y: 2 }],
  ];
  const untold = () => {
    at.probe.entries = MIXED.map(([status]) => ({ ...CART, url: 'https://api.test/pay', status }));
    at.probe.details = Object.fromEntries(
      MIXED.map(([, body], id) => [
        id,
        { requestHeaders: {}, responseHeaders: {}, requestBody: JSON.stringify(body) },
      ]),
    );
  };

  /** The refusal of a replay of such a recording, before the first step. */
  const UNDUE = {
    code: 'UNSUPPORTED',
    message:
      'flows/a.har: a replay cannot tell which answer is due: POST api.test/pay (request 0: 401; last, request 2: 201)',
  };

  it('records a run whose requests got answers in turn, a rule for each', async () => {
    at.flowFile(OTHER);
    at.probe.entries = [401, 500, 201].map((status) => ({ ...CART, status }));
    at.probe.details = {};
    const { lines } = await testRun('record');
    expect(lines).toContain('  flows/a.har: 3 requests recorded, 3 rules on a replay');
    expect(existsSync(har())).toBe(true);
  });

  it('records no run whose answers in turn a replay could not tell apart', async () => {
    at.flowFile(OTHER);
    untold();
    const { r, lines } = await testRun('record');
    expect(r.passed).toBe(true);
    expect(existsSync(har())).toBe(false);
    expect(lines).toContain(`  ${UNDUE.message.replace('a.har: ', 'a.har: not written: ')}`);
  });

  it('refuses to replay such a recording before the first step, with no request let out', async () => {
    at.flowFile(OTHER);
    const entries = MIXED.map(([status, body]) => ({
      request: {
        method: 'POST',
        url: 'https://api.test/pay',
        postData: { text: JSON.stringify(body) },
      },
      response: { status, content: { size: 0 } },
    }));
    writeFileSync(har(), JSON.stringify({ log: { entries } }));
    const { r, lines } = await testRun('replay');
    expect(r.passed).toBe(false);
    expect(r.record.cases[0]?.attempts.at(-1)?.failure).toMatchObject(UNDUE);
    // what to do next, as an agent is told it
    expect(lines).toContain(
      '       hint: a mock line first in the flow gives such a request the answer it is to get',
    );
    expect(at.probe.started).toEqual([]);
  });

  /** A GraphQL query with no name, longer than what a rule asks for a value of. */
  const query = (field: string) =>
    JSON.stringify({ query: `{ ${field} { ${'id name price '.repeat(9)} } }` });
  it.each<[string, string, string]>([
    ['numbers with a fraction', '{"lat":41.5}', '{"lat":40.5}'],
    ['a value and none', '{"coupon":null}', '{"coupon":[]}'],
    ['GraphQL that names no operation', query('cart'), query('user')],
    ['XML', '<a>cart</a>', '<a>user</a>'],
  ])('refuses one whose bodies differ in what no rule asks: %s', async (_, a, b) => {
    at.flowFile(OTHER);
    const entries = [a, b, a].map((text, i) => ({
      request: { method: 'POST', url: 'https://api.test/pay', postData: { text } },
      response: { status: 401 - i, content: { size: 0 } },
    }));
    writeFileSync(har(), JSON.stringify({ log: { entries } }));
    const { r } = await testRun('replay');
    expect(r.record.cases[0]?.attempts.at(-1)?.failure).toMatchObject({
      code: 'UNSUPPORTED',
      message:
        'flows/a.har: a replay cannot tell which answer is due: POST api.test/pay (request 0: 401; request 1: 400; last, request 2: 399)',
    });
    // one body, asked again, is answered in turn
    writeFileSync(har(), JSON.stringify({ log: { entries: [entries[0], entries[2]] } }));
    const again = await testRun('replay');
    const failure = again.r.record.cases[0]?.attempts.at(-1)?.failure;
    expect(failure?.message).toMatch(/^line 2, step 1: not asked for, as the recording has it: /);
  });

  it('refuses to replay a recording past what a replay reads, before the first step, by none of what it holds', async () => {
    at.flowFile(OTHER);
    const answer = {
      request: { method: 'GET', url: 'https://api.test/pay' },
      response: { status: 200, content: { size: 0 } },
    };
    // one that begins as a recording of no request is no such recording either
    for (const entries of [[answer], []]) {
      writeFileSync(har(), JSON.stringify({ log: { entries } }));
      // as long as a proxy's session, with nothing of it written
      truncateSync(har(), 65 * 1024 * 1024);
      const { r } = await testRun('replay');
      expect(r.passed).toBe(false);
      expect(r.record.cases[0]?.attempts.at(-1)?.failure).toMatchObject({
        code: 'UNSUPPORTED',
        message: expect.stringMatching(/a\.har is over 64 MB: save the part to replay$/) as string,
      });
      expect(at.probe.started).toEqual([]);
    }
  });

  it('replays one whose bodies tell its answers apart, the first with nothing of its own', async () => {
    const answer = (status: number, body: object) => ({
      request: {
        method: 'POST',
        url: 'https://api.test/pay',
        postData: { text: JSON.stringify(body) },
      },
      response: { status, content: { size: 0 } },
    });
    at.flowFile(OTHER);
    const entries = [
      answer(401, { cartId: 42 }),
      answer(500, { cartId: 42, attempt: 2 }),
      answer(201, { cartId: 42, attempt: 3 }),
    ];
    writeFileSync(har(), JSON.stringify({ log: { entries } }));
    expect((await testRun('replay')).r.passed).toBe(true);
    const during = at.probe.controls.findLast((c) => c.unmatched === 'fail');
    expect(during?.rules.map((r) => [r.status, r.has?.map((h) => h.text)])).toEqual([
      [204, undefined],
      [500, ['attempt=2']],
      [201, ['attempt=3']],
      [401, ['cartId=42']],
    ]);
  });

  it('goes by the mock line a file begins with for such a request, and by none further on', async () => {
    at.flowFile('mock api.test/pay method=POST status=201');
    untold();
    expect((await testRun('record')).lines).toContain(
      '  flows/a.har: 3 requests recorded, 2 rules on a replay',
    );
    expect((await testRun('replay')).r.passed).toBe(true);
    for (const own of [
      'mock api.test/pay method=POST status=201 times=1',
      'wait 1\nmock api.test/pay method=POST status=201',
      'mock api.test/pay method=GET status=201',
    ]) {
      at.flowFile(own);
      const { r } = await testRun('replay');
      expect(r.passed, own).toBe(false);
      expect(r.record.cases[0]?.attempts.at(-1)?.failure, own).toMatchObject(UNDUE);
    }
  });

  it('fails a file with no recording before its first step, and refuses a measured run on one', async () => {
    at.flowFile(OTHER);
    const { r } = await testRun('replay');
    expect(r.passed).toBe(false);
    expect(JSON.stringify(r.record.cases[0])).toContain('no recording of');
    expect(at.probe.started).toEqual([]);
    expect(() => checkTest({ devices: [], iterations: 3, network: 'replay' })).toThrow(
      "a measured flow runs on its server's network: --replay-network goes without --measure",
    );
    for (const o of [
      { devices: ['a', 'b'] },
      { devices: ['pool:ios:2'] },
      { devices: [], eachDevice: true },
    ])
      expect(() => checkTest({ ...o, network: 'record' })).toThrow(
        'records each file once, on one device',
      );
    expect(() => checkTest({ devices: ['a', 'b'], network: 'replay' })).not.toThrow();
  });
});
