import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, opsFor, ServerContext, textOf } from '../src/index.js';
import { captures } from '../src/network-capture.js';

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-har-')));
});
afterEach(() => vi.unstubAllEnvs());

const har = fileURLToPath(import.meta.resolve('@appdyno/testing/fixtures/shop.har'));

/** A server with no device it may drive: nothing is connected, or no driver could even list. */
function server(list: DeviceProvider['list']) {
  const asked = vi.fn(list);
  const open = vi.fn(() => {
    throw new Error('a file needs no device opened');
  });
  const op = opsFor(
    new ServerContext(DEFAULT_POLICY, [{ list: asked, handles: () => true, open }]),
  ).capture_network;
  if (!op) throw new Error('no capture_network');
  return { asked, open, call: (args: Record<string, unknown>) => op.handler({ har, ...args }) };
}

describe.each([
  ['with no device connected', () => Promise.resolve([])],
  ['where no driver can list one', () => Promise.reject(new DeviceError('INTERNAL', 'it is down'))],
])('a HAR file read %s', (_, list) => {
  it('gives its requests, and asks for no device', async () => {
    const { asked, open, call } = server(list);
    const three = textOf((await call({ action: 'read', contains: 'checkout' })).blocks);
    expect(three.match(/POST .*\/v1\/checkout/g)).toHaveLength(3);
    const one = textOf((await call({ action: 'read', id: 8 })).blocks);
    expect(one).toMatch(/^8 POST https:\/\/api\.shop\.test\/v1\/checkout 500 /);
    expect(one).toContain('"code":"CARD_DECLINED_DEMO"');
    const found = textOf((await call({ action: 'read', has: 'CARD_DECLINED_DEMO' })).blocks);
    expect(found).toMatch(/^1 of 1 that match, of 16 /);
    expect(asked).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('is checked: what it holds passes, and what it does not fails as the check it is', async () => {
    const { call } = server(list);
    await expect(call({ action: 'check', contains: 'checkout', count: 3 })).resolves.toBeDefined();
    for (const wrong of [{ absent: true }, { count: 2 }])
      await expect(call({ action: 'check', contains: 'checkout', ...wrong })).rejects.toMatchObject(
        {
          code: 'CHECK_FAILED',
        },
      );
  });

  it('is read whole where a capture by a person’s proxy is kept of a device that is gone', async () => {
    captures.write('R58M', { via: 'proxy', since: Date.now(), proxy: '10.0.0.2:8888' });
    const { open, call } = server(list);
    const { data } = await call({ action: 'read' });
    expect((data as { entries: unknown[] }).entries).toHaveLength(16);
    expect(open).not.toHaveBeenCalled();
  });

  it('is refused for what is wrong in the call, and not for want of a device', async () => {
    const { call } = server(list);
    for (const wrong of [{ count: 1 }, { strict: true }, { path: 'a' }])
      await expect(call({ action: 'read', ...wrong })).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
      });
  });
});

describe('a HAR file read on a server started with no device, beside the one device there is', () => {
  it('leaves out what came before a capture by a person’s proxy began on it, as that proxy’s export', async () => {
    captures.write('R58M', {
      via: 'proxy',
      since: Date.parse('2026-12-19T16:00:03.000Z'),
      proxy: '10.0.0.2:8888',
    });
    const { asked, open, call } = server(() =>
      Promise.resolve([{ serial: 'R58M', state: 'device', ready: true }]),
    );
    const { data } = await call({ action: 'read' });
    const note = '8 from before 2026-12-19T16:00:03.000Z, when the capture began, left out';
    expect(data).toMatchObject({ note });
    expect((data as { entries: { id: number }[] }).entries.map((e) => e.id)).toEqual([
      8, 9, 10, 11, 12, 13, 14, 15,
    ]);
    // the first request came before the capture, so it is not there for a check, which says what it left out
    const none = await call({ action: 'check', contains: 'bootstrap', absent: true });
    expect(textOf(none.blocks)).toContain(note);
    expect(asked).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
