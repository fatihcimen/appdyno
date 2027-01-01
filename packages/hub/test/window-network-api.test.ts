import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_MANY, API_NONE } from '../src/window-network-api.js';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-api-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const SECRET = 'tok-0042-hidden';
const order = (id: number) => ({
  requestHeaders: { Authorization: `Bearer ${SECRET}` },
  responseHeaders: { 'Content-Type': 'application/json' },
  responseBody: JSON.stringify({ id, token: SECRET, buyer: 'grace' }),
});
type Saved = { paths: Record<string, Record<string, object>> };
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Saved;
type Pane = ReturnType<typeof running>;
const save = (p: Pane, name: string, ids: number[]) => {
  const file = join(state, name);
  p.control({ name: 'networkApi', file, ids });
  return file;
};

describe('the endpoints of the requests chosen, saved as an OpenAPI file', () => {
  it('are in the file a person chose, by types alone, from a capture that runs and one that stopped', async () => {
    const p = running(4, order);
    await p.after(() => p.control({ name: 'networkRead' }), true);
    for (const name of ['live.json', 'stopped.json']) {
      const file = save(p, name, [1, 2]);
      await expect
        .poll(() => p.answered())
        .toMatchObject({ ok: true, text: 'OpenAPI saved: 1 endpoint', file });
      expect(read(file).paths).toMatchObject({
        '/item/{id}': {
          get: {
            // what is kept past the stop has the whole header hidden, and with it how a request was signed in
            ...(name === 'live.json' && { security: [{ bearer: [] }] }),
            responses: {
              200: {
                content: { 'application/json': { schema: { required: ['id', 'token', 'buyer'] } } },
              },
            },
          },
        },
      });
      expect(readFileSync(file, 'utf8')).not.toMatch(/tok-0042|grace/);
      p.control({ name: 'networkStop' });
      await expect.poll(() => p.list().capturing).toBe(false);
    }
    await p.network.end();
  });

  it('are in one of a HAR file that is open too, and say how many requests no such file can hold', async () => {
    const p = running(4, order, { more: (id) => (id === 3 ? { kind: 'ws' } : {}) });
    await p.after(() => p.control({ name: 'networkRead' }), true);
    const har = join(state, 'all.har');
    p.control({ name: 'networkSave', file: har });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, file: har });
    const live = save(p, 'some.json', [0, 1, 3]);
    await expect
      .poll(() => p.answered())
      .toMatchObject({
        ok: true,
        text: 'OpenAPI saved: 2 endpoints. Requests left out: 1',
        file: live,
      });
    await p.after(() => p.control({ name: 'networkHar', file: har }), true);
    const file = save(p, 'har.json', [1, 2]);
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, file });
    expect(Object.keys(read(file).paths)).toEqual(['/item/{id}']);
    await p.network.end();
  });

  it('write nothing where none of them can be held, or there are more than are read together', async () => {
    const p = running(3, order, { more: () => ({ kind: 'ws' }) });
    await p.after(() => p.control({ name: 'networkRead' }), true);
    const none = save(p, 'none.json', [1]);
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: API_NONE });
    const many = save(
      p,
      'many.json',
      Array.from({ length: 1_001 }, (_, id) => id),
    );
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: API_MANY });
    expect([none, many].filter((file) => existsSync(file))).toEqual([]);
    await p.network.end();
  });
});
