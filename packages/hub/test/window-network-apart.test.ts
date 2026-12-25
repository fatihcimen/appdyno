import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NetworkEntry } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { toldApart } from '../src/window-network-apart.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

const SHOP = join(import.meta.dirname, '../../testing/src/fixtures/shop.har');

const get = (url: string, more: Partial<NetworkEntry> = {}): NetworkEntry => ({
  method: 'GET',
  url,
  ...more,
});
const apart = (...entries: NetworkEntry[]) => toldApart(entries).map((e) => e.apart);

describe('what tells requests of one method and path apart in a list', () => {
  it('is what of their queries differs, and nothing of one alone or of those alike', () => {
    expect(
      apart(
        get('https://a.test/cart?lang=tr&market=34'),
        get('https://a.test/cart?lang=tr&market=06'),
        get('https://a.test/cart?lang=tr&market=34'),
        get('https://a.test/menu?lang=tr&market=34'),
        get('https://b.test/cart?lang=tr&market=34'),
      ),
    ).toEqual(['market=34', 'market=06', 'market=34', undefined, undefined]);
    expect(apart(get('https://a.test/x?a=1'), get('https://a.test/x?a=1'))).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('counts a name one of them lacks, and another method as another request', () => {
    const url = 'https://a.test/list';
    expect(apart(get(url), get(`${url}?page=2`))).toEqual([undefined, 'page=2']);
    expect(apart(get(url), get(`${url}?page=2`, { method: 'POST' }))).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('is never a hidden value, nor one too long to be read at a glance, and no more than two', () => {
    const of = (q: string) => get(`https://a.test/x?${q}`);
    expect(apart(of('token=•••&page=1'), of('token=•••&page=2'))).toEqual(['page=1', 'page=2']);
    expect(apart(of('key=•••'), of('key=b'))).toEqual([undefined, 'key=b']);
    const long = 'a1b2c3d4e5f6a7b8c9d0e1f2';
    expect(apart(of(`cursor=${long}`), of('cursor=1'))).toEqual([undefined, 'cursor=1']);
    expect(apart(of('a=1&b=1&c=1'), of('a=2&b=2&c=2'))).toEqual(['a=1 b=1', 'a=2 b=2']);
  });

  it('reads an address that is none, and a request that went to none, as they are', () => {
    expect(apart(get('not an address'), { host: 'a.test' })).toEqual([undefined, undefined]);
  });
});

describe('the endpoint a listed request is grouped by', () => {
  it('is one for two things of a kind, and none of a request that went to no address', () => {
    const said = toldApart([
      get('https://a.test/orders/81?expand=items'),
      get('https://a.test/orders/82'),
      { host: 'a.test' },
    ]);
    expect(said.map((e) => e.endpoint)).toEqual([
      'GET a.test/orders/{id}',
      'GET a.test/orders/{id}',
      undefined,
    ]);
  });
});

describe('the requests of a HAR file as the Network pane lists them', () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-har-apart-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  async function listed(file: string) {
    const t = setup(new FakeDevice());
    const said: Record<string, unknown>[] = [];
    const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
    const network = windowNetwork(
      t.device,
      t.ctx.policy,
      () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
      sends.call,
      { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder },
    );
    network.onWindow({ op: 'control', name: 'networkHar', file });
    await expect.poll(() => said.some((m) => 'har' in m)).toBe(true);
    await network.end();
    return said.find((m) => 'har' in m)?.entries as Record<string, unknown>[];
  }

  it('say the query that tells them apart, the operation, its errors beside a 200, and the type', async () => {
    const entries = await listed(SHOP);
    const said = (key: string) => entries.flatMap((e) => (key in e ? [[e.id, e[key]]] : []));
    expect(said('apart')).toEqual([
      [2, 'market=34'],
      [3, 'market=06'],
      [4, 'market=34'],
    ]);
    expect(said('operation')).toEqual([
      [5, 'GetCart'],
      [6, 'GetProfile'],
      [15, 'GetCart'],
    ]);
    expect(said('graphqlErrors')).toEqual([[15, true]]);
    expect(entries[15]).toMatchObject({ status: 200 });
    // each says the endpoint it is grouped by: a GraphQL one's has its operation
    expect(entries.map((e) => e.endpoint).filter((k) => String(k).includes('·'))).toEqual([
      'POST api.shop.test/graphql · GetCart',
      'POST api.shop.test/graphql · GetProfile',
      'POST api.shop.test/graphql · GetCart',
    ]);
    // a type is of what came back: none of an answer that held nothing, or never came
    expect(said('mime').map(([id]) => id)).toEqual([0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14, 15]);
    expect(entries[13]).toMatchObject({ mime: 'text/plain' });
  });

  it('name no operation of a request whose body the file left out', async () => {
    const file = join(state, 'bare.har');
    const request = { method: 'POST', url: 'https://api.test/graphql' };
    const entries = [{ request, response: { status: 200 } }];
    writeFileSync(file, JSON.stringify({ log: { version: '1.2', entries } }));
    expect((await listed(file))[0]).not.toHaveProperty('operation');
  });
});
