import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkColumn } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-cells-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

const SECRET = 's3cret-token-value';
const COLUMNS: NetworkColumn[] = [
  { field: 'header', name: 'x-trace' },
  { field: 'json', name: '$.items[*].code' },
  { field: 'json', name: '$.token' },
  { field: 'header', name: 'Authorization' },
];
const shop = () => {
  const p = running(300, (id) => ({
    requestHeaders: { Authorization: `Bearer ${SECRET}` },
    responseBody: JSON.stringify(
      id % 2 ? { items: [{ code: 'A1' }, { code: id }], token: SECRET } : { items: [] },
    ),
  }));
  const cells = async (columns: NetworkColumn[], ids: number[]) => {
    await p.after(() => p.control({ name: 'networkCells', columns, ids }));
    return p.last().cells;
  };
  return { ...p, cells };
};

describe("a person's own columns", () => {
  it('have what a header and a place in a JSON body say of each request asked, past the list too', async () => {
    const p = shop();
    expect(await p.cells(COLUMNS, [1, 2, 299])).toEqual({
      columns: COLUMNS,
      of: {
        1: ['trace-1', 'A1, 1', '•••', '•••'],
        2: ['trace-2', null, null, '•••'],
        299: ['trace-299', 'A1, 299', '•••', '•••'],
      },
    });
    // read at once, and only those
    expect(p.asked).toEqual([[1, 2, 299]]);
    expect(JSON.stringify(p.last())).not.toContain(SECRET);
  });

  it('say of each id asked that it has been looked for, one that is gone too', async () => {
    const p = shop();
    expect((await p.cells(COLUMNS.slice(0, 1), [7, 4_000]))?.of).toEqual({
      7: ['trace-7'],
      4000: [null],
    });
  });

  it('cut a long value, and take no more columns and requests at once than a list needs', async () => {
    const p = running(3, () => ({ responseBody: JSON.stringify({ text: 'a'.repeat(5_000) }) }));
    const text: NetworkColumn = { field: 'json', name: 'text' };
    await p.after(() =>
      p.control({
        name: 'networkCells',
        columns: Array.from({ length: 40 }, () => text),
        ids: Array.from({ length: 5_000 }, (_, i) => i),
      }),
    );
    const { columns = [], of = {} } = p.last().cells ?? {};
    expect(columns).toHaveLength(12);
    expect(Object.keys(of)).toHaveLength(200);
    expect(of[0]?.[0]).toHaveLength(200);
    expect(of[0]?.[0]?.endsWith('…')).toBe(true);
  });

  it('are read of a capture that was stopped and of a HAR file', async () => {
    const p = shop();
    p.control({ name: 'networkRead' });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last().kept, { timeout: 5_000 }).toBe(true);
    expect((await p.cells(COLUMNS, [3]))?.of).toEqual({ 3: ['trace-3', 'A1, 3', '•••', '•••'] });
    const file = join(state, 'shop.har');
    const entry = {
      startedDateTime: '2026-11-20T10:00:00.000Z',
      time: 10,
      request: { method: 'GET', url: 'https://shop.test/', headers: [] },
      response: {
        status: 200,
        headers: [{ name: 'Set-Cookie', value: `sid=${SECRET}` }],
        content: { size: 9, mimeType: 'application/json', text: '{"at":5}' },
      },
    };
    writeFileSync(file, JSON.stringify({ log: { version: '1.2', entries: [entry] } }));
    await p.after(() => p.control({ name: 'networkHar', file }), true);
    const of: NetworkColumn[] = [
      { field: 'json', name: 'at' },
      { field: 'header', name: 'set-cookie' },
    ];
    const told = (await p.cells(of, [0]))?.of[0];
    expect(told?.[0]).toBe('5');
    expect(told?.[1]).not.toContain(SECRET);
  });
});
