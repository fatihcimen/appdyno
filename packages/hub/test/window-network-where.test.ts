import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkWhere } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-where-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

const SECRET = 's3cret-token-value';
/** A capture of 450 requests: each tenth failed with a code in its body, and one answer holds a token. */
const shop = (o: Parameters<typeof running>[2] = {}) => {
  const p = running(
    450,
    (id) => ({
      responseHeaders: { 'X-Shard': `shard-${id % 3}` },
      responseBody: JSON.stringify({
        code: id % 10 ? 'OK' : 'DECLINED',
        ...(id === 5 && { token: SECRET }),
      }),
    }),
    { more: (id) => ({ status: id % 10 ? 200 : 503, ms: id, bytes: id * 10 }), ...o },
  );
  /** What the pane is told of a search by conditions, once it is told of that one. */
  const where = async (asked: NetworkWhere, more: { words?: string; failed?: boolean } = {}) => {
    p.control({ name: 'networkFind', ...more, where: asked });
    const { words = '', failed } = more;
    const sought = () => p.last().sought && { words: '', ...p.last().sought };
    const all = { words, where: asked, ...(failed && { failed }) };
    await expect.poll(sought, { timeout: 5_000 }).toEqual(all);
    return p.last();
  };
  return { ...p, where };
};
const ids = (of: { id: number }[] = []) => of.map((e) => e.id);

describe('conditions over a capture that runs', () => {
  it('finds past the latest the list holds, by what a line says, and counts the whole', async () => {
    const p = shop();
    const m = await p.where({ of: [{ field: 'ms', is: 'under', value: '12' }] });
    expect(ids(m.found)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(m.matched).toBe(12);
    expect(m.fits).toEqual(ids(m.found));
    // nothing of a header or a body was read for it
    expect(p.asked).toEqual([]);
  });

  it('looks in the headers and the bodies of them all, with words and the problems beside', async () => {
    const p = shop();
    const declined: NetworkWhere = {
      of: [
        { field: 'json', name: 'code', is: 'is', value: 'declined' },
        { field: 'header', name: 'x-shard', is: 'is', value: 'shard-0' },
      ],
    };
    const both = await p.where(declined);
    expect(both.matched).toBe(15);
    expect(ids(both.found)[0]).toBe(0);
    const words = await p.where(declined, { words: 'item/30' });
    expect(words.matched).toBe(2);
    expect(ids(words.found)).toEqual([30, 300]);
    const failed = await p.where({ ...declined, any: true }, { failed: true });
    expect(failed.matched).toBe(45);
  });

  it('says which of the listed fit, and keeps to them as requests come', async () => {
    const p = shop();
    const where: NetworkWhere = { of: [{ field: 'status', is: 'is', value: '5xx' }] };
    expect((await p.where(where)).fits).toContain(440);
    p.entries.push({ id: 450, url: 'https://a.test/new', status: 502, ms: 1 });
    const m = await p.after(() => p.control({ name: 'networkRead' }), true);
    expect(m.fits).toContain(450);
    expect(m.fits).not.toContain(449);
    expect(m.matched).toBe(46);
  });

  it('finds no hidden value, and gives back the conditions with none', async () => {
    const p = shop();
    const of: NetworkWhere['of'] = [{ field: 'json', name: 'token', is: 'is', value: SECRET }];
    const m = await p.where({ of });
    expect(m.matched).toBe(0);
    expect(m.fits).toEqual([]);
    expect(JSON.stringify(m.safe)).not.toContain(SECRET);
    expect((await p.where({ of: [{ field: 'json', name: 'token', is: 'there' }] })).matched).toBe(
      1,
    );
  });

  it('asks nothing of a capture that keeps no bodies, and finds by its lines', async () => {
    const p = shop({ bodies: false });
    expect((await p.where({ of: [{ field: 'got', is: 'has', value: 'OK' }] })).matched).toBe(0);
    expect((await p.where({ of: [{ field: 'url', is: 'ends', value: '/7' }] })).matched).toBe(1);
    expect(p.asked).toEqual([]);
  });

  it('narrows to a stretch of time, which the list is told the requests of all along', async () => {
    const from = Date.parse('2026-12-20T10:00:00.000Z');
    const p = shop({
      more: (id) => ({
        status: id % 10 ? 200 : 503,
        at: new Date(from + id * 1_000).toISOString(),
      }),
    });
    const m = await p.after(() => p.control({ name: 'networkRead' }), true);
    const { spread } = m.counts as { spread: { from: number; step: number; all: number[] } };
    expect(spread).toMatchObject({ from, step: 5_000 });
    expect(spread.all).toEqual(Array.from({ length: 90 }, () => 5));
    const some = await p.where({ of: [], from: from + 5_000, to: from + 9_999 });
    expect(ids(some.found)).toEqual([5, 6, 7, 8, 9]);
    expect(some.matched).toBe(5);
  });

  it('goes as it is taken off', async () => {
    const p = shop();
    await p.where({ of: [{ field: 'status', is: 'is', value: '5xx' }] });
    p.control({ name: 'networkFind' });
    await expect.poll(() => 'fits' in p.last()).toBe(false);
  });
});

describe('conditions over what was kept', () => {
  it('finds in a capture that was stopped, past its list', async () => {
    const p = shop();
    p.control({ name: 'networkRead' });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last().kept, { timeout: 5_000 }).toBe(true);
    const line = await p.where({ of: [{ field: 'ms', is: 'under', value: '3' }] });
    expect(ids(line.found)).toEqual([0, 1, 2]);
    expect(line.matched).toBe(3);
    const body = await p.where({
      of: [{ field: 'json', name: 'code', is: 'is', value: 'DECLINED' }],
    });
    expect(body.matched).toBe(45);
    expect(body.fits).toContain(440);
  });

  it('finds in a HAR file, whose every request the list has', async () => {
    const p = shop();
    const entry = (at: number) => ({
      startedDateTime: `2026-11-20T10:00:0${at}.000Z`,
      time: 10 * (at + 1),
      request: { method: 'GET', url: `https://shop.test/${at}`, headers: [] },
      response: {
        status: at ? 200 : 500,
        headers: [{ name: 'Set-Cookie', value: `sid=${SECRET}` }],
        content: { size: 9, mimeType: 'application/json', text: `{"at":${at}}` },
      },
    });
    const file = join(state, 'shop.har');
    writeFileSync(file, JSON.stringify({ log: { version: '1.2', entries: [0, 1, 2].map(entry) } }));
    await p.after(() => p.control({ name: 'networkHar', file }), true);
    expect(
      (await p.where({ of: [{ field: 'json', name: 'at', is: 'over', value: '0' }] })).fits,
    ).toEqual([1, 2]);
    expect((await p.where({ of: [{ field: 'status', is: 'is', value: '500' }] })).fits).toEqual([
      0,
    ]);
    const from = Date.parse('2026-11-20T10:00:01.000Z');
    expect((await p.where({ of: [], from, to: from })).fits).toEqual([1]);
    const secret = await p.where({
      of: [{ field: 'header', name: 'set-cookie', is: 'has', value: 's3cret' }],
    });
    expect(secret.fits).toEqual([]);
  });
});
