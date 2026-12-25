import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { NetworkControl, NetworkEntry, NetworkHandle, NetworkSource } from '@appdyno/core';
import { inCall, must } from '@appdyno/core';
import { captures, opsFor, ruleId, WINDOW } from '@appdyno/ops';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { madeBy } from '../src/window-network-rules.js';
import { SAVED } from '../src/window-network-save.js';
import { NO_REQUEST } from '../src/window-network-tools.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

const home = mkdtempSync(join(tmpdir(), 'appdyno-window-network-'));

vi.mock('node:os', async (real) => ({
  ...(await real<typeof import('node:os')>()),
  homedir: () => home,
}));

afterAll(() => rmSync(home, { recursive: true, force: true }));

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-shared-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(state, { recursive: true, force: true });
});

/** A probe, or a Flutter app's own profile, whose requests a test sets, and which keeps what it is told. */
function probe(entries: NetworkEntry[] = [], via: 'probe' | 'dart' = 'probe') {
  const told: NetworkControl[] = [];
  const source: NetworkSource = {
    paths: () => Promise.resolve([{ via, sees: 'the requests' }]),
    start: (via) => Promise.resolve<NetworkHandle>({ via }),
    read: () => Promise.resolve({ entries: entries.map((e, id) => ({ ...e, id })) }),
    stop: () => Promise.resolve({ entries: entries.map((e, id) => ({ ...e, id })) }),
    control: (_, c) => void told.push(c),
  };
  return { source, told, entries };
}

/** A window's Network pane on a device whose probe (or Flutter profile) captures, with what it was told and asked. */
function pane(entries: NetworkEntry[] = [], via: 'probe' | 'dart' = 'probe') {
  const t = setup(new FakeDevice());
  const { source, told } = probe(entries, via);
  Object.assign(t.device, { network: source });
  captures.write(t.device.serial, {
    via,
    since: Date.now(),
    handle: { via, app: 'dev.app' },
  });
  const said: Record<string, unknown>[] = [];
  const asked: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const call: typeof sends.call = (name, op, args, ...rest) => {
    asked.push(args);
    return sends.call(name, op, args, ...rest);
  };
  const network = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    call,
    {
      recording: t.flow.recording,
      measuring: () => false,
      inOrder: t.flow.inOrder,
      named: (by) => (by === 'acme-agent' ? 'Acme Agent' : by),
    },
  );
  const last = () => said.filter((m) => m.op === 'network').at(-1) ?? {};
  const answered = () => said.filter((m) => m.op === 'answer' && 'ok' in m).at(-1);
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  return { t, source, told, said, asked, network, last, answered, control };
}

/** An agent's call on the same device, by the op it calls, as a client that named itself. */
const agentCall = (p: ReturnType<typeof pane>, args: Record<string, unknown>) =>
  inCall({ client: 'acme-agent' }, () =>
    must(opsFor(p.t.ctx).capture_network, 'the op').handler(args as never),
  );

describe('the Network pane and an agent on one capture', () => {
  it('names who made a rule, set the speed and started the capture, and nothing for its own', async () => {
    const p = pane();
    const serial = p.t.device.serial;
    captures.write(serial, { ...must(captures.read(serial), 'the capture'), by: 'acme-agent' });
    await agentCall(p, { action: 'mock', rules: ['a.test/x status=503'], add: true });
    await agentCall(p, { action: 'throttle', throttle: '3g' });
    p.control({ name: 'networkRuleSave', rule: 'a.test/y fail=offline' });
    await expect.poll(() => (p.last().rules as unknown[] | undefined)?.length).toBe(2);
    expect(p.last()).toMatchObject({
      by: 'Acme Agent',
      throttleBy: 'Acme Agent',
      rules: [
        { id: ruleId('a.test/x status=503'), by: 'Acme Agent' },
        { id: ruleId('a.test/y fail=offline') },
      ],
    });
    expect((p.last().rules as Record<string, unknown>[])[1]).not.toHaveProperty('by');
    expect(madeBy(WINDOW)).toBeUndefined();
    expect(madeBy('flow login.flow', () => 'no')).toBe('flow login.flow');
    expect(madeBy('cli', () => 'no')).toBe('cli');
  });

  it('names the app its requests are of, asked of the device once, and by its id where the device has no name', async () => {
    const p = pane();
    let asked = 0;
    const listApps = () => {
      asked += 1;
      return Promise.resolve([{ id: 'dev.app', name: 'Shop' }]);
    };
    Object.assign(p.t.device.apps, { listApps });
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.last().app).toBe('Shop');
    const reads = () => p.said.filter((m) => m.entries).length;
    const before = reads();
    p.control({ name: 'networkRead' });
    await expect.poll(reads).toBeGreaterThan(before);
    expect(p.last()).toMatchObject({ app: 'Shop', entries: [] });
    expect(asked).toBe(1);

    const unnamed = pane();
    Object.assign(unnamed.t.device.apps, { listApps: () => Promise.reject(new Error('gone')) });
    unnamed.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => unnamed.last().app).toBe('dev.app');
  });

  it("names no app where the capture is of the whole device, as appdyno's proxy is", async () => {
    const p = pane();
    captures.write(p.t.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { via: 'probe' },
    });
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.last().entries).toEqual([]);
    expect(p.last()).not.toHaveProperty('app');
  });

  it('counts the whole capture past the latest 200, and finds what is older', async () => {
    const entries = Array.from({ length: 3_000 }, (_, i) => ({
      method: 'GET',
      url: `https://a.test/item/${i}`,
      status: i % 200 === 12 ? 500 : 200,
      ms: 1,
    }));
    const p = pane(entries);
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.last().counts).toMatchObject({ total: 3_000, failed: 15 });
    expect(p.last()).toMatchObject({ total: 3_000 });
    expect(p.last().entries).toHaveLength(200);
    // what failed, as the list marks it: the op's own count and its latest, not those of the 200 listed
    p.control({ name: 'networkFind', failed: true });
    await expect.poll(() => p.last().matched).toBe(15);
    expect((p.last().found as { id: number }[]).map((e) => e.id).slice(0, 2)).toEqual([12, 212]);
    // said with what was looked for, which tells the window its search is done
    expect(p.last().sought).toEqual({ failed: true });
    // request 12, of the start of the run, is found by its number
    p.control({ name: 'networkFind', words: '#12' });
    await expect.poll(() => p.last().found).toEqual([expect.objectContaining({ id: 12 })]);
    expect(p.last().sought).toEqual({ words: '#12' });
    p.control({ name: 'networkFind', words: 'item/12 5xx' });
    await expect.poll(() => p.last().matched).toBe(2);
    expect((p.last().found as { id: number }[]).map((e) => e.id)).toEqual([12, 1212]);
    // a word no request holds may be one the window alone knows, in its own language: it narrows by that itself
    p.control({ name: 'networkFind', words: 'item/12 mocked' });
    await expect.poll(() => p.last()).not.toHaveProperty('matched');
    expect(p.last().found).toHaveLength(111);
    // narrowed by a word, what failed early in the run stays: the op's latest with that word hold none of it
    p.control({ name: 'networkFind', words: 'a.test', failed: true });
    await expect.poll(() => p.last().sought).toEqual({ words: 'a.test', failed: true });
    const failing = (p.last().found as { id: number }[]).map((e) => e.id);
    expect(failing).toHaveLength(15);
    expect(failing.slice(0, 2)).toEqual([12, 212]);
    p.control({ name: 'networkFind' });
    await expect.poll(() => p.last()).not.toHaveProperty('found');
    expect(p.last()).not.toHaveProperty('sought');
    await p.network.end();
  });

  it('looks in a new capture for nothing a person asked of the one before', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 500, ms: 1 }]);
    p.control({ name: 'networkFind', words: 'a.test' });
    await expect.poll(() => p.last().found).toHaveLength(1);
    p.control({ name: 'networkStop' });
    // Start is there once the pane is told that none runs, a moment after none does
    await expect.poll(() => p.last().capturing).toBe(false);
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => p.last().capturing).toBe('probe');
    await expect.poll(() => p.last().entries).toHaveLength(1);
    expect(p.last()).not.toHaveProperty('found');
    await p.network.end();
  });

  it('tells a new capture nothing of a find whose read ended after it began', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 500, ms: 1 }]);
    const read = p.source.read.bind(p.source);
    let reads = 0;
    let held: (() => void) | undefined;
    // the find's own read, after the list's, ends only once a stop and a start have come
    p.source.read = (...args) =>
      (reads += 1) === 2
        ? new Promise((done) => (held = () => done(read(...args))))
        : read(...args);
    p.control({ name: 'networkFind', words: 'a.test' });
    await expect.poll(() => held).toBeDefined();
    p.control({ name: 'networkStop' });
    // Start is there once the pane is told that none runs, a moment after none does
    await expect.poll(() => p.last().capturing).toBe(false);
    const since = p.said.length;
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => p.last().capturing).toBe('probe');
    must(held, 'the held read')();
    await expect.poll(() => p.last().entries).toHaveLength(1);
    expect(p.said.slice(since).filter((m) => m.op === 'network' && 'found' in m)).toEqual([]);
    await p.network.end();
  });

  it('says nothing of a capture put away once the next one runs', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 500, ms: 1 }]);
    const paths = p.source.paths.bind(p.source);
    let put: (() => void) | undefined;
    // the last a stop asks, the ways the device has, is answered only once the next capture's list has been told
    p.source.paths = () => new Promise((done) => (put = () => done(paths())));
    p.control({ name: 'networkStop' });
    await expect.poll(() => put).toBeDefined();
    p.source.paths = paths;
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => p.last().entries).toHaveLength(1);
    must(put, 'the held stop')();
    await expect.poll(() => p.answered()?.text).toBe('Capture stopped');
    expect(p.last().capturing).toBe('probe');
    await p.network.end();
  });

  it('ends the capture it started as its window closes, though its pane never watched', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => captures.read(p.t.device.serial)).toBeUndefined();
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => captures.read(p.t.device.serial)?.via).toBe('probe');
    // no paneWatch came: the window's pane was never made, and what it started still ends with it
    expect(p.said.some((m) => m.op === 'paneWatch')).toBe(false);
    await p.network.end();
    expect(captures.read(p.t.device.serial)).toBeUndefined();
  });

  it('says why the capture it started did not stop as its window closed, for the hub to log', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => captures.read(p.t.device.serial)).toBeUndefined();
    p.control({ name: 'networkStart', via: 'probe' });
    await expect.poll(() => captures.read(p.t.device.serial)?.via).toBe('probe');
    p.source.stop = () => Promise.reject(new Error('the device stopped answering'));
    expect(await p.network.end()).toContain('the device stopped answering');
  });

  it('tells the pane a capture an agent stopped has ended, keeping the list it read', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last().entries).toHaveLength(1);
    await agentCall(p, { action: 'stop' });
    const told = p.said.length;
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, was: 'probe' });
    expect(p.last()).not.toHaveProperty('entries');
    // and once only
    p.control({ name: 'networkRead' });
    await expect.poll(() => p.said.length).toBeGreaterThan(told);
    expect(p.said.slice(told).filter((m) => m.op === 'network')).toHaveLength(1);
  });

  it('ends a capture saved first where a person asked, the HAR on their Desktop', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    p.control({ name: 'networkStop', save: true });
    await expect
      .poll(() => p.answered())
      .toMatchObject({ ok: true, text: 'Capture stopped. Saved to the Desktop' });
    const file = String(p.answered()?.file);
    expect(file.startsWith(join(home, 'Desktop'))).toBe(true);
    expect(existsSync(file)).toBe(true);
    expect(captures.read(p.t.device.serial)).toBeUndefined();
  });

  it('ends a capture saved first in the file a person chose in a save panel', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    const file = join(home, 'chosen', 'run.har');
    mkdirSync(dirname(file), { recursive: true });
    p.control({ name: 'networkStop', save: true, file });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: SAVED, file });
    expect(existsSync(file)).toBe(true);
    expect(captures.read(p.t.device.serial)).toBeUndefined();
  });

  it('keeps a capture it stopped, each request whole and Save HAR, until the list is cleared', async () => {
    const p = pane([{ method: 'POST', url: 'https://a.test/pay', status: 201, ms: 4 }]);
    const serial = p.t.device.serial;
    captures.write(serial, { ...must(captures.read(serial), 'the capture'), bodies: true });
    Object.assign(p.source, {
      detail: () =>
        Promise.resolve({
          requestHeaders: { 'Content-Type': 'application/json' },
          requestBody: '{"n":1}',
          responseHeaders: {},
          responseBody: '{"ok":true}',
        }),
    });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Capture stopped' });
    expect(p.last()).toMatchObject({ capturing: false, was: 'probe', kept: true, bodies: true });
    p.control({ name: 'networkDetail', id: 0 });
    await expect
      .poll(() => p.said.find((m) => 'detail' in m))
      .toMatchObject({
        detail: {
          id: 0,
          request: { method: 'POST', url: 'https://a.test/pay', status: 201 },
          requestBody: '{"n":1}',
          responseBody: '{"ok":true}',
        },
      });
    p.control({ name: 'networkSave' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Saved to the Desktop' });
    expect(existsSync(String(p.answered()?.file))).toBe(true);
    // shown again, the list it left stands with what is kept of it
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect
      .poll(() => p.last())
      .toMatchObject({ kept: true, entries: [{ url: 'https://a.test/pay' }] });
    p.control({ name: 'networkClear' });
    await expect.poll(() => p.last()).not.toHaveProperty('kept');
    expect(p.last()).toMatchObject({ capturing: false });
    expect(p.last()).not.toHaveProperty('entries');
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NO_REQUEST });
  });

  it("says what tells a capture's requests of one path apart, as it says a file's, with each body read once", async () => {
    const p = pane([
      { method: 'GET', url: 'https://a.test/cart?market=34', status: 200, ms: 1 },
      { method: 'GET', url: 'https://a.test/cart?market=06', status: 200, ms: 1 },
      { method: 'POST', url: 'https://a.test/graphql', status: 200, ms: 1 },
    ]);
    const serial = p.t.device.serial;
    captures.write(serial, { ...must(captures.read(serial), 'the capture'), bodies: true });
    const read: number[] = [];
    Object.assign(p.source, {
      detail: (_: unknown, id: number) => {
        read.push(id);
        return Promise.resolve({
          requestHeaders: {},
          responseHeaders: {},
          requestBody: '{"operationName":"GetCart","query":"{ cart }"}',
          responseBody: '{"errors":[{"message":"sold out"}]}',
        });
      },
    });
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    const listed = [
      { apart: 'market=34' },
      { apart: 'market=06' },
      { operation: 'GetCart', graphqlErrors: true },
    ];
    await expect.poll(() => p.last()).toMatchObject({ capturing: 'probe', entries: listed });
    expect(read).toEqual([2]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, entries: listed });
  });

  it('looks for words in the headers and bodies of a capture it kept, by the ids its list has', async () => {
    const p = pane([
      // of no address, so in no HAR: what comes after it is one place further back there than its id
      { host: 'a.test', packets: 2 },
      { method: 'POST', url: 'https://a.test/pay', status: 500, ms: 4 },
      { method: 'POST', url: 'https://a.test/pay', status: 201, ms: 4 },
    ]);
    const serial = p.t.device.serial;
    captures.write(serial, { ...must(captures.read(serial), 'the capture'), bodies: true });
    Object.assign(p.source, {
      detail: (_: unknown, id: number) =>
        Promise.resolve({
          requestHeaders: {},
          responseHeaders: { 'X-Trace': `trace-${id}` },
          responseBody: id === 2 ? '{"ok":true}' : '{"code":"CARD_DECLINED"}',
        }),
    });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Capture stopped' });
    p.control({ name: 'networkFind', words: 'card_declined trace-2' });
    await expect
      .poll(() => p.said.find((m) => 'inside' in m))
      .toMatchObject({ inside: [{ 1: 'got' }, { 2: 'gotHeaders' }] });
  });

  it("keeps a Flutter app's own capture it stopped as it keeps a probe's: the pane lists its requests too", async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/menu', status: 200, ms: 3 }], 'dart');
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Capture stopped' });
    expect(p.last()).toMatchObject({ capturing: false, was: 'dart', kept: true });
    p.control({ name: 'networkSave' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Saved to the Desktop' });
    expect(existsSync(String(p.answered()?.file))).toBe(true);
  });
});

describe('a stop on a log that cannot be read', () => {
  it('says why and tells no list, so the pane keeps what it read: never a list of none', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    Object.assign(p.source, {
      stop: () =>
        Promise.resolve({ entries: [], unread: 'EISDIR: illegal operation on a directory' }),
    });
    p.control({ name: 'networkStop' });
    await expect
      .poll(() => p.answered())
      .toMatchObject({
        ok: false,
        text: expect.stringMatching(/^the capture could not be read: EISDIR/) as unknown,
      });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, was: 'probe' });
    expect(
      p.said.filter((m) => m.op === 'network' && m.capturing === false).at(-1),
    ).not.toHaveProperty('entries');
    expect(captures.read(p.t.device.serial)).toBeUndefined();
  });
});

describe('a log that cannot be read', () => {
  it('says why at a read, and tells no list in place of the one read before', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.last().entries).toHaveLength(1);
    const told = p.said.length;
    Object.assign(p.source, { read: () => Promise.reject(new Error('EISDIR: illegal operation')) });
    p.control({ name: 'networkRead' });
    await expect
      .poll(() => p.answered())
      .toMatchObject({ ok: false, text: expect.stringMatching(/EISDIR/) as unknown });
    expect(p.said.slice(told).filter((m) => m.op === 'network' && 'entries' in m)).toEqual([]);
    await p.network.end();
  });

  it('under strict, a stop refused once it took all back still tells the pane the capture ended', async () => {
    const p = pane([{ method: 'GET', url: 'https://a.test/x', status: 200, ms: 1 }]);
    const serial = p.t.device.serial;
    captures.write(serial, { ...must(captures.read(serial), 'the capture'), strict: true });
    Object.assign(p.source, {
      stop: () => Promise.resolve({ entries: [], unread: 'EISDIR: illegal operation' }),
    });
    p.control({ name: 'networkStop' });
    await expect
      .poll(() => p.answered())
      .toMatchObject({
        ok: false,
        text: expect.stringMatching(/network strict: the capture could not be read/) as unknown,
      });
    await expect.poll(() => p.last()).toMatchObject({ capturing: false, was: 'probe' });
    expect(p.last()).not.toHaveProperty('entries');
    expect(captures.read(serial)).toBeUndefined();
  });
});
