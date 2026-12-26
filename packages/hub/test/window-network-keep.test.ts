import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { captures } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { HAR_IS_OPEN, MANY, NONE_ENDED } from '../src/window-network-save.js';
import { NO_REQUEST } from '../src/window-network-shows.js';
import { opened, running } from './network-running.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-keep-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const ids = (of: { id: number }[] | undefined) => of?.map((e) => e.id);
type Pane = ReturnType<typeof running>;

/** The list read again, once it is told. */
const readAgain = (p: Pick<Pane, 'after' | 'control'>) =>
  p.after(() => p.control({ name: 'networkRead' }), true);
/** Requests kept, or let go, once the pane is told so. */
const keep = (p: Pane, some: number[], on = true) =>
  p.after(() => p.control({ name: 'networkPin', ids: some, on }));
/** The addresses a HAR's requests went to, and what each was answered with. */
const written = (file: string) =>
  (
    JSON.parse(readFileSync(file, 'utf8')) as {
      log: { entries: { request: { url: string }; response: { content: { text?: string } } }[] };
    }
  ).log.entries.map((e) => [e.request.url, e.response.content.text]);

describe('a request a person keeps', () => {
  it('stays told past the latest the list holds, until it is let go', async () => {
    const p = running(250);
    expect(ids((await readAgain(p)).entries)?.[0]).toBe(50);
    expect(p.list()).not.toHaveProperty('past');
    expect(await keep(p, [12, 60])).toMatchObject({
      pins: [12, 60],
      past: [{ id: 12, url: 'https://a.test/item/12', endpoint: 'GET a.test/item/{id}' }],
    });
    const list = await readAgain(p);
    expect(list).toMatchObject({ pins: [12, 60], past: [{ id: 12 }], total: 250 });
    expect(ids(list.entries)).toHaveLength(200);
    expect(await keep(p, [12, 60], false)).toMatchObject({ pins: [], past: [] });
    expect(await readAgain(p)).not.toHaveProperty('pins');
    await p.network.end();
  });

  it('stays past Clear List with what comes after, counted with it, and leaves with the next once let go', async () => {
    const p = running(4, undefined, { more: (id) => (id === 1 ? { status: 500, ms: 9 } : {}) });
    await readAgain(p);
    await keep(p, [1]);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([1]);
    expect(p.list()).toMatchObject({ pins: [1], total: 1, counts: { total: 1, failed: 1 } });
    p.entries.push({ id: 4, method: 'GET', url: 'https://a.test/item/4', status: 200, ms: 3 });
    const list = await readAgain(p);
    expect(ids(list.entries)).toEqual([1, 4]);
    expect(list).toMatchObject({
      total: 2,
      counts: {
        total: 2,
        failed: 1,
        hosts: { 'a.test': [2, 1] },
        // two calls, one of them failed, 6 ms on average and 9 at most
        endpoints: { 'GET a.test/item/{id}': [2, 1, 6, 9] },
      },
    });
    // let go it is a request like any other, which the next clear takes
    await keep(p, [1], false);
    expect(ids((await readAgain(p)).entries)).toEqual([1, 4]);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([]);
    expect(p.list()).toMatchObject({ total: 0 });
    await p.network.end();
  });

  it('is looked in for a word past Clear List too', async () => {
    const p = running(4);
    await readAgain(p);
    await keep(p, [2]);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([2]);
    expect(await p.find('trace-2')).toMatchObject({ inside: [{ 2: 'gotHeaders' }], matched: 1 });
    expect(await p.find('trace-3')).toMatchObject({ inside: [{}] });
    await p.network.end();
  });

  it('is told as it ended, though it ended past the latest the list holds', async () => {
    const p = running(250, undefined, { more: (id) => (id === 3 ? { inFlight: true } : {}) });
    await readAgain(p);
    await keep(p, [3]);
    expect((await readAgain(p)).past).toEqual([]);
    Object.assign(p.entries[3] ?? {}, { inFlight: undefined, status: 201 });
    expect((await readAgain(p)).past).toMatchObject([{ id: 3, status: 201 }]);
    expect(p.list().past?.map((e) => (e as NetworkEntry).inFlight)).toEqual([undefined]);
    await p.network.end();
  });

  it('is kept while the capture runs, in the next window on the device too, and is none of the next capture', async () => {
    const p = running(3);
    // an agent's: a window that closes leaves it running
    await readAgain(p);
    await keep(p, [1]);
    await p.network.end();
    const again = opened(p.t);
    expect(await readAgain(again)).toMatchObject({ pins: [1] });
    const { serial } = p.t.device;
    captures.write(serial, { via: 'probe', since: Date.now() + 5, handle: { via: 'probe' } });
    expect(await readAgain(again)).not.toHaveProperty('pins');
    await again.network.end();
  });

  it('stays with a capture that is stopped, is kept there too, and is what Clear List leaves of it', async () => {
    const p = running(250, (id) => ({ responseBody: `{"n":${id}}` }));
    await readAgain(p);
    await keep(p, [12]);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    expect(p.list()).toMatchObject({ kept: true, pins: [12], past: [{ id: 12 }], total: 250 });
    expect(await keep(p, [20])).toMatchObject({ pins: [12, 20], past: [{ id: 12 }, { id: 20 }] });
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([12, 20]);
    expect(p.list()).toMatchObject({ kept: true, total: 2, counts: { total: 2 } });
    // each is still read whole
    p.control({ name: 'networkDetail', id: 12 });
    await expect.poll(() => p.last()).toMatchObject({ detail: { responseBody: '{"n":12}' } });
    // with none kept the list goes, as it did
    await keep(p, [12, 20], false);
    p.control({ name: 'networkClear' });
    await expect.poll(() => p.last().capturing).toBe(false);
    expect(p.last()).not.toHaveProperty('entries');
  });

  it('is not joined at a stop by what Clear List took', async () => {
    const p = running(4);
    await readAgain(p);
    await keep(p, [1]);
    p.control({ name: 'networkClear' });
    await expect.poll(() => ids(p.list().entries)).toEqual([1]);
    p.entries.push({ id: 4, method: 'GET', url: 'https://a.test/item/4', status: 500, ms: 3 });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    expect(ids(p.list().entries)).toEqual([1, 4]);
    expect(p.list()).toMatchObject({ total: 2, counts: { total: 2, failed: 1 }, pins: [1] });
  });
});

describe('a few requests saved as a HAR', () => {
  const file = () => join(state, 'some.har');

  it('holds those alone, of a capture that runs and of one that was stopped', async () => {
    const p = running(250, (id) => ({ responseBody: `{"n":${id}}` }));
    const three = [
      ['https://a.test/item/12', '{"n":12}'],
      ['https://a.test/item/60', '{"n":60}'],
      ['https://a.test/item/249', '{"n":249}'],
    ];
    p.control({ name: 'networkSave', ids: [60, 12, 249], file: file() });
    await expect
      .poll(() => p.answered())
      .toEqual({
        op: 'answer',
        name: 'network',
        ok: true,
        text: 'HAR saved: 3 requests',
        file: file(),
      });
    expect(written(file())).toEqual(three);
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.list().capturing).toBe(false);
    const after = join(state, 'after.har');
    p.control({ name: 'networkSave', ids: [12, 60, 249], file: after });
    await expect.poll(() => p.answered().file).toBe(after);
    expect(written(after)).toEqual(three);
    // the whole of it is still there to save
    const whole = join(state, 'whole.har');
    p.control({ name: 'networkSave', file: whole });
    await expect.poll(() => p.answered().file).toBe(whole);
    expect(written(whole)).toHaveLength(250);
  });

  it('says how many had not ended, and writes no file of none', async () => {
    const p = running(3, undefined, { more: (id) => (id === 2 ? { inFlight: true } : {}) });
    p.control({ name: 'networkSave', ids: [1, 2], file: file() });
    await expect
      .poll(() => p.answered().text)
      .toBe('HAR saved: 1 request. Still under way and left out: 1');
    const none = join(state, 'none.har');
    p.control({ name: 'networkSave', ids: [2], file: none });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NONE_ENDED });
    expect(() => written(none)).toThrow();
    await p.network.end();
  });

  it('is refused of one that is gone, and of more than the op saves by their ids', async () => {
    const p = running(3);
    p.control({ name: 'networkSave', ids: [1, 9], file: file() });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NO_REQUEST });
    p.control({ name: 'networkSave', ids: Array.from({ length: 201 }, (_, i) => i), file: file() });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: MANY });
    expect(() => written(file())).toThrow();
    await p.network.end();
  });
});

describe('a HAR file open in the pane', () => {
  const entry = (path: string, status: number) => ({
    startedDateTime: '2026-11-20T10:00:00.000Z',
    time: 4,
    request: { method: 'GET', url: `https://shop.test${path}`, headers: [] },
    response: { status, headers: [], content: { size: 2, text: `{"of":"${path}"}` } },
  });

  it('has its own kept requests, which its close takes, and saves a few of them beside itself', async () => {
    const har = join(state, 'open.har');
    const log = { entries: [entry('/a', 200), entry('/b', 500), entry('/c', 200)] };
    writeFileSync(har, JSON.stringify({ log }));
    const p = opened(setup(new FakeDevice()));
    p.control({ name: 'networkHar', file: har });
    await expect.poll(() => p.list().total).toBe(3);
    p.control({ name: 'networkPin', ids: [2, 1], on: true });
    await expect.poll(() => p.last()).toMatchObject({ pins: [1, 2] });
    const file = join(state, 'part.har');
    p.control({ name: 'networkSave', ids: [2, 0], file });
    await expect.poll(() => p.answered()).toMatchObject({ text: 'HAR saved: 2 requests', file });
    expect(written(file)).toEqual([
      ['https://shop.test/a', '{"of":"/a"}'],
      ['https://shop.test/c', '{"of":"/c"}'],
    ]);
    // never over the file it is a part of, which would leave the list with requests no file has
    p.control({ name: 'networkSave', ids: [0], file: har });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: HAR_IS_OPEN });
    expect(written(har)).toHaveLength(3);
    p.control({ name: 'networkHar', file: har });
    await expect.poll(() => p.list().pins).toBeUndefined();
    await p.network.end();
  });
});
