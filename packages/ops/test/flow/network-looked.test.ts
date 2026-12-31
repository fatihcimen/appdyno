import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

const CART: NetworkEntry = {
  at: '2026-01-01T00:00:01.000Z',
  method: 'POST',
  url: 'https://api.test/v1/cart',
  status: 200,
  ms: 40,
  bytes: 20,
};
const kept = (more: Partial<NetworkDetail>): NetworkDetail => ({
  requestHeaders: { 'X-Trace-Id': 'abc' },
  responseHeaders: {},
  ...more,
});

/** An answer says where it looked and what was not kept, so that none found is no proof of none. */
describe('what a capture says it did not look in', () => {
  const at = probeSetup();
  const { context } = at.helpers;
  const start = async (args: Record<string, unknown> = { bodies: true }) => {
    const call = callerOf(context());
    const started = await call('capture_network', { action: 'start', via: 'probe', ...args });
    return {
      started: started.text,
      read: async (more: Record<string, unknown>) =>
        (await call('capture_network', { action: 'read', ...more })).text,
    };
  };

  it('is the bodies, where it was started with none kept', async () => {
    expect((await start({ bodies: false })).started).toContain(
      'capturing by probe: dev.app was restarted with it\nbodies are not kept, for a read by id, has, path, shape or diff: appdyno capture-network start --bodies keeps them from then on\nforeground: dev.app\n',
    );
  });

  it('is nothing where it keeps them', async () => {
    expect((await start()).started).toMatch(
      /^capturing by probe: dev\.app was restarted with it\nforeground: dev\.app\n/,
    );
  });

  it('is all but the addresses for contains, where it finds none', async () => {
    const { read } = await start();
    at.probe.entries = [
      CART,
      { ...CART, method: 'CONNECT', url: 'https://pay.test', how: 'passed' },
    ];
    const none = await read({ contains: 'abc' });
    expect(none).toMatch(/^0 of 0 that match, of 2 from probe/);
    expect(none).toContain(
      '\ncontains looked in the addresses alone: has looks in headers and bodies',
    );
    expect(none).toContain(
      '\nread by host only, as the app takes no certificate of the capture: pay.test',
    );
    // where the address is there and the method is not, contains missed nothing
    const method = await read({ contains: '/v1/cart', method: 'PUT' });
    expect(method).not.toContain('contains looked in');
    expect(method).toContain('read by host only');
    expect(await read({ contains: '/v1/cart' })).not.toMatch(/looked in|read by host only/);
  });

  it('is the rest of a request for has, where it was told one part and finds none', async () => {
    const { read } = await start();
    at.probe.entries = [CART];
    at.probe.details = {
      0: kept({ requestBody: '{"id":7}', responseBody: '{"error":"sold out"}' }),
    };
    const rest = 'alone; with no word before it, has looks in all of a request';
    expect(await read({ has: 'request: sold out' })).toContain(
      `\nhas looked in the requests' bodies ${rest}`,
    );
    expect(await read({ has: 'response: abc' })).toContain(
      `\nhas looked in the answers' bodies ${rest}`,
    );
    expect(await read({ has: 'header: sold out' })).toContain(
      `\nhas looked in the headers ${rest}`,
    );
    // with no part named it looked in all of it, and has nothing to say
    for (const has of ['id=7', 'sold out', 'abc', 'no such words'])
      expect(await read({ has }), has).not.toContain('has looked in');
  });

  it('is the headers and bodies of a request that diff has none kept of', async () => {
    const { read } = await start();
    at.probe.entries = [CART, CART, CART];
    at.probe.details = { 0: kept({ requestBody: 'a' }), 1: kept({ requestBody: 'a' }) };
    expect((await read({ id: 1, diff: 0 })).split('\n').slice(1)).toEqual([
      '0 → 1: no difference in address, status, query, headers or bodies',
    ]);
    expect((await read({ id: 2, diff: 0 })).split('\n').slice(1)).toEqual([
      '0 → 2: no difference in address, status or query',
      'the headers and bodies of 2 were not kept, so none is compared',
    ]);
  });

  it('is a request body that shape found not kept', async () => {
    const { read } = await start();
    at.probe.entries = [CART, CART];
    at.probe.details = {
      0: kept({ requestBodySize: 900, responseBody: '{"ok":true}' }),
      1: kept({ responseBody: '{"ok":true}' }),
    };
    expect((await read({ id: 0, shape: true })).split('\n').slice(1)).toEqual([
      'the request body was not kept, or is no text',
      'response body shape: {ok: boolean}',
    ]);
    // one that sent no body has none to say it of
    expect((await read({ id: 1, shape: true })).split('\n').slice(1)).toEqual([
      'response body shape: {ok: boolean}',
    ]);
  });

  it('is the rest of a body cut, by the capture or by the answer', async () => {
    const { read } = await start();
    at.probe.entries = [CART, CART];
    at.probe.details = {
      0: kept({ requestBody: 'x'.repeat(5_000), requestBodySize: 5_000 }),
      1: kept({ responseBody: 'y'.repeat(65_536), responseBodySize: 90_000 }),
    };
    expect(await read({ id: 0 })).toContain(
      'request body (5000 B, its first 4000 characters; save has it all):',
    );
    expect(await read({ id: 1 })).toContain(
      'response body (90000 B, its first 4000 characters of the 65536 B kept; save has those):',
    );
  });

  it('is a request not kept, with no word of bodies: true where the capture has them on', async () => {
    const { read } = await start();
    at.probe.entries = [
      CART,
      { ...CART, method: 'CONNECT', url: 'https://pay.test', how: 'passed' },
    ];
    expect(await read({ id: 0 })).toBe(
      '0 POST https://api.test/v1/cart 200 40 ms 20 B\nits headers and bodies were not kept',
    );
    expect(await read({ id: 1 })).toMatch(
      /\nit passed unread: its host is all that is known of it$/,
    );
  });

  it('is that bodies: true keeps them, where the capture has them off', async () => {
    const { read } = await start({ bodies: false });
    at.probe.entries = [CART];
    expect(await read({ id: 0 })).toMatch(
      /\nits headers and bodies were not kept: appdyno capture-network start --bodies keeps them from then on$/,
    );
  });
});
