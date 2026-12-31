import { must, type NetworkDetail, type NetworkEntry, type NetworkSource } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';
import { fits } from '../src/network-answer.js';
import { captures } from '../src/network-capture.js';
import { hasOf, searched } from '../src/network-has.js';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';

const post = (id: number, path: string, more: Partial<NetworkEntry> = {}): NetworkEntry => ({
  id,
  method: 'POST',
  url: `https://api.test${path}`,
  status: 200,
  ms: 10,
  bytes: 20,
  ...more,
});
const kept = (requestBody: string, responseBody: string): NetworkDetail => ({
  requestHeaders: {},
  responseHeaders: {},
  requestBody,
  responseBody,
});

/** A capture by the probe with these requests and what was kept of each, `bodies` as it was started. */
function capture(
  serial: string,
  entries: NetworkEntry[],
  details: Record<number, NetworkDetail>,
  bodies = true,
) {
  const device = new FakeDevice(serial);
  const read: number[] = [];
  const network: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve({ via }),
    read: () => Promise.resolve({ entries }),
    stop: () => Promise.resolve({ entries }),
    detail: (_, id) => {
      read.push(id);
      return Promise.resolve(details[id]);
    },
  };
  Object.assign(device, { network });
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, secrets: ['s3cr3t'] },
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial },
  );
  captures.write(device.serial, {
    via: 'probe',
    since: Date.now(),
    handle: { via: 'probe' },
    ...(bodies && { bodies: true }),
  });
  const op = must(checkedOps(ctx).capture_network, 'the op');
  return { call: (args: Record<string, unknown>) => op.handler(args), read };
}

const textOf = (r: { blocks: { type: string; text?: string }[] }) =>
  r.blocks.map((b) => b.text ?? '').join('\n');

describe('a read with has', () => {
  const entries = [
    post(0, '/cart'),
    post(1, '/cart'),
    post(2, '/login'),
    post(3, '/cart', { inFlight: true, status: 0 }),
    {
      id: 4,
      method: 'GET',
      url: 'wss://api.test/live',
      kind: 'ws' as const,
      inFlight: true,
      ms: 5,
      messages: { in: 1, out: 0 },
    },
  ];
  const details: Record<number, NetworkDetail> = {
    0: kept('{"item":{"id":7},"note":"tea"}', '{"ok":true}'),
    1: kept('{"item":{"id":8}}', '{"ok":false,"error":"sold out"}'),
    2: kept('user=grace&pass=s3cr3t', 'welcome'),
    4: {
      requestHeaders: {},
      responseHeaders: {},
      messages: [
        { at: '2026-11-18T10:00:00.100Z', dir: 'in', type: 'text', bytes: 8, text: 'sold out' },
      ],
    },
  };

  it('lists the requests whose body holds it, each on its own line, by a path of JSON or a text', async () => {
    const { call, read } = capture('emulator-5980', entries, details);
    const byPath = await call({ action: 'read', has: 'item.id=7' });
    expect(textOf(byPath)).toMatch(/^1 of 1 that match, of 4 from probe since .*; last id 0\n/);
    expect(textOf(byPath)).toContain('\n0 POST https://api.test/cart 200 10 ms 20 B');
    expect((byPath.data as { entries: NetworkEntry[] }).entries.map((e) => e.id)).toEqual([0]);
    // one in flight has no body yet, and is not read for it; a socket is, while it is open
    expect([...read].sort()).toEqual([0, 1, 2, 4]);
    const text = await call({ action: 'read', has: 'user=grace' });
    expect((text.data as { entries: NetworkEntry[] }).entries.map((e) => e.id)).toEqual([2]);
    expect(textOf(text)).not.toContain('s3cr3t');
  });

  it("looks in all of a request, or in the part named before it, and in a socket's messages", async () => {
    const { call } = capture('emulator-5981', entries, details);
    const ids = async (args: Record<string, unknown>) =>
      ((await call({ action: 'read', ...args })).data as { entries: NetworkEntry[] }).entries.map(
        (e) => e.id,
      );
    expect(await ids({ has: 'sold out' })).toEqual([1, 4]);
    expect(await ids({ has: 'request: sold out' })).toEqual([4]);
    expect(await ids({ has: 'response: sold out' })).toEqual([1, 4]);
    expect(await ids({ has: 'response: ok=false' })).toEqual([1]);
    // with what else narrows a read, which is asked first: only those are read
    expect(await ids({ has: 'response: sold out', method: 'POST' })).toEqual([1]);
    expect(await ids({ has: 'item.id=8', after: 1 })).toEqual([]);
    const none = await call({ action: 'read', has: 'no such words' });
    expect(textOf(none)).toMatch(/^0 of 0 that match, of 4 from probe/);
  });

  it('reads only the requests that fit what else is asked', async () => {
    const { call, read } = capture('emulator-5982', entries, details);
    await call({ action: 'read', has: 'user=grace', contains: '/login' });
    expect(read).toEqual([2]);
  });

  it('says of each which part of it held the words, where none was named', async () => {
    const { call } = capture('emulator-5986', entries, details);
    const text = textOf(await call({ action: 'read', has: 'sold out' }));
    expect(text).toMatch(/^1 POST https:\/\/api\.test\/cart 200 .* \[in its response body\]$/m);
    expect(text).toMatch(/^4 GET wss:\/\/api\.test\/live .* \[in its messages\]$/m);
  });

  it('is refused where the capture keeps no bodies', async () => {
    const { call } = capture('emulator-5983', entries, details, false);
    await expect(call({ action: 'read', has: 'item.id=7' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message:
        'has looks in headers and bodies, and this capture keeps none: appdyno capture-network start --bodies keeps them from then on',
    });
  });
});

describe('a search of many requests', () => {
  const has = (words: string) => hasOf(words, (text) => text, true);

  it('looks in the latest first, many at once where the way reads many so, and says where it cut', async () => {
    const entries = Array.from({ length: 205 }, (_, i) => post(i, `/n/${i}`));
    const asked: number[][] = [];
    const detail = Object.assign(() => Promise.reject(new Error('read one by one')), {
      many: (ids: number[]) => {
        asked.push(ids);
        return Promise.resolve(new Map(ids.map((id) => [id, kept(`{"n":${id % 2}}`, '')])));
      },
    });
    const found = await searched(
      { entries, note: 'a note' },
      detail,
      { method: 'POST' },
      has('n=1'),
      { atOnce: 200, mostMs: 0 },
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]?.at(-1)).toBe(5);
    expect(asked[0]).toHaveLength(200);
    expect(found.asked.method).toBe('POST');
    expect(found.asked.among.size).toBe(100);
    expect(found.read.note).toBe(
      'a note; has looked in the latest 200 of 205 requests: contains, method, status or after narrows them',
    );
    // the list is of those ids alone
    expect(entries.filter((e) => fits(e, found.asked)).map((e) => e.id)).toEqual(
      Array.from({ length: 100 }, (_, i) => 5 + 2 * i),
    );
    // with time for them, all are looked in, so many at once
    const all = await searched({ entries }, detail, {}, has('n=0'), { atOnce: 100 });
    expect(all.read).not.toHaveProperty('note');
    expect(all.asked.among.size).toBe(103);
    expect(asked.slice(1).map((ids) => ids.length)).toEqual([100, 100, 5]);
  });
});

/** Its events all come in, and a check with no word before `has` asks of what was sent. */
describe('a stream or a socket still open', () => {
  const open = (kind: 'sse' | 'ws', dir: 'in' | 'out') => {
    const said = { at: '2026-11-18T10:00:00.100Z', dir, bytes: 9, text: 'sold out' } as const;
    return capture(
      'emulator-5988',
      [post(0, '/live', { kind, inFlight: true, status: 0, messages: { in: 1, out: 1 } })],
      {
        0: {
          requestHeaders: {},
          responseHeaders: {},
          messages: [{ ...said, type: kind === 'sse' ? 'event' : 'text' }],
        },
      },
    );
  };

  it.each([
    ['an event', 'sse', 'in'],
    ['a message that came', 'ws', 'in'],
    ['a message that was sent', 'ws', 'out'],
  ] as const)('is found by %s, whichever body was asked of', async (_, kind, dir) => {
    for (const has of ['sold out', 'request: sold out', 'response: sold out']) {
      const { call } = open(kind, dir);
      const asked = { action: 'check', contains: '/live', has, timeoutMs: 0 };
      expect(textOf(await call(asked)), has).toMatch(/^found: 0 POST/);
      const none = call({ ...asked, absent: true });
      await expect(none, has).rejects.toThrow(/came, where none may/);
    }
  });
});

describe('a request whose body is protobuf', () => {
  const at = '2026-11-18T10:00:00.100Z';
  const entries = [post(0, '/pkg.Shop/GetCart'), post(1, '/v1/plain')];
  const details: Record<number, NetworkDetail> = {
    0: {
      requestHeaders: { 'Content-Type': 'application/proto' },
      responseHeaders: { 'Content-Type': 'application/proto' },
      requestBodySize: 9,
      responseBodySize: 14,
      messages: [
        { at, dir: 'out', type: 'binary', bytes: 9, text: '1:"abc" 2{1:5}' },
        { at, dir: 'in', type: 'binary', bytes: 14, text: '1:"s3cr3t" 2:"tea"' },
      ],
    },
    1: kept('{"abc":1}', 'tea'),
  };

  it('is read by its id as the rows it prints to, a secret of the policy hidden in them', async () => {
    const { call } = capture('emulator-5984', entries, details);
    const one = textOf(await call({ action: 'read', id: 0 }));
    expect(one).toContain('request body: 9 B, protobuf, read as the messages below');
    expect(one).toContain('response body: 14 B, protobuf, read as the messages below');
    expect(one).toContain(
      [
        'messages: the last 2 of 2 kept',
        '  10:00:00.100 out binary 9 B: 1:"abc" 2{1:5}',
        '  10:00:00.100 in binary 14 B: 1:"',
      ].join('\n'),
    );
    expect(one).toContain('2:"tea"');
    expect(one).not.toContain('s3cr3t');
    // one that is no protobuf says of a body not kept what it said
    const plain = textOf(await call({ action: 'read', id: 1 }));
    expect(plain).not.toContain('messages');
  });

  it('is found by what its rows hold, by read and by check', async () => {
    const { call } = capture('emulator-5985', entries, details);
    const found = await call({ action: 'read', has: '1:"abc"' });
    expect((found.data as { entries: NetworkEntry[] }).entries.map((e) => e.id)).toEqual([0]);
    const both = await call({ action: 'read', has: 'response: tea' });
    expect((both.data as { entries: NetworkEntry[] }).entries.map((e) => e.id)).toEqual([0, 1]);
    const checked = await call({ action: 'check', has: '2{1:5}', timeoutMs: 0 });
    expect(textOf(checked)).toMatch(/^found: 0 POST https:\/\/api\.test\/pkg\.Shop\/GetCart 200/);
  });
});

describe('words of an address as it was shown', () => {
  const reset = [
    post(0, '/reset?token=abc123&step=1'),
    post(1, '/users/s3cr3t/orders'),
    post(2, '/cart'),
  ];
  const of = (serial: string) =>
    capture(
      serial,
      reset,
      Object.fromEntries(reset.map((_, i) => [i, kept('{"user":"Ada"}', '{}')])),
    );
  const check = (serial: string, args: Record<string, unknown>) =>
    of(serial).call({ action: 'check', timeoutMs: 1, ...args });

  it.each(['/reset?token=•••', '/users/•••/orders'])(
    'are found by a check, which passes no absence of a request that came: %s',
    async (contains) => {
      const read = await of('MASK-1').call({ action: 'read', contains });
      expect(textOf(read)).toContain(contains);
      expect(textOf(await check('MASK-2', { contains }))).toContain(`found: `);
      await expect(check('MASK-3', { contains, absent: true })).rejects.toMatchObject({
        code: 'CHECK_FAILED',
      });
      expect(textOf(await check('MASK-4', { contains, count: 1 }))).toContain('found 1');
    },
  );

  it('are looked in by a read with has', async () => {
    const r = await of('MASK-5').call({
      action: 'read',
      contains: '/reset?token=•••',
      has: 'user=Ada',
    });
    expect(textOf(r)).toContain('0 POST https://api.test/reset?token=•••&step=1');
  });

  it('pass no absence by the value itself either, as a flow gives it, and never show it', async () => {
    const gone = check('MASK-6', { contains: '/users/s3cr3t/orders', absent: true });
    await expect(gone).rejects.toMatchObject({ code: 'CHECK_FAILED' });
    await expect(gone).rejects.not.toThrow(/s3cr3t/);
  });
});

describe('an argument of another action', () => {
  it.each([
    [{ action: 'read', rules: ['/cart status=500'] }, 'rules, add do not go with read'],
    [{ action: 'check', rules: ['/cart status=500'] }, 'rules does not go with check'],
    [{ action: 'start', via: 'probe', throttle: '3g' }, 'throttle does not go with start'],
    [{ action: 'mock', throttle: '3g' }, 'throttle does not go with mock'],
    [{ action: 'throttle', rules: ['/cart status=500'] }, 'rules does not go with throttle'],
  ])('is refused, as nothing would be done with it: %j', async (args, said) => {
    const { call } = capture('STRAY-1', [post(0, '/cart')], {});
    const given = said.includes('add') ? { ...args, add: true } : args;
    await expect(call(given)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: said,
    });
  });
});
