import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures } from '../../src/network-capture.js';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

const CART: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'GET',
  url: 'https://api.test/v1/cart',
  status: 200,
  ms: 40,
  bytes: 20,
};
const PAY: NetworkEntry = { ...CART, method: 'POST', url: 'https://api.test/v1/pay?card=4242' };

describe('a check that counts', () => {
  const at = probeSetup();
  const { context, refusal, recorded } = at.helpers;
  /** A capture whose reads give `seen(n)` at the n-th, counted from 1. */
  const start = async (seen: (n: number) => NetworkEntry[]) => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const reads = { n: 0 };
    at.probe.read = () =>
      Promise.resolve({ entries: seen(++reads.n).map((e, id) => ({ ...e, id })) });
    return { call, reads };
  };

  it('with absent, waits out its time and passes where none fitted', async () => {
    const { call, reads } = await start(() => [CART, { ...PAY, status: 500 }]);
    const began = Date.now();
    const none = await call('capture_network', {
      action: 'check',
      absent: true,
      method: 'POST',
      contains: '/v1/pay',
      status: '2xx',
      timeoutMs: 3_000,
    });
    expect(none.text).toBe('none: no request POST /v1/pay 2xx in 3000 ms');
    expect(none.data.entries).toEqual([]);
    expect(Date.now() - began).toBeGreaterThanOrEqual(3_000);
    expect(reads.n).toBeGreaterThan(10);
  });

  it('with absent, fails on the first that fits, naming it', async () => {
    const first = await start((n) => (n < 4 ? [CART] : [CART, PAY]));
    const came = await refusal(
      first.call('capture_network', { action: 'check', absent: true, contains: '/v1/pay' }),
    );
    expect(came.code).toBe('CHECK_FAILED');
    expect(came.message).toBe(
      '1 request /v1/pay came, where none may: POST api.test/v1/pay 200 (id 1)',
    );
    expect(came.hint).toBe('capture_network read id gives it whole');
    expect(first.reads.n).toBe(4);
  });

  it('with absent, fails on one still under way at its end, as what it ends as is not known', async () => {
    const open = await start(() => [{ ...PAY, inFlight: true }]);
    const flying = await refusal(
      open.call('capture_network', {
        action: 'check',
        absent: true,
        method: 'POST',
        status: '5xx',
        timeoutMs: 500,
      }),
    );
    expect(flying.message).toBe(
      '1 request POST had not ended in 500 ms, and may yet fit: POST api.test/v1/pay in flight (id 0)',
    );
    expect(flying.hint).toBe('a longer timeoutMs waits for it to end');
  });

  it('with count, passes on exactly that many in the whole wait, and names what it saw where it is not', async () => {
    const { call, reads } = await start(() => [CART, PAY, CART]);
    const two = await call('capture_network', {
      action: 'check',
      count: 2,
      contains: '/v1/cart',
      timeoutMs: 1_000,
    });
    expect(two.text).toBe(
      'found 2 in 1000 ms:\n0 GET https://api.test/v1/cart 200 40 ms 20 B\n2 GET https://api.test/v1/cart 200 40 ms 20 B',
    );
    expect(two.data.entries?.map((e) => e.id)).toEqual([0, 2]);
    expect(reads.n).toBeGreaterThan(3);
    const ask = (args: Record<string, unknown>) =>
      refusal(call('capture_network', { action: 'check', contains: '/v1/cart', ...args }));
    // more than asked fails at once
    const before = reads.n;
    expect((await ask({ count: 1 })).message).toBe(
      '2 requests /v1/cart came, where only 1 may: GET api.test/v1/cart 200 (id 0); GET api.test/v1/cart 200 (id 2)',
    );
    expect(reads.n).toBe(before + 2); // the read every action makes, then its first look
    expect((await ask({ count: 3, timeoutMs: 500 })).message).toBe(
      'only 2 requests /v1/cart in 500 ms, where 3 must: GET api.test/v1/cart 200 (id 0); GET api.test/v1/cart 200 (id 2)',
    );
    const later = await call('capture_network', {
      action: 'check',
      contains: '/v1/cart',
      count: 1,
      after: 0,
      timeoutMs: 500,
    });
    expect(later.text).toBe('found 1 in 500 ms:\n2 GET https://api.test/v1/cart 200 40 ms 20 B');
    // none at all is a miss as a check's, with what came nearest
    expect((await ask({ count: 1, method: 'PUT', timeoutMs: 500 })).message).toBe(
      'no request PUT /v1/cart in 500 ms; nearest: GET api.test/v1/cart 200 (id 2): GET, not PUT',
    );
  });

  it('counts by what a body holds, each ended body read once', async () => {
    const { call } = await start(() => [PAY, PAY]);
    at.probe.details = {
      0: { requestHeaders: {}, responseHeaders: {}, requestBody: '{"event":"purchase"}' },
      1: { requestHeaders: {}, responseHeaders: {}, requestBody: '{"event":"view"}' },
    };
    const once = await call('capture_network', {
      action: 'check',
      count: 1,
      has: 'event=purchase',
      timeoutMs: 500,
    });
    expect(once.text).toMatch(/^found 1 in 500 ms:\n0 POST /);
  });

  it('refuses absent with count, either outside check, and a wait whose capture ended under it', async () => {
    const { call } = await start(() => [CART]);
    const both = await refusal(
      call('capture_network', { action: 'check', absent: true, count: 1 }),
    );
    expect(both.message).toBe('absent is count: 0: give one of them');
    expect((await refusal(call('capture_network', { action: 'read', count: 1 }))).message).toBe(
      'absent and count go with check',
    );
    // stopped, or begun anew, between two looks: what that capture lacks is no pass
    const serial = at.device.serial;
    at.probe.read = () => {
      const now = captures.read(serial);
      if (now) captures.write(serial, { ...now, since: now.since + 1 });
      return Promise.resolve({ entries: [] });
    };
    const gone = await refusal(
      call('capture_network', { action: 'check', absent: true, timeoutMs: 1_000 }),
    );
    expect(gone.message).toBe(`the capture on ${serial} ended during the wait`);
    expect(gone.code).toBe('CHECK_FAILED');
  });

  it('is a request step in a flow, none and count=, as a recording writes them', async () => {
    const ctx = context();
    const call = callerOf(ctx);
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const flows = flowsFor(ctx);
    // the run looks past the capture's newest as it began: a payment from before it is none of the run's
    at.probe.entries = [PAY];
    const quiet = await flows.replay(
      at.flowFile('request none "/v1/pay" method=POST timeoutMs=300'),
    );
    expect(quiet.failure?.message).toBeUndefined();
    expect(quiet.passed).toBe(true);
    at.probe.read = ((first) => () => {
      const entries = (first ? [PAY] : [PAY, CART, PAY]).map((e, id) => ({ ...e, id }));
      first = false;
      return Promise.resolve({ entries });
    })(true);
    const paid = await flows.replay(
      at.flowFile('request none "/v1/pay" method=POST timeoutMs=300'),
    );
    expect(paid.failure?.message).toBe(
      '1 request POST /v1/pay after id 0 came, where none may: POST api.test/v1/pay 200 (id 2)',
    );
    at.probe.read = ((first) => () => {
      const entries = (first ? [PAY] : [PAY, CART]).map((e, id) => ({ ...e, id }));
      first = false;
      return Promise.resolve({ entries });
    })(true);
    const once = await flows.replay(at.flowFile('request "/v1/cart" count=1 timeoutMs=300'));
    expect(once.passed).toBe(true);
    for (const [args, seen, line] of [
      [
        { absent: true, method: 'POST', contains: '/v1/pay' },
        [],
        'request "/v1/pay" method=POST none',
      ],
      [{ count: 2, contains: '/v1/cart' }, [CART, CART], 'request "/v1/cart" count=2'],
    ] as const) {
      at.probe.read = () => Promise.resolve({ entries: seen.map((e, id) => ({ ...e, id })) });
      const { text } = await recorded(
        call,
        () => call('capture_network', { action: 'check', timeoutMs: 0, ...args }),
        `${seen.length}.flow`,
      );
      expect(text).toContain(`${line} timeoutMs=0\n`);
    }
  });
});
