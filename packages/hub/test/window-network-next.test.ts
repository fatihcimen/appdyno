import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { must, type NetworkDetail, type NetworkEntry, type NetworkMessage } from '@appdyno/core';
import { captures } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-next-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

type Pane = ReturnType<typeof running>;
const ids = (of: { id: number }[] | undefined) => of?.map((e) => e.id);
const serialOf = (p: Pane) => p.t.device.serial;
const read = (p: Pane) => p.after(() => p.control({ name: 'networkRead' }), true);

/** An agent's capture begins in place of the one there is, which it ended: it numbers its requests from the start. */
const another = (p: Pane, more: object = {}) => {
  const was = must(captures.read(serialOf(p)), 'the capture');
  captures.write(serialOf(p), { ...was, since: was.since + 1000, ...more });
};
/** The window's own stop, once the pane is told of it. */
const stopped = async (p: Pane) => {
  p.control({ name: 'networkStop' });
  await expect.poll(() => p.list().capturing).toBe(false);
  return p.list();
};
const watch = (p: Pane, on: boolean) =>
  p.network.onWindow({ op: 'paneWatch', pane: 'network', on });

describe('a capture an agent began in place of the one a window started', () => {
  it('goes on as the window closes: the window ends its own alone', async () => {
    const p = running(1);
    await stopped(p);
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => captures.read(serialOf(p))?.via).toBe('probe');
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Capture started' });
    another(p);
    const theirs = must(captures.read(serialOf(p)), 'the capture').since;
    await p.network.end();
    expect(captures.read(serialOf(p))?.since).toBe(theirs);
  });

  it('is listed from its first request, though the one before it was cleared', async () => {
    const p = running(4);
    await read(p);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([]);
    another(p);
    expect(ids((await read(p)).entries)).toEqual([0, 1, 2, 3]);
    expect(p.list()).toMatchObject({ total: 4, counts: { total: 4 } });
    expect((await p.find('trace-2')).inside).toEqual([{ 2: 'gotHeaders' }]);
    await p.network.end();
  });

  it('has none of what was kept of the one before, a trace that lists nothing till it ends among them', async () => {
    const p = running(4);
    await read(p);
    await p.after(() => p.control({ name: 'networkPin', ids: [2], on: true }));
    another(p, { via: 'trace' });
    const told = await read(p);
    expect(told).toMatchObject({ capturing: 'trace', entries: [] });
    expect(told).not.toHaveProperty('pins');
    expect(told).not.toHaveProperty('past');
    await p.network.end();
  });
});

describe('what stands of a capture that ended', () => {
  it('is told again as the pane shows again, though an agent ended it and nothing was kept', async () => {
    const p = running(3);
    await read(p);
    captures.remove(serialOf(p));
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, was: 'probe' });
    watch(p, false);
    const again = await p.after(() => watch(p, true));
    expect(again).toMatchObject({ capturing: false, was: 'probe', total: 3 });
    expect(ids(again.entries)).toEqual([0, 1, 2]);
    // nothing of it can be read whole, which it does not say it can
    expect(again).not.toHaveProperty('kept');
    expect(again).not.toHaveProperty('bodies');
    // and it goes with Clear List
    const cleared = await p.after(() => p.control({ name: 'networkClear' }));
    expect(cleared).toMatchObject({ capturing: false });
    expect(cleared).not.toHaveProperty('entries');
    expect(cleared).not.toHaveProperty('was');
  });

  it('is not told once another capture began, though that one ended before it was read', async () => {
    const p = running(3);
    await read(p);
    another(p);
    p.source.read = () => Promise.reject(new Error('EISDIR'));
    await p.after(() => watch(p, true));
    captures.remove(serialOf(p));
    watch(p, false);
    const again = await p.after(() => watch(p, true));
    expect(again).toMatchObject({ capturing: false });
    expect(again).not.toHaveProperty('entries');
  });
});

describe('a search in a capture a window stopped', () => {
  it('finds a request the list has no room for, in its headers and in its address, and counts them all', async () => {
    const p = running(250);
    expect(ids((await stopped(p)).entries)?.[0]).toBe(50);
    const trace = await p.find('trace-12');
    expect(trace.inside?.[0]).toMatchObject({ 12: 'gotHeaders', 129: 'gotHeaders' });
    expect(ids(trace.found)).toEqual([12, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129]);
    expect(trace).toMatchObject({ matched: 11 });
    expect(trace.found?.[0]).toMatchObject({ endpoint: 'GET a.test/item/{id}' });
    expect(ids((await p.find('post item/0')).found)).toEqual([0]);
  });

  it('finds one by its address where it kept no headers and no bodies, and what failed', async () => {
    const more = (id: number): Partial<NetworkEntry> => (id === 7 ? { status: 500 } : {});
    const p = running(250, undefined, { bodies: false, more });
    await stopped(p);
    expect(ids((await p.find('item/13')).found)).toEqual([
      13, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139,
    ]);
    const failed = await p.find('', true);
    expect(ids(failed.found)).toEqual([7]);
    expect(failed).toMatchObject({ matched: 1 });
  });

  it('finds none that a person cleared from the list, before the stop or after it', async () => {
    const p = running(4);
    await read(p);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([]);
    p.entries.push({ id: 4, method: 'GET', url: 'https://a.test/item/4', status: 200, ms: 3 });
    p.entries.push({ id: 5, method: 'GET', url: 'https://a.test/item/5', status: 200, ms: 3 });
    await stopped(p);
    expect(ids((await p.find('item')).found)).toEqual([4, 5]);
    await p.after(() => p.control({ name: 'networkPin', ids: [5], on: true }));
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([5]);
    expect(ids((await p.find('item/')).found)).toEqual([5]);
  });
});

describe('a socket still open as its capture is stopped', () => {
  const open = (id: number): Partial<NetworkEntry> =>
    id === 2 ? { kind: 'ws', url: 'wss://a.test/live', inFlight: true } : {};

  it('opens with what the list has of it, and says that nothing more was kept', async () => {
    const p = running(3, undefined, { more: open });
    expect(ids((await stopped(p)).entries)).toEqual([0, 1, 2]);
    const told = await p.after(() => p.control({ name: 'networkDetail', id: 2 }));
    expect(told).toMatchObject({ detail: { id: 2, request: { url: 'wss://a.test/live' } } });
  });

  it('is left out of those saved with it, which is said', async () => {
    const p = running(3, undefined, { more: open });
    await stopped(p);
    const file = join(state, 'some.har');
    p.control({ name: 'networkSave', ids: [1, 2], file });
    await expect
      .poll(() => p.answered().text)
      .toBe('HAR saved: 1 request. Still under way and left out: 1');
    const { log } = JSON.parse(readFileSync(file, 'utf8')) as { log: { entries: unknown[] } };
    expect(log.entries).toHaveLength(1);
  });
});

/** A socket's three messages, as a capture that keeps bodies has them. */
const said: NetworkMessage[] = [
  { at: '2026-01-01T00:00:01.000Z', dir: 'out', type: 'text', bytes: 5, text: 'hello' },
  { at: '2026-01-01T00:00:02.000Z', dir: 'in', type: 'text', bytes: 13, text: 'order shipped' },
  { at: '2026-01-01T00:00:03.000Z', dir: 'in', type: 'binary', bytes: 3 },
];

describe("a socket's messages past the capture", () => {
  const socket = { method: 'GET', url: 'wss://a.test/live', status: 101, kind: 'ws' as const };
  const messagesOf = async (p: Pane, words?: string) => {
    const told = await p.after(() => p.control({ name: 'networkMessages', id: 0, words }));
    return (told as { messages?: unknown }).messages;
  };

  it('are read of one that was stopped, and of the file it is saved to', async () => {
    const p = running(1, () => ({ messages: said }), {
      more: () => ({ ...socket, messages: { in: 2, out: 1 } }),
    });
    await read(p);
    await stopped(p);
    const whole = {
      id: 0,
      matched: 3,
      kept: 3,
      list: [
        { dir: 'out', type: 'text', text: 'hello' },
        { dir: 'in', type: 'text', text: 'order shipped' },
        { dir: 'in', type: 'binary', bytes: 3 },
      ],
    };
    expect(await messagesOf(p)).toMatchObject(whole);
    expect(await messagesOf(p, ' shipped ')).toMatchObject({
      matched: 1,
      kept: 3,
      words: 'shipped',
      list: [{ text: 'order shipped' }],
    });
    expect((await p.find('shipped')).inside).toEqual([{ 0: 'messages' }]);
    const file = join(state, 'socket.har');
    p.control({ name: 'networkSave', file });
    await expect.poll(() => existsSync(file)).toBe(true);
    p.control({ name: 'networkHar', file });
    await expect
      .poll(() => p.list())
      .toMatchObject({
        har: 'socket.har',
        entries: [{ kind: 'ws', messages: { in: 2, out: 1 } }],
      });
    expect(await messagesOf(p)).toMatchObject(whole);
    await p.network.end();
  });
});

describe('two requests of a capture compared', () => {
  it('has the one made first as what was, though it ended after the other', async () => {
    const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
    const p = running(2, () => ({}), {
      more: (id) =>
        id === 0 ? { at: at(10), ms: 10_000, status: 500 } : { at: at(2), ms: 1_000, status: 200 },
    });
    const told = await p.after(() => p.control({ name: 'networkCompare', id: 1, diff: 0 }));
    expect((told as { compare?: unknown }).compare).toMatchObject({
      id: 1,
      diff: 0,
      differ: expect.arrayContaining([{ in: 'status', was: '500', now: '200' }]) as unknown,
    });
    expect((told as { compare?: unknown }).compare).not.toHaveProperty('bodiless');
    await p.network.end();
  });

  it('says that no bodies are compared where the capture keeps none', async () => {
    const p = running(2, () => ({}), { bodies: false });
    const told = await p.after(() => p.control({ name: 'networkCompare', id: 1, diff: 0 }));
    expect((told as { compare?: unknown }).compare).toMatchObject({ unsure: [], bodiless: true });
    await p.network.end();
  });
});

describe('a body that was not kept as it was sent', () => {
  const part = { requestBody: '{"a":[1,2', requestBodySize: 90_000 };

  it('is left out of a copy, which says so', async () => {
    const p = running(2, (id) => (id === 0 ? part : { requestBody: '{}', requestBodySize: 2 }));
    const copied = async (id: number) =>
      p.after(() => p.control({ name: 'networkCurl', id })) as Promise<{
        copy?: string;
        bodiless?: boolean;
      }>;
    const cut = await copied(0);
    expect(cut.bodiless).toBe(true);
    expect(cut.copy).not.toContain('--data');
    const whole = await copied(1);
    expect(whole.copy).toContain("--data-raw '{}'");
    expect(whole).not.toHaveProperty('bodiless');
    await p.network.end();
  });

  it('is not given to the editor that sends it again', async () => {
    const formOf = async (d: Partial<NetworkDetail>) => {
      const p = running(1, () => d);
      const told = await p.after(() => p.control({ name: 'networkRepeatForm', id: 0 }));
      await p.network.end();
      return (told as { repeat?: Record<string, unknown> }).repeat;
    };
    expect(await formOf(part)).toMatchObject({ size: 90_000 });
    expect(await formOf(part)).not.toHaveProperty('body');
    const packed = {
      requestHeaders: { 'Content-Encoding': 'gzip' },
      requestBody: 'x',
      requestBodySize: 1,
    };
    expect(await formOf(packed)).not.toHaveProperty('body');
    expect(await formOf({ requestBody: '{}', requestBodySize: 2 })).toHaveProperty('body', '{}');
    // nor what HTTP/2 writes as names that are no headers: no edit can set one, and none is sent
    const named = { requestHeaders: { ':path': '/x', 'X-Try': '2' } };
    expect(await formOf(named)).toMatchObject({ headers: [{ name: 'X-Try', value: '2' }] });
  });
});

describe('a long body', () => {
  it('is shown, copied and sent again whole, as much as a capture keeps', async () => {
    const long = JSON.stringify({ pad: '€'.repeat(1_200_000), attempt: 2 });
    const size = Buffer.byteLength(long);
    const both = { requestBody: long, requestBodySize: size };
    const p = running(1, () => ({ ...both, responseBody: long, responseBodySize: size }));
    const told = (name: string) => p.after(() => p.control({ name, id: 0 }));
    const { detail } = (await told('networkDetail')) as { detail?: Record<string, unknown> };
    expect(detail).toMatchObject({ ...both, responseBody: long });
    expect(detail).not.toHaveProperty('requestBodyKept');
    expect(detail).not.toHaveProperty('responseBodyKept');
    const { copy } = (await told('networkCurl')) as { copy?: string };
    expect(copy).toContain('"attempt":2}');
    const { repeat } = (await told('networkRepeatForm')) as { repeat?: { body?: string } };
    expect(repeat?.body).toBe(long);
    await p.network.end();
  });

  it('kept in part says how much, in its bytes as they were and not as they are hidden', async () => {
    const kept = async (d: Partial<NetworkDetail>) => {
      const p = running(1, () => d);
      const told = await p.after(() => p.control({ name: 'networkDetail', id: 0 }));
      await p.network.end();
      const { requestBodyKept: sent, responseBodyKept: got } = (
        told as { detail: Record<string, unknown> }
      ).detail;
      return { sent, got };
    };
    const secret = `{"password":"${'x'.repeat(400)}"}`;
    const whole = { requestBody: secret, requestBodySize: secret.length };
    expect(await kept({ ...whole, responseBody: secret, responseBodySize: 413 })).toEqual({
      sent: undefined,
      got: undefined,
    });
    const both = { requestBody: '{"a":[1,2', requestBodySize: 90_000 };
    expect(await kept({ ...both, responseBody: '{"b":"é', responseBodySize: 80_000 })).toEqual({
      sent: 9,
      got: 8,
    });
    // one that came compressed is less than its text
    const first = '{'.padEnd(4 * 1024 * 1024, 'x');
    expect(await kept({ responseBody: first, responseBodySize: 900 })).toMatchObject({
      got: 4 * 1024 * 1024,
    });
  });
});
