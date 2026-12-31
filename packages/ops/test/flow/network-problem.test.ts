import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

/** The cases the window's own test reads: a read that asks for problems lists what the window counts, and no other. */
const CASES = readFileSync(
  join(import.meta.dirname, '../../../../mac/Viewer/fixtures/problems.jsonl'),
  'utf8',
)
  .trim()
  .split('\n')
  .map(
    (line) =>
      JSON.parse(line) as {
        entry: Partial<NetworkEntry> & { graphqlErrors?: boolean };
        kind?: 'carried' | 'inside';
      },
  );

const GRAPHQL = 'https://api.test/graphql';
const PAY = 'https://api.test/v1/pay';
const TAP = { selector: { text: 'Ana sayfa' } };

/** What was kept of a GraphQL request whose answer holds errors, or data alone. */
const answered = (errors: boolean): NetworkDetail => ({
  requestHeaders: {},
  responseHeaders: {},
  requestBody: '{"operationName":"GetCart","query":"query GetCart { cart { id } }"}',
  responseBody: errors ? '{"data":null,"errors":[{"message":"sold out"}]}' : '{"data":{}}',
});

/** A request that ends in five seconds: begun under whatever action comes next, and still in its time. */
const soon = (over: Partial<NetworkEntry> = {}): NetworkEntry => ({
  at: new Date(Date.now() + 5_000).toISOString(),
  method: 'POST',
  url: PAY,
  status: 200,
  ms: 40,
  ...over,
});

describe('the requests that are problems', () => {
  const at = probeSetup();
  const { context, refusal, recorded } = at.helpers;
  const started = async (bodies = true) => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', ...(bodies && { bodies }) });
    return call;
  };
  const inWindowsWay = () => {
    at.probe.entries = CASES.map(({ entry: { graphqlErrors: _, ...entry } }) => ({
      method: 'POST',
      url: GRAPHQL,
      ms: 5,
      ...entry,
    }));
    at.probe.details = Object.fromEntries(
      CASES.map(({ entry }, id) => [id, answered(entry.graphqlErrors === true)]),
    );
    return CASES.flatMap(({ kind }, id) => (kind ? [id] : []));
  };

  it('are listed by status problem as the window counts them, GraphQL errors said where nothing else is wrong', async () => {
    const call = await started();
    const wrong = inWindowsWay();
    const read = await call('capture_network', { action: 'read', status: 'problem' });
    expect(read.data.entries?.map((e) => e.id)).toEqual(wrong);
    const ended = CASES.filter(({ entry }) => !entry.inFlight).length;
    expect(read.text).toContain(`${wrong.length} of ${wrong.length} that match, of ${ended} from`);
    const inside = CASES.findIndex(({ kind }) => kind === 'inside');
    expect(read.text).toContain(
      `\n${inside} POST ${GRAPHQL} 200 5 ms [errors in its GraphQL answer]\n`,
    );
    expect(read.text.match(/errors in its GraphQL answer/g)).toHaveLength(
      CASES.filter(({ kind }) => kind === 'inside').length,
    );
    // the stop counts the same, with no read that asked for them before it
    await call('capture_network', { action: 'stop' });
    const again = await started();
    inWindowsWay();
    expect((await again('capture_network', { action: 'stop' })).text).toMatch(
      new RegExp(`; ${wrong.length} problems$`, 'm'),
    );
  });

  it('are all of a long capture, past what one read of a list looks in for a name', async () => {
    const call = await started();
    at.probe.entries = Array.from({ length: 250 }, () => soon({ url: GRAPHQL }));
    at.probe.details = Object.fromEntries(
      at.probe.entries.map((_, id) => [id, answered(id % 50 === 0)]),
    );
    const read = await call('capture_network', { action: 'read', status: 'problem' });
    expect(read.data.entries?.map((e) => e.id)).toEqual([0, 50, 100, 150, 200]);
  });

  it('may be more where a GraphQL answer was not kept, which the answer says', async () => {
    const call = await started(false);
    at.probe.entries = [soon({ url: GRAPHQL }), soon({ status: 500 })];
    const read = await call('capture_network', { action: 'read', status: 'problem' });
    expect(read.data.entries?.map((e) => e.id)).toEqual([1]);
    const unknown =
      '1 GraphQL answer not looked in for errors: start with bodies keeps what they say';
    expect(read.text).toContain(unknown);
    // a check that none came passes on no answer it could not look in
    const none = { action: 'check', status: 'problem', absent: true, timeoutMs: 0 };
    at.probe.entries = [soon({ url: GRAPHQL })];
    expect((await refusal(call('capture_network', none))).message).toBe(
      `1 request may be a problem: POST api.test/graphql 200 (id 0): ${unknown}`,
    );
    at.probe.entries = [soon()];
    expect((await call('capture_network', none)).text).toBe('none: no request problem in 0 ms');
  });

  it('are named where failed, which is no answer, finds none', async () => {
    const call = await started();
    at.probe.entries = [
      soon({ status: 500 }),
      soon({ url: GRAPHQL }),
      soon({ status: 500, how: 'mocked' }),
    ];
    at.probe.details = { 1: answered(true) };
    const failed = (more: object = {}) =>
      call('capture_network', { action: 'read', status: 'failed', ...more }).then((r) => r.text);
    expect(await failed()).toContain(
      '\nfailed means that no answer came: 2 requests got a 4xx, a 5xx or GraphQL errors, and status problem lists them',
    );
    expect(await failed({ contains: '/v1/pay' })).toContain(
      ': 1 request got a 4xx, a 5xx or GraphQL errors, and status problem lists it',
    );
    expect(await failed({ contains: '/v1/other' })).not.toContain('status problem');
    at.probe.entries.push(soon({ status: 0, error: 'offline', code: -1009 }));
    expect(await failed()).not.toContain('status problem');
    // a check says it of the one that came nearest
    const e = await refusal(
      call('capture_network', {
        action: 'check',
        status: 'failed',
        method: 'POST',
        contains: 'graphql',
        timeoutMs: 0,
      }),
    );
    expect(e.message).toContain('200, not failed');
    at.probe.entries = [soon({ status: 500 })];
    expect(
      (await refusal(call('capture_network', { action: 'check', status: 'failed', timeoutMs: 0 })))
        .message,
    ).toContain('500, not failed, as an answer came: status problem takes it');
  });

  it('are what an action’s line counts, its ids said to be ids, and a rule’s own work apart', async () => {
    const call = await started();
    at.probe.entries = [];
    await call('tap_screen', TAP);
    at.probe.entries = [soon({ status: 500 })];
    const line = async () =>
      (await call('tap_screen', TAP)).text.split('\n').find((l) => l.startsWith('requests:'));
    expect(await line()).toBe('requests: id 0; 1 problem: POST api.test/v1/pay 500 (id 0)');
    at.probe.entries.push(
      soon({ status: 0, error: 'cancelled', code: -999 }),
      soon({ url: GRAPHQL }),
      soon({ url: 'https://api.test/v1/cart', status: 503, how: 'mocked' }),
      soon({ url: 'https://api.test/v1/me', method: 'GET' }),
    );
    at.probe.details = { 2: answered(true) };
    // one the app gave up is a problem as the window counts them, and comes after what broke by itself
    expect(await line()).toBe(
      'requests: ids 1–4; 2 problems: POST api.test/graphql 200 with GraphQL errors (id 2), POST api.test/v1/pay failed: cancelled (id 1); 1 by a rule or the throttle: POST api.test/v1/cart 503 [mocked] (id 3)',
    );
    const listed = await call('capture_network', { action: 'read', status: 'problem', after: 0 });
    expect(listed.data.entries?.map((e) => e.id)).toEqual([1, 2]);
  });

  it('are a status a flow’s request step takes, and one a check records', async () => {
    const ctx = context();
    const flows = flowsFor(ctx);
    const step = 'mock api.test/x status=204\nrequest "/graphql" status=problem timeoutMs=300';
    at.probe.entries = [soon({ url: GRAPHQL })];
    at.probe.details = { 0: answered(false) };
    expect((await flows.replay(at.flowFile(step))).failure?.message).toContain('200, not problem');
    await callerOf(ctx)('capture_network', { action: 'stop' });
    at.probe.details = { 0: answered(true) };
    expect((await flows.replay(at.flowFile(step))).failure?.message).toBeUndefined();
    const { text } = await recorded(callerOf(ctx), () =>
      callerOf(ctx)('capture_network', { action: 'check', status: 'problem' }),
    );
    expect(text).toContain('request status=problem\n');
    const e = await refusal(callerOf(ctx)('capture_network', { action: 'read', status: 'wrong' }));
    expect(e.message).toBe('status: 404, 4xx, problem or failed, not wrong');
  });
});
