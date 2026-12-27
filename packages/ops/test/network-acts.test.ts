import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkAnswer, NetworkEntry } from '@appdyno/core';
import { checkedOps } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendActivity } from '../src/activity.js';
import { ServerContext } from '../src/context.js';
import { cameAfter } from '../src/network-acts.js';
import { captures } from '../src/network-capture.js';
import { queryOperation } from '../src/network-graphql.js';
import { actionBegan, tieByTime, tiesOf, timedOf } from '../src/network-ties.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { textOf } from '../src/tool.js';

const T = Date.parse('2026-12-26T10:00:00.000Z');
/** A request that began `at` ms into the capture and took `ms`. */
const asked = (id: number, at: number, more: Partial<NetworkEntry> = {}): NetworkEntry => {
  const { ms = 20 } = more;
  return {
    id,
    method: 'GET',
    url: `https://a.test/${id}`,
    status: 200,
    ...more,
    ms,
    at: new Date(T + at + (more.inFlight ? 0 : ms)).toISOString(),
  };
};
const act = (name: string, at: number, ms = 0) => ({ name, at: T + at, ms });

type Name = (e: NetworkEntry) => string | undefined;
const told = (entries: NetworkEntry[], acts: ReturnType<typeof act>[], named?: Name) =>
  Object.fromEntries(
    [...cameAfter(entries, acts, named)].map(([id, a]) => [
      id,
      'everyMs' in a ? `every ${a.everyMs}` : `${a.act.name} +${a.ms}`,
    ]),
  );

describe('what a request came after', () => {
  it('is the newest act begun before it, by when the request began and not when it ended', () => {
    const acts = [act('open', 0), act('pay', 5_000)];
    expect(told([asked(0, 120), asked(1, 4_900, { ms: 900 }), asked(2, 5_080)], acts)).toEqual({
      0: 'open +120',
      1: 'open +4900',
      2: 'pay +80',
    });
  });

  it('is told in whatever order the acts come, as a call is known once it has ended', () => {
    expect(told([asked(0, 5_080)], [act('pay', 5_000), act('open', 0, 1_200)])).toEqual({
      0: 'pay +80',
    });
  });

  it('is nothing for one before every act, or long after the last was over', () => {
    const acts = [act('open', 1_000, 2_000)];
    expect(told([asked(0, 500), asked(1, 12_900), asked(2, 13_100)], acts)).toEqual({
      1: 'open +11900',
    });
  });

  it('is nothing for what this Mac sent again or a tunnel, and one under way counts from its begin', () => {
    const acts = [act('pay', 0)];
    const entries = [
      asked(0, 50, { how: 'resent' }),
      asked(1, 60, { method: 'CONNECT' }),
      asked(2, 70, { inFlight: true, ms: 400 }),
    ];
    expect(told(entries, acts)).toEqual({ 2: 'pay +70' });
  });

  it('is the timer for what the app asks on one, though an act came right before it', () => {
    const poll = [0, 1, 2, 3, 4].map((n) =>
      asked(n, 1_000 + n * 5_000, { url: 'https://a.test/status' }),
    );
    const acts = [act('pay', 10_900)];
    expect(told([...poll, asked(9, 11_050)], acts)).toEqual({
      1: 'every 5000',
      2: 'every 5000',
      3: 'every 5000',
      4: 'every 5000',
      9: 'pay +150',
    });
  });
});

describe('how long an action has the requests after it', () => {
  // an action of 2 s, and requests by when they began after its end
  const pay = act('pay', 0, 2_000);
  const late = (id: number, past: number) => asked(id, 2_000 + past);
  const entries = [
    late(0, 9_999),
    late(1, 10_000),
    late(2, 10_001),
    late(3, 30_000),
    // begun as the action ran, and answered long after its time
    asked(4, 1_500, { ms: 45_000 }),
  ];

  it('is the same for the window and for a report: ten seconds past its end', () => {
    expect(told(entries, [pay])).toEqual({ 0: 'pay +11999', 1: 'pay +12000', 4: 'pay +1500' });
    actionBegan('ties-10', T, pay);
    tieByTime('ties-10', T, entries);
    expect(tiesOf('ties-10').map((t) => t.requests.map((r) => r.id))).toEqual([[0, 1, 4]]);
  });

  it('is told again from the next action on', () => {
    actionBegan('ties-next', T, pay);
    actionBegan('ties-next', T, act('back', 33_000, 100));
    tieByTime('ties-next', T, [...entries, asked(5, 33_050)]);
    expect(tiesOf('ties-next').map((t) => t.requests.map((r) => r.id))).toEqual([[0, 1, 4], [5]]);
  });
});

describe('GraphQL requests to one address at regular intervals', () => {
  const NAMES = ['Cart', 'User', 'Offers', 'Orders'];
  const posts = (name: (n: number) => string) =>
    [0, 1, 2, 3].map((n) => ({
      ...asked(n, 1_000 + n * 5_000, { method: 'POST', url: 'https://a.test/graphql' }),
      operation: name(n),
    }));
  const gets = (name: (n: number) => string) =>
    [0, 1, 2, 3].map((n) =>
      asked(n, 1_000 + n * 5_000, { url: `https://a.test/graphql?operationName=${name(n)}` }),
    );
  const four = (n: number) => NAMES[n] ?? '';
  const one = () => 'Cart';
  const operation: Name = (e) => (e as { operation?: string }).operation ?? queryOperation(e.url);

  it.each([
    ['sent by POST', posts],
    ['sent by GET', gets],
  ])('are one that repeats where they name one operation, and never of four, %s', (_, sent) => {
    expect(told(sent(four), [], operation)).toEqual({});
    expect(told(sent(one), [], operation)).toEqual({
      1: 'every 5000',
      2: 'every 5000',
      3: 'every 5000',
    });
  });

  it('are kept so for a report, with the operation that repeats named', () => {
    for (const [serial, name] of [
      ['ops-four', four],
      ['ops-one', one],
    ] as const) {
      actionBegan(serial, T, act('open', 900));
      tieByTime(serial, T, gets(name));
    }
    expect(timedOf('ops-four')).toEqual([]);
    expect(tiesOf('ops-four')[0]?.requests.map((r) => r.id)).toEqual([0, 1]);
    expect(timedOf('ops-one')).toMatchObject([
      { method: 'GET', place: 'a.test/graphql', operation: 'Cart', everyMs: 5_000, ids: [1, 2, 3] },
    ]);
  });
});

describe('a request an agent reads whole', () => {
  const state = mkdtempSync(join(tmpdir(), 'appdyno-came-'));
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(state, { recursive: true, force: true });
  });

  it('says what it came after, whoever did it, and what comes at regular intervals', async () => {
    vi.stubEnv('APPDYNO_STATE_DIR', state);
    const device = new FakeDevice();
    const poll = [0, 1, 2, 3].map((n) =>
      asked(n, 1_000 + n * 5_000, { url: 'https://a.test/status' }),
    );
    const read: NetworkAnswer = { entries: [...poll, asked(4, 17_120), asked(5, 60_000)] };
    Object.assign(device, {
      network: {
        paths: () => Promise.resolve([]),
        read: () => Promise.resolve(read),
        detail: () => Promise.resolve({ requestHeaders: {}, responseHeaders: {} }),
      },
    });
    captures.write(device.serial, { via: 'probe', since: T, bodies: true, handle: { app: 'dev' } });
    const line = { tool: 'tap_screen', ms: 300, ok: true, args: {} };
    appendActivity(device.serial, { ...line, at: T + 17_000, done: 'tapped @a1 "Pay hunter2"' });
    // one that only looked, right before the request, asked for nothing
    appendActivity(device.serial, { ...line, at: T + 17_100, tool: 'read_screen' });
    const ops = checkedOps(
      new ServerContext({ ...DEFAULT_POLICY, secrets: ['hunter2'] }, [
        {
          list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
          handles: () => true,
          open: () => device,
        },
      ]),
    );
    const whole = async (id: number) => {
      const op = ops.capture_network;
      const said = await op?.handler(op.input.parse({ action: 'read', id }));
      return textOf(said?.blocks ?? []).split('\n')[1];
    };
    expect(await whole(4)).toBe('120 ms after tapped @a1 "Pay •••", by time alone');
    expect(await whole(3)).toBe('comes at regular intervals, about every 5 s');
    expect(await whole(5)).toBe('request headers:');
  });
});
