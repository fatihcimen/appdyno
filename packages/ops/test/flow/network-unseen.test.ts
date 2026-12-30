import type { NetworkAnswer, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { NOT_TRUSTED } from '../../src/proxy/tunnel.js';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

const CART: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'GET',
  url: 'https://api.test/v1/cart',
  status: 200,
  ms: 40,
  bytes: 20,
};
const OTHER_PROCESS =
  'dev.app runs as a process the probe is not in: its requests since are not seen';

/** What a capture did not look in is no proof that a request was not made. */
describe('a check of a capture that did not see all', () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  const start = async (seen: NetworkEntry[], more: Omit<NetworkAnswer, 'entries'> = {}) => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    at.probe.read = () =>
      Promise.resolve({ entries: seen.map((e, id) => ({ ...e, id })), ...more });
    return {
      check: (args: Record<string, unknown>) =>
        call('capture_network', { action: 'check', timeoutMs: 300, ...args }),
    };
  };

  it('is refused by a way that counts bytes and packets, as it lists no request', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'bytes' });
    at.probe.read = () =>
      Promise.resolve({ entries: [{ direction: 'Received', host: 'uid 10', bytes: 900, id: 0 }] });
    for (const args of [{ absent: true }, { count: 0 }, { contains: '/v1/pay' }]) {
      const none = await refusal(call('capture_network', { action: 'check', ...args }));
      expect(none.code).toBe('UNSUPPORTED');
      expect(none.message).toBe('bytes lists no requests, so no check can look for one in it');
      expect(none.hint).toBe('capture_network paths says which ways list requests');
    }
  });

  it('fails absent and count where the app runs as a process the probe is not in', async () => {
    const { check } = await start([CART], { note: OTHER_PROCESS, lacks: OTHER_PROCESS });
    const none = await refusal(check({ absent: true, contains: '/v1/pay' }));
    expect(none.code).toBe('CHECK_FAILED');
    expect(none.message).toBe(
      `0 requests /v1/pay in 300 ms, and ${OTHER_PROCESS}: none cannot be told`,
    );
    expect(none.hint).toBe(
      'capture_network stop, then start, goes into the app as it runs now; then do the steps again',
    );
    expect((await refusal(check({ count: 1, contains: '/v1/cart' }))).message).toBe(
      `1 request /v1/cart in 300 ms, and ${OTHER_PROCESS}: 1 cannot be told`,
    );
    // a miss says it too, and what did come is found all the same
    expect((await refusal(check({ contains: '/v1/pay' }))).message).toContain(
      `no request /v1/pay in 300 ms, and ${OTHER_PROCESS}; nearest: `,
    );
    expect((await check({ contains: '/v1/cart' })).text).toMatch(/^found: 0 GET /);
  });

  it('says what the app made that the capture cannot see, in a pass and in a miss', async () => {
    const { check } = await start([CART], { unseen: { webview: 1, background: 2 } });
    expect((await check({ absent: true, contains: '/v1/pay' })).text).toBe(
      'none: no request /v1/pay in 300 ms\nnot seen here: 1 web view, 2 background sessions',
    );
    expect((await refusal(check({ contains: '/v1/pay' }))).message).toMatch(
      /its address has no \/v1\/pay; not seen here: 1 web view, 2 background sessions$/,
    );
  });

  it('fails where it names a host read by its host alone, and names such a host elsewhere', async () => {
    const tunnel: NetworkEntry = {
      ...CART,
      method: 'CONNECT',
      url: 'https://pay.test',
      how: 'passed',
    };
    const { check } = await start([CART, tunnel]);
    const why = 'pay.test is read by its host only, as the app takes no certificate of the capture';
    const hint =
      'contains with the whole address, as https://api.example.com/v1/pay, leaves every other host out; capture_network paths says which way reads the app whole';
    const none = await refusal(check({ absent: true, contains: 'pay.test/v1/pay' }));
    expect(none.message).toBe(
      `0 requests pay.test/v1/pay in 300 ms, and ${why}: none cannot be told`,
    );
    expect(none.hint).toBe(hint);
    // a connection carries any number of requests, so it is no count of them
    expect((await refusal(check({ count: 1, contains: 'pay.test' }))).message).toBe(
      `1 request pay.test in 300 ms, and ${why}: 1 cannot be told`,
    );
    expect(
      (await refusal(check({ absent: true, contains: 'pay.test', method: 'POST' }))).message,
    ).toContain(`and ${why}: none cannot be told`);
    expect((await refusal(check({ contains: 'pay.test/v1/pay' }))).message).toContain(
      '; read by host only, as the app takes no certificate of the capture: pay.test',
    );
  });

  const unread = (...hosts: string[]): NetworkEntry[] =>
    hosts.map((h) => ({ ...CART, method: 'CONNECT', url: `https://${h}`, how: 'passed' }));
  const ways = [{ absent: true }, { count: 0 }];

  it.each([
    ['a path, which any host may have', { contains: '/v1/other' }],
    ['a word of one', { contains: 'other' }],
    ['a word with a dot in it, which may be a file', { contains: 'cart.json' }],
    ['no address at all', { method: 'POST' }],
    ['its answer alone', { status: '5xx' }],
    ['its whole address', { contains: 'https://pay.test/v1/other' }],
    ['the start of its address', { contains: 'https://pay', method: 'POST' }],
    ['its host in other letters', { contains: 'https://Pay.test/v1/other' }],
    ['its host at the port it has', { contains: 'https://pay.test:443', method: 'POST' }],
    ['its address at that port', { contains: 'https://pay.test:443/' }],
    ['the start of that port', { contains: 'https://pay.test:44', method: 'POST' }],
    ['the end of its host', { contains: 'ay.test/v1/other' }],
    ['a host that nothing read tells from a path', { contains: 'other.test/v1/other' }],
  ])('tells no count where such a host may have had one: of %s', async (_, asked) => {
    const { check } = await start([CART, ...unread('pay.test')]);
    for (const way of ways)
      expect((await refusal(check({ ...way, ...asked }))).message, JSON.stringify(way)).toMatch(
        /^0 requests .*pay\.test is read by its host only, .*: none cannot be told$/,
      );
  });

  it.each([
    ['another host by its whole address', 'https://other.test/v1/pay'],
    ['a host whose name begins as its own', 'https://pay.test.example/v1/pay'],
    ['its host at another port', 'https://pay.test:8443/v1/pay'],
    ['its host at another port, with no path', 'https://pay.test:8443'],
    ['a host whose name begins as its own, at its port', 'https://pay.tes:443'],
    ['a host the capture reads, at the port it has', 'api.test:443/v1/pay'],
    ['a host the capture reads, by its name', 'api.test/v1/pay'],
    ['a host the capture reads, at its port', 'api.test:8443/v1/pay'],
  ])('tells a count of what is none of its own: %s', async (_, contains) => {
    const more = { ...CART, url: 'https://api.test:8443/v1/cart' };
    const { check } = await start([CART, more, ...unread('pay.test')]);
    for (const way of ways)
      expect((await check({ ...way, contains })).text).toBe(
        `none: no request ${contains} in 300 ms\nread by host only, as the app takes no certificate of the capture: pay.test`,
      );
  });

  it('tells none by the name of a host it reads where another so named at its end is not read', async () => {
    const { check } = await start([CART, ...unread('my-api.test')]);
    expect((await refusal(check({ absent: true, contains: 'api.test/v1/pay' }))).message).toMatch(
      /my-api\.test is read by its host only/,
    );
    expect((await check({ absent: true, contains: 'https://api.test/v1/pay' })).text).toMatch(
      /^none: /,
    );
  });

  it('asks for the whole address only where it was not given', async () => {
    const { check } = await start([CART, ...unread('pay.test')]);
    const none = await refusal(check({ absent: true, contains: 'https://pay.test/v1/pay' }));
    expect(none.hint).toBe('capture_network paths says which way reads the app whole');
  });

  it('counts what came of a host it reads, and names each of those that keep a count from it', async () => {
    const { check } = await start([
      CART,
      ...unread('pay.test', 'ads.test', 'log.test', 'cdn.test'),
    ]);
    expect((await check({ count: 1, contains: 'https://api.test/v1/cart' })).text).toContain(
      'found 1 in 300 ms:',
    );
    expect((await refusal(check({ count: 1, contains: '/v1/cart' }))).message).toContain(
      'pay.test, ads.test, log.test and 1 more are read by their host only',
    );
  });

  it('counts a connection still open to such a host from before the id it looks past', async () => {
    const open: NetworkEntry = {
      ...CART,
      method: 'CONNECT',
      url: 'https://pay.test',
      inFlight: true,
    };
    const refused = { ...CART, method: 'CONNECT', url: 'https://ads.test', error: NOT_TRUSTED };
    const { check } = await start([refused, open, CART]);
    const none = await refusal(check({ absent: true, contains: 'pay.test/v1', after: 2 }));
    expect(none.message).toMatch(/pay\.test is read by its host only/);
    // one that ended before it says nothing of what came after
    expect((await check({ absent: true, contains: 'ads.test/v1', after: 2 })).text).toBe(
      'none: no request ads.test/v1 in 300 ms after id 2\nread by host only, as the app takes no certificate of the capture: pay.test',
    );
  });

  it.each([
    'https://api.test:443/v1/cart',
    'https://API.test/v1/cart',
    'https://api.test:443',
    'api.test:443/v1/cart',
    'Api.Test/v1',
  ])('finds a request by its host in other letters or at the port it has: %s', async (contains) => {
    const { check } = await start([CART]);
    expect((await check({ contains })).text).toMatch(
      /^found: 0 GET https:\/\/api\.test\/v1\/cart /,
    );
    for (const way of ways)
      expect((await refusal(check({ ...way, contains }))).message).toMatch(/^1 request /);
  });

  it.each([
    'https://api.test:443/V1/cart',
    'https://api.tes:443',
    'http://api.test:443/v1/cart',
    'https://api.test:8443/v1/cart',
    'Cart.json',
  ])('and takes no other address for it: %s', async (contains) => {
    const { check } = await start([{ ...CART, url: 'https://api.test/v1/cart.json' }]);
    expect((await check({ absent: true, contains })).text).toMatch(/^none: /);
  });

  it('says of an empty capture that it has none, and never that the app made none', async () => {
    const { check } = await start([]);
    expect((await refusal(check({ contains: '/v1/pay' }))).message).toBe(
      'no request /v1/pay in 300 ms: the capture has none',
    );
  });

  it('says when a request found came before the check, and how a newer one is asked for', async () => {
    const { check } = await start([{ ...CART, at: new Date(Date.now() - 38_000).toISOString() }]);
    expect((await check({ contains: '/v1/cart' })).text).toBe(
      'found: 0 GET https://api.test/v1/cart 200 40 ms 20 B, 38 s before this check; after: 0 waits for a newer one',
    );
  });

  it('says nothing of the kind of one it waited for', async () => {
    const { check } = await start([]);
    let reads = 0;
    at.probe.read = () => Promise.resolve({ entries: ++reads < 4 ? [] : [{ ...CART, id: 0 }] });
    expect((await check({ contains: '/v1/cart', timeoutMs: 5_000 })).text).toBe(
      'found: 0 GET https://api.test/v1/cart 200 40 ms 20 B',
    );
  });
});
