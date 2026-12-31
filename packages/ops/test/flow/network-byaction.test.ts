import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures } from '../../src/network-capture.js';
import { everyOf, stepOfAction, tiesOf, timedOf } from '../../src/network-ties.js';
import { NOT_TRUSTED } from '../../src/proxy/tunnel.js';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

const TAP = { selector: { text: 'Ana sayfa' } };
const iso = (t: number) => new Date(t).toISOString();

/** A request that ends in five seconds, so begun under whatever action comes next, and still in its time. */
const soon = (over: Partial<NetworkEntry> = {}): NetworkEntry => ({
  at: iso(Date.now() + 5_000),
  method: 'GET',
  url: 'https://api.test/v1/cart?page=1',
  status: 200,
  ms: 40,
  ...over,
});
/** One that ended before now, and began before any action that comes. */
const done = (over: Partial<NetworkEntry> = {}) => soon({ at: iso(Date.now() - 5_000), ...over });

const requestsLine = (text: string) => text.split('\n').find((l) => l.startsWith('requests:'));

describe('the requests an action began, in its answer', () => {
  const at = probeSetup();
  const { context } = at.helpers;

  /** Reads of the probe's list from here on, each giving what `made` makes at the time. */
  function counted(made: () => NetworkEntry[]) {
    let reads = 0;
    at.probe.read = () => {
      reads++;
      return Promise.resolve({ entries: made().map((e, id) => ({ ...e, id })) });
    };
    return () => reads;
  }

  it('names them by ranges of ids, with the problems among them and what it asked twice, once', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [done()];
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBeUndefined();
    at.probe.entries.push(
      soon(),
      soon({ url: 'https://api.test/v1/cart?page=2' }),
      soon({ method: 'POST', url: 'https://api.test/v1/pay?card=4111', status: 500 }),
      // sent from this Mac, and a tunnel passed unread: no request of the app's
      soon({ how: 'resent', again: 1 }),
      soon({ method: 'CONNECT', url: 'web.test:443', status: 0, error: NOT_TRUSTED }),
      soon(),
    );
    const tap = await call('tap_screen', TAP);
    const line =
      'requests: ids 1–3, 6; 1 problem: POST api.test/v1/pay 500 (id 3); GET /v1/cart ×3';
    expect(requestsLine(tap.text)).toBe(line);
    // the failure is in the line, and has no line of its own
    expect(tap.text).not.toContain('network:');
    expect(tap.data.warnings).toContain(line);
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBeUndefined();
  });

  it('counts the ids past a few ranges, and names two requests asked again at most', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [];
    await call('tap_screen', TAP);
    const path = (p: string) => soon({ url: `https://api.test${p}` });
    const resent = soon({ how: 'resent', again: 0 });
    at.probe.entries.push(path('/a'), resent, path('/b'), resent, path('/b'), resent);
    at.probe.entries.push(path('/c'), resent, path('/b'), path('/a'), path('/c'));
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBe(
      'requests: ids 0, 2, 4 +4; GET /b ×3, GET /a ×2',
    );
  });

  it('gains not a character where no capture runs, or where the action began no request', async () => {
    const twice = async (capture: boolean) => {
      const call = callerOf(context());
      if (capture) await call('capture_network', { action: 'start', via: 'probe' });
      at.probe.entries = [done(), done({ status: 500 })];
      await call('tap_screen', TAP);
      return (await call('tap_screen', TAP)).text;
    };
    const plain = await twice(false);
    expect(await twice(true)).toBe(plain);
  });

  it('keeps a request in flight as the next action begins with the action that began it', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [];
    await call('tap_screen', TAP);
    // a long poll, which no action waits for
    const start = Date.now() + 1_000;
    const feed = { method: 'GET', url: 'https://api.test/v1/feed' };
    at.probe.entries = [{ ...feed, at: iso(start), inFlight: true, ms: 6_000 }];
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBe('requests: id 0');
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBeUndefined();
    at.probe.entries = [{ ...feed, at: iso(start + 8_000), ms: 8_000, status: 503 }];
    // it ended later, and failed: told on its own line, by the action whose answer is the first after it
    const late = await call('tap_screen', TAP);
    expect(requestsLine(late.text)).toBeUndefined();
    expect(late.text).toContain('network: GET api.test/v1/feed 503 (id 0)');
    const kept = tiesOf(at.device.serial).slice(-3);
    expect(kept.map((t) => t.requests.map((r) => r.id))).toEqual([[0], [], []]);
    expect(kept[0]?.requests[0]).toEqual({
      id: 0,
      method: 'GET',
      place: 'api.test/v1/feed',
      status: 503,
    });
  });

  it('leaves what comes at regular intervals to no action, once that is seen', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    at.probe.entries = [];
    await call('tap_screen', TAP);
    const from = Date.now() + 1_000;
    const poll = (n: number, over: Partial<NetworkEntry> = {}) =>
      soon({ url: 'https://api.test/v1/status?n=1', at: iso(from + n * 2_000), ms: 30, ...over });
    at.probe.entries = [poll(0), poll(1), poll(2)];
    // three on a beat are not one yet: time ties them to the action before them
    expect(requestsLine((await call('tap_screen', TAP)).text)).toBe(
      'requests: ids 0–2; GET /v1/status ×3',
    );
    const [, second] = tiesOf(at.device.serial).slice(-2);
    at.probe.entries.push(poll(3), soon({ at: iso(from + 7_000) }), poll(4, { status: 500 }));
    const tap = await call('tap_screen', TAP);
    expect(requestsLine(tap.text)).toBe('requests: id 4');
    // one that failed is told all the same, as no action's
    expect(tap.text).toContain('network: GET api.test/v1/status 500 (id 5)');
    expect(second?.requests.map((r) => r.id)).toEqual([0]);
    expect(timedOf(at.device.serial).at(-1)).toMatchObject({
      method: 'GET',
      place: 'api.test/v1/status',
      everyMs: 2_000,
      ids: [1, 2, 3, 5],
    });
    expect([5_100, 1_500, 30_000].map(everyOf)).toEqual(['every 5 s', 'every 1.5 s', 'every 30 s']);
  });

  it('reads the capture no more often than an action did before', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    // one request the action began, under way for the first three reads after it
    let tapped = 0;
    let since = 0;
    const reads = counted(() => {
      if (!tapped) return [];
      since++;
      const cart = { method: 'GET', url: 'https://api.test/v1/cart' };
      const start = tapped + 1_000;
      return [
        since <= 3
          ? { ...cart, at: iso(start), inFlight: true, ms: 1 }
          : { ...cart, at: iso(start + 1), status: 200, ms: 1 },
      ];
    });
    await call('tap_screen', TAP);
    const quiet = reads();
    tapped = Date.now();
    const busy = await call('tap_screen', TAP);
    expect(busy.text).toMatch(
      /^network: waited \d\.\d s for the app's requests: GET api\.test\/v1\/cart$/m,
    );
    expect(requestsLine(busy.text)).toBe('requests: id 0');
    // a quiet action: its wait looks once, and the failures once; a busy one: three looks under way, one after
    expect([quiet, reads() - quiet]).toEqual([2, 5]);
  });
});

describe('the step an action began under', () => {
  it('is one step alone, the next where its call began in the millisecond the one before ended', () => {
    const steps = [{ began: 100, at: 400 }, { began: 400, at: 900 }, { at: 950 }];
    expect([50, 100, 399, 400, 900, 950].map((t) => stepOfAction(steps, t))).toEqual([
      -1, 0, 0, 1, 1, -1,
    ]);
  });
});

describe('the requests each action began, kept', () => {
  const at = probeSetup();
  const { context } = at.helpers;

  it('lists them with each step of a report, by id, what they asked and how they ended', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    const dir = join(at.dir, 'artifacts', 'report');
    mkdirSync(dir, { recursive: true });
    await call('record_session', { kind: 'report', action: 'start', dir });
    at.probe.entries = [
      soon({ url: 'https://api.test/v1/cart?token=abc' }),
      soon({ method: 'POST', url: 'https://api.test/v1/pay', status: 500 }),
    ];
    await call('tap_screen', TAP);
    await call('record_session', { kind: 'report', action: 'stop' });
    const page = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(page).toContain('requests: 0 GET api.test/v1/cart 200, 1 POST api.test/v1/pay 500');
    expect(page).not.toContain('token=abc');
    expect(page).not.toContain('at regular intervals');
  });

  it('says once above the steps of a report what came at regular intervals, and under none', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    const dir = join(at.dir, 'artifacts', 'report');
    mkdirSync(dir, { recursive: true });
    await call('record_session', { kind: 'report', action: 'start', dir });
    // it began before the steps did, and one came as they ran
    const from = Date.now() - 29_900;
    const poll = (n: number) =>
      soon({ url: 'https://api.test/v1/status', at: iso(from + n * 10_000), ms: 30 });
    at.probe.entries = [soon(), ...[0, 1, 2, 3].map(poll)];
    await call('tap_screen', TAP);
    await call('record_session', { kind: 'report', action: 'stop' });
    const page = readFileSync(join(dir, 'index.html'), 'utf8');
    expect(page).toContain(
      'asked by the app at regular intervals, by no step: GET api.test/v1/status every 10 s, 3 requests',
    );
    expect(page).toContain('requests: 0 GET api.test/v1/cart 200<');
  });

  it.each(['trace', 'dart'] as const)(
    'ties the requests of a capture by %s at its stop, each to the action it began under',
    async (via) => {
      const call = callerOf(context());
      const { serial } = at.device;
      // a capture is known by when it began: the case before may have begun its own in this very millisecond
      const since = Math.max(Date.now(), (tiesOf(serial).at(-1)?.since ?? 0) + 1);
      captures.write(serial, { via, since, handle: { via, app: 'dev.app' } });
      at.probe.entries = [];
      await call('tap_screen', TAP);
      await call('tap_screen', TAP);
      // this capture's own actions: the case before left its own
      const mine = tiesOf(serial).filter((t) => t.since === since);
      expect(mine).toHaveLength(2);
      const [one, two] = mine;
      if (!one || !two) throw new Error('two actions kept');
      const begun = (t: number, over: Partial<NetworkEntry> = {}) =>
        soon({ at: iso(t + 40), ...over });
      at.probe.entries = [
        begun(one.at - 1_000),
        begun(one.at + 1),
        begun(two.at + 1, { method: 'POST' }),
        begun(two.at + 2, { how: 'resent', again: 2 }),
      ];
      await call('capture_network', { action: 'stop' });
      expect([one, two].map((t) => t.requests.map((r) => `${r.id} ${r.method}`))).toEqual([
        ['1 GET'],
        ['2 POST'],
      ]);
    },
  );
});
