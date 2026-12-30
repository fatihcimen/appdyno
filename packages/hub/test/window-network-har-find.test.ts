import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { HAR_CHANGED, HAR_UNREAD } from '../src/window-network-har.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

/** A shop's 16 requests: three checkouts, the second a 500 with its trace in a header and its code in its body. */
const SHOP = join(import.meta.dirname, '../../testing/src/fixtures/shop.har');

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-har-find-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

type Found = {
  inside: Record<string, string>[];
  sought: { words: string };
  bare?: number;
  unread?: boolean;
};

/** A window's Network pane with a HAR file open in it. */
async function opened(file: string) {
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
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  const found = () => said.filter((m) => 'inside' in m) as Found[];
  control({ name: 'networkHar', file });
  await expect.poll(() => said.some((m) => 'har' in m)).toBe(true);
  /** What a search finds, once it is told. */
  const find = async (words: string) => {
    control({ name: 'networkFind', words });
    await expect.poll(() => found().at(-1)?.sought.words).toBe(words);
    return must(found().at(-1), 'what it found');
  };
  return { said, network, control, found, find };
}

const harOf = (entries: object[]) => JSON.stringify({ log: { version: '1.2', entries } });

describe('a search in a HAR file open in the Network pane', () => {
  it('finds a trace in a header and a code in a body, in the same request, and says which part held it', async () => {
    const p = await opened(SHOP);
    const trace = await p.find('trace-09');
    expect(trace.inside).toEqual([{ 8: 'gotHeaders' }]);
    expect(trace).not.toHaveProperty('unread');
    expect((await p.find('CARD_DECLINED_DEMO')).inside).toEqual([{ 8: 'got' }]);
    expect((await p.find('needle-end-500')).inside).toEqual([{ 14: 'got' }]);
    expect((await p.find('operationName GetProfile')).inside[1]).toEqual({ 6: 'got' });
    await p.network.end();
  });

  it('finds each word on its own, in any case and without its marks', async () => {
    const p = await opened(SHOP);
    expect((await p.find('TRACE-09 card_declined_demo nowhere')).inside).toEqual([
      { 8: 'gotHeaders' },
      { 8: 'got' },
      {},
    ]);
    await p.network.end();
  });

  it('never finds a request by what its card hides', async () => {
    const file = join(state, 'secret.har');
    const request = {
      method: 'POST',
      url: 'https://api.test/login',
      headers: [{ name: 'Authorization', value: 'Bearer abcdefgh12345678' }],
      postData: { mimeType: 'application/json', text: '{"user":"grace","password":"hunter2"}' },
    };
    writeFileSync(file, harOf([{ request, response: { status: 200 } }]));
    const p = await opened(file);
    expect((await p.find('abcdefgh12345678')).inside).toEqual([{}]);
    expect((await p.find('hunter2')).inside).toEqual([{}]);
    expect((await p.find('grace')).inside).toEqual([{ 0: 'sent' }]);
    await p.network.end();
  });

  it('hides a credential in a query and in why a request failed, in the list and on its card', async () => {
    const file = join(state, 'failed.har');
    const request = { method: 'GET', url: 'https://api.test/pay?token=abc123secret&page=2' };
    const _error = 'connect failed: https://api.test/pay?token=abc123secret';
    writeFileSync(
      file,
      harOf([
        { request, _error },
        { request, response: { status: 200 } },
      ]),
    );
    const p = await opened(file);
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => p.said.some((m) => 'detail' in m)).toBe(true);
    p.control({ name: 'networkCompare', id: 1, diff: 0 });
    await expect.poll(() => p.said.some((m) => 'compare' in m)).toBe(true);
    const told = JSON.stringify(p.said);
    expect(told).toContain('connect failed');
    expect(told).toContain('page=2');
    expect(told).not.toContain('abc123secret');
    await p.network.end();
  });

  it('counts the requests whose bodies the file left out, as nothing in those could be looked in', async () => {
    const file = join(state, 'bare.har');
    const request = { method: 'GET', url: 'https://api.test/a' };
    const answered = (content: object) => ({ request, response: { status: 200, content } });
    writeFileSync(
      file,
      harOf([answered({ size: 900 }), answered({}), answered({ size: 2, text: '{}' })]),
    );
    const p = await opened(file);
    // of the second it does not say either that there was none
    expect(await p.find('anything')).toMatchObject({ inside: [{}], bare: 2 });
    await p.network.end();
  });

  it('tells the last search alone, and none of a file that closed', async () => {
    const p = await opened(SHOP);
    p.control({ name: 'networkFind', words: 'trace-09' });
    p.control({ name: 'networkFind', words: 'CARD_DECLINED_DEMO' });
    await expect.poll(() => p.found().length).toBe(1);
    expect(p.found()[0]?.sought.words).toBe('CARD_DECLINED_DEMO');
    p.control({ name: 'networkFind', words: 'trace-09' });
    p.control({ name: 'networkHar' });
    p.control({ name: 'networkFind', words: 'trace-09' });
    await new Promise((r) => setTimeout(r, 150));
    expect(p.found()).toHaveLength(1);
    await p.network.end();
  });

  it('looks in no file that changed since it was opened, and says so, the search done', async () => {
    const file = join(state, 'shop.har');
    copyFileSync(SHOP, file);
    const p = await opened(file);
    writeFileSync(file, harOf([]));
    expect(await p.find('trace-09')).toMatchObject({ inside: [], unread: true });
    expect(p.said.filter((m) => m.op === 'answer').at(-1)).toMatchObject({ text: HAR_CHANGED });
    await p.network.end();
  });

  it('says a search that could not read the file, rather than that nothing matched', async () => {
    const file = join(state, 'shop.har');
    copyFileSync(SHOP, file);
    // a whole second, as the file is written again in the same one and its size kept: it reads as unchanged
    const then = new Date(2026, 0, 1);
    utimesSync(file, then, then);
    const p = await opened(file);
    writeFileSync(file, readFileSync(file, 'utf8').replace('"method": ', '"method"; '));
    utimesSync(file, then, then);
    expect(await p.find('trace-09')).toMatchObject({ inside: [], unread: true });
    expect(p.said.filter((m) => m.op === 'answer').at(-1)).toMatchObject({
      ok: false,
      text: HAR_UNREAD,
    });
    await p.network.end();
  });

  it('drops a request read whole for a file that closed, or that another took the place of', async () => {
    const other = join(state, 'other.har');
    copyFileSync(SHOP, other);
    const p = await opened(SHOP);
    p.control({ name: 'networkDetail', id: 8 });
    p.control({ name: 'networkCompare', id: 9, diff: 8 });
    p.control({ name: 'networkHar' });
    await new Promise((r) => setTimeout(r, 150));
    expect(p.said.filter((m) => 'detail' in m || 'compare' in m)).toEqual([]);
    expect(p.said.filter((m) => m.op === 'answer' && m.ok === false)).toEqual([]);
    await p.network.end();
  });
});
