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

describe('what went wrong in a HAR file', () => {
  it('keeps a request that got no answer apart from one a server refused', async () => {
    const { network } = shop();
    const failed = await network({ action: 'read', status: 'failed' });
    expect(failed.data.entries).toMatchObject([
      { id: 10, status: 0, ms: 5000, error: 'The request timed out' },
    ]);
    const one = await network({ action: 'read', id: 10 });
    expect(one.text).toMatch(
      /^10 GET \S+\/v1\/delivery 5000 ms 0 B failed: The request timed out$/m,
    );
    const refused = await network({ action: 'read', status: '4xx' });
    expect(refused.data.entries?.map((e) => e.status)).toEqual([401, 429]);
    expect(refused.data.entries?.every((e) => e.error === undefined)).toBe(true);
  });

  it('says only that no answer came where the file gives no reason, and nothing of an empty answer', async () => {
    const one = (id: number, response: object | undefined, more: object = {}) => ({
      startedDateTime: `2026-01-01T00:00:0${id}.000Z`,
      time: 5,
      request: { method: 'GET', url: `https://a.test/${id}` },
      ...(response && { response }),
      ...more,
    });
    const { network } = shop(
      JSON.stringify({
        log: {
          entries: [
            one(0, { status: 0 }),
            one(1, undefined),
            one(2, { status: 204, content: { size: 0 } }),
            one(3, { status: 0, _error: 'net::ERR_ABORTED' }),
            one(4, { status: -1 }, { _error: `${'x'.repeat(400)}\nat line 2` }),
            one(5, { status: 0 }, { _error: 'no route to https://a.test/?token=abc123' }),
            one(6, { status: 500 }, { _error: '' }),
          ],
        },
      }),
    );
    const { data, text } = await network({ action: 'read', contains: 'a.test' });
    expect(data.entries?.map((e) => e.error?.slice(0, 30))).toEqual([
      'no answer came',
      'no answer came',
      undefined,
      'net::ERR_ABORTED',
      'x'.repeat(30),
      'no route to https://a.test/?to',
      undefined,
    ]);
    expect(data.entries?.[4]?.error).toHaveLength(200);
    expect(text).not.toContain('abc123');
  });

  it("marks a GraphQL answer's errors beside its 200, by its operation, and calls it no failure", async () => {
    const { network } = shop();
    const list = await network({ action: 'read' });
    expect(list.text).toMatch(/^ {2}5 POST \/graphql · GetCart 200 96 ms 29 B$/m);
    expect(list.text).toMatch(/^ {2}6 POST \/graphql · GetProfile 200/m);
    expect(list.text).toMatch(/^ {2}15 POST \/graphql · GetCart, GraphQL errors 200 96 ms 59 B$/m);
    expect(list.data.entries?.at(-1)).toMatchObject({ id: 15, status: 200 });
    expect(list.data.entries?.at(-1)?.error).toBeUndefined();
  });
});
