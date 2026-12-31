import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-live-find-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const ids = (of: { id: number }[] | undefined) => of?.map((e) => e.id);

describe('a search in a capture that runs', () => {
  it('finds a trace in a header and a code in a body, of a request the list has no room for', async () => {
    const p = running(250, (id) => ({ responseBody: id === 12 ? '{"code":"CARD_DECLINED"}' : '' }));
    const trace = await p.find('trace-12');
    // 120 to 129 have the same start, and are in the list
    expect(ids(trace.found)).toEqual([12, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129]);
    expect(trace.inside?.[0]).toMatchObject({ 12: 'gotHeaders', 129: 'gotHeaders' });
    expect(trace).toMatchObject({ matched: 11 });
    const code = await p.find('card_declined');
    expect(ids(code.found)).toEqual([12]);
    expect(code).toMatchObject({ inside: [{ 12: 'got' }], matched: 1 });
    expect(code).not.toHaveProperty('unread');
    await p.network.end();
  });

  it('takes each word from wherever in the request it stands', async () => {
    const p = running(250, (id) => ({ requestBody: id % 2 ? '{"user":"ada"}' : '{"user":"bob"}' }));
    // a method, a part of an address in another case and a word of the body sent
    const both = await p.find('POST ITEM/0 bob');
    expect(ids(both.found)).toEqual([0]);
    expect(both).toMatchObject({ matched: 1, inside: [{}, {}, { 0: 'sent' }] });
    await p.network.end();
  });

  it('never finds a request by what its card hides', async () => {
    const p = running(3, () => ({
      requestHeaders: { Authorization: 'Bearer abcdefgh12345678' },
      requestBody: '{"user":"grace","password":"hunter2"}',
    }));
    expect(await p.find('abcdefgh12345678')).toMatchObject({ found: [], inside: [{}] });
    expect(await p.find('hunter2')).toMatchObject({ found: [], inside: [{}] });
    expect((await p.find('grace')).inside).toEqual([{ 0: 'sent', 1: 'sent', 2: 'sent' }]);
    await p.network.end();
  });

  it('reads a request that ended once, however often the list is read, and those since', async () => {
    const p = running(3);
    await p.find('trace-9');
    expect(p.asked.flat().sort()).toEqual([0, 1, 2]);
    p.entries.push({ id: 9, method: 'GET', url: 'https://a.test/new', status: 200, ms: 1 });
    p.control({ name: 'networkRead' });
    await expect.poll(() => ids(p.last().found)).toEqual([9]);
    expect(p.last()).toMatchObject({ inside: [{ 9: 'gotHeaders' }] });
    expect(p.asked.flat().filter((id) => id !== 9)).toHaveLength(3);
    await p.network.end();
  });

  it("looks in an open socket's messages, again as more of them come", async () => {
    const at = new Date(0).toISOString();
    const messages = [{ at, dir: 'in' as const, type: 'text' as const, bytes: 5, text: 'hello' }];
    const p = running(2, (id) => (id === 1 ? { messages } : {}), {
      more: (id) => (id === 1 ? { inFlight: true, kind: 'ws', messages: { in: 1, out: 0 } } : {}),
    });
    expect((await p.find('goodbye')).inside).toEqual([{}]);
    messages.push({ at, dir: 'in', type: 'text', bytes: 7, text: 'goodbye' });
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().inside).toEqual([{ 1: 'messages' }]);
    await p.network.end();
  });

  it('counts the requests kept only in part, which may have what was looked for', async () => {
    const p = running(4, (id) =>
      id === 0 ? undefined : id === 1 ? { responseBodySize: 90_000, responseBody: 'cut' } : {},
    );
    expect(await p.find('anything')).toMatchObject({ partly: 2 });
    await p.network.end();
  });

  it('finds a GraphQL answer with errors among the problems, by its operation and in a capture that ended too', async () => {
    const cart = (id: number) => ({
      requestBody: '{"operationName":"GetCart","query":"{ cart }"}',
      responseBody: id === 2 ? '{"errors":[{"message":"sold out"}]}' : '{"data":{}}',
    });
    const p = running(5, cart, {
      more: (id) => ({
        method: 'POST',
        url: 'https://a.test/graphql',
        ...(id === 3 && { status: 500, how: 'delayed' }),
        ...(id === 4 && { status: 500, how: 'changed', made: true }),
      }),
    });
    const counts = { total: 5, failed: 2, graphql: 1, hosts: { 'a.test': [5, 2] } };
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.list().counts).toMatchObject(counts);
    const found = async () => [
      ids((await p.find('', true)).found),
      ids((await p.find('getcart', true)).found),
      ids((await p.find('problems')).found),
      ids((await p.find('failed')).found),
    ];
    const all = [2, 3];
    expect(await found()).toEqual([all, all, all, all]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    expect(p.list().counts).toMatchObject(counts);
    expect(await found()).toEqual([all, all, all, all]);
    expect((await p.find('getcart', true)).found).toMatchObject([
      { id: 2, operation: 'GetCart', graphqlErrors: true },
      { id: 3, operation: 'GetCart' },
    ]);
  });

  it('says how many requests hold the words where no problem does, with each body read once', async () => {
    const p = running(250, (id) => ({ responseBody: id < 3 ? '{"code":"SOLD_OUT"}' : '' }), {
      more: (id) => (id === 100 ? { status: 500 } : {}),
    });
    // past the latest the list holds, which could not count them
    expect(await p.find('sold_out', true)).toMatchObject({ found: [], matched: 0, others: 3 });
    expect(p.asked.flat()).toHaveLength(250);
    // a problem has them, all are asked for, or nothing holds a word: there is nothing more to say
    expect(await p.find('trace-100', true)).not.toHaveProperty('others');
    expect(await p.find('sold_out')).not.toHaveProperty('others');
    expect(await p.find('nowhere', true)).not.toHaveProperty('others');
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    expect(await p.find('sold_out', true)).toMatchObject({ found: [], matched: 0, others: 3 });
    expect(await p.find('sold_out')).not.toHaveProperty('others');
  });

  it('looks for words typed while it looked for others on their own', async () => {
    const p = running(3);
    const many = p.source.detailMany?.bind(p.source);
    let held: (() => void) | undefined;
    p.source.detailMany = (...args) =>
      held
        ? many?.(...args)
        : new Promise((done) => (held = () => done(many?.(...args) ?? new Map())));
    p.control({ name: 'networkFind', words: 'trace-1' });
    await expect.poll(() => held).toBeDefined();
    p.control({ name: 'networkFind', words: 'trace-2' });
    held?.();
    await expect.poll(() => p.last().sought).toEqual({ words: 'trace-2' });
    expect(p.last()).toMatchObject({ inside: [{ 2: 'gotHeaders' }], matched: 1 });
    await p.network.end();
  });

  it('looks in the addresses alone where the capture keeps no headers and bodies', async () => {
    const p = running(250, undefined, { bodies: false });
    const found = await p.find('item/12');
    expect(ids(found.found)?.[0]).toBe(12);
    expect(found).not.toHaveProperty('inside');
    expect(p.asked).toEqual([]);
    await p.network.end();
  });

  it('says a search whose bodies could not be read, and still tells the list', async () => {
    const p = running(3);
    p.source.detailMany = () => Promise.reject(new Error("the capture's folder is gone"));
    const found = await p.find('item/2');
    expect(found).toMatchObject({ unread: true });
    expect(found.entries).toHaveLength(3);
    expect(ids(found.found)).toEqual([2]);
    await p.network.end();
  });
});
