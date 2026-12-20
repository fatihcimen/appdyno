import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { opCaller, checkedOps } from '@appdyno/testing/calls.js';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';

/** A shop's session: 16 requests to four hosts, a checkout refused, failed and taken, a timeout, and GraphQL. */
const SHOP = readFileSync(join(import.meta.dirname, '../../testing/src/fixtures/shop.har'), 'utf8');

/** `capture_network` as a client calls it, with no capture on its device, and the shop's session in a file. */
function shop(text = SHOP) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-har-read-'));
  const har = join(dir, 'shop.har');
  writeFileSync(har, text);
  const device = new FakeDevice(`har-${dir.slice(-6)}`);
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, writeDirs: [dir] },
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial },
  );
  const call = opCaller(checkedOps(ctx));
  const network = (args: Record<string, unknown>) => call('capture_network', { har, ...args });
  return { dir, har, device, network };
}

describe('a check of a HAR file', () => {
  it('fails where the file holds a request that must be absent, and names it', async () => {
    const r = await shop().network({ action: 'check', contains: 'checkout', absent: true });
    expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    expect(r.text).toContain('(id 7)');
  });

  it.each([
    ['one that is not there', { contains: 'not-in-this-file', count: 1 }],
    ['fewer than it holds', { contains: 'checkout', count: 2 }],
    ['more than it holds', { contains: 'checkout', count: 4 }],
    ['any, where none fits', { contains: 'not-in-this-file' }],
  ])('fails on a count of %s', async (_, asked) => {
    const r = await shop().network({ action: 'check', ...asked });
    expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
  });

  it('passes on what the file holds, by its ids, and waits for nothing', async () => {
    const { network } = shop();
    const began = Date.now();
    const three = await network({ action: 'check', contains: 'checkout', count: 3 });
    expect(three.error).toBe(false);
    expect(three.data.entries?.map((e) => [e.id, e.status])).toEqual([
      [7, 401],
      [8, 500],
      [9, 201],
    ]);
    const none = await network({ action: 'check', contains: 'not-in-this-file', absent: true });
    expect(none).toMatchObject({ error: false, data: { entries: [] } });
    const one = await network({ action: 'check', contains: 'checkout', status: '5xx' });
    expect(one.data.entries?.map((e) => e.id)).toEqual([8]);
    expect(Date.now() - began).toBeLessThan(2_000);
  });
});

describe('what does not go with a HAR file', () => {
  it.each([
    ['another action', { action: 'stop' }],
    ['a rule, which takes from', { action: 'mock' }],
    ['a check by id', { action: 'check', id: 8 }],
    ['absent and a count at once', { action: 'check', absent: true, count: 0 }],
    ['a count of a read', { action: 'read', count: 3 }],
    ['words of a body to check', { action: 'check', has: 'response: code=CARD_DECLINED_DEMO' }],
    ['a value of a body', { action: 'read', id: 8, path: 'code' }],
    ['two requests compared', { action: 'read', id: 9, diff: 8 }],
  ])('is refused, as %s', async (_, args) => {
    const r = await shop().network(args);
    expect(r).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
  });
});

describe('one request of a HAR file by its id', () => {
  it.each([
    [0, 'https://api.shop.test/v1/bootstrap', 200],
    [8, 'https://api.shop.test/v1/checkout', 500],
  ])('gives the line of request %i, and it alone', async (id, url, status) => {
    const { network, har } = shop();
    const r = await network({ action: 'read', id });
    expect(r.error).toBe(false);
    expect(r.data.entries).toMatchObject([{ id, url, status }]);
    // what the file holds of it no tool repeats
    expect(r.text.split('\n')).toEqual([
      expect.stringMatching(new RegExp(`^${id} (GET|POST) ${url} ${status} `)),
      `its headers and bodies are in ${har}, which is JSON`,
    ]);
  });

  it('refuses one past its end', async () => {
    const r = await shop().network({ action: 'read', id: 51 });
    expect(r).toMatchObject({ error: true, data: { code: 'NOT_FOUND' } });
    expect(r.text).toContain('has 16');
  });

  it('gives the ids a read of one takes in its list', async () => {
    const { network } = shop();
    const list = await network({ action: 'read', contains: 'checkout' });
    expect(list.data.entries?.map((e) => e.id)).toEqual([7, 8, 9]);
    expect(list.text).toMatch(/^8 POST https:\/\/api\.shop\.test\/v1\/checkout 500/m);
    const after = await network({ action: 'read', after: 8, contains: 'checkout' });
    expect(after.data.entries?.map((e) => e.id)).toEqual([9]);
  });
});
