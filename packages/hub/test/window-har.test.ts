import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ViewerLink, ViewerMessage } from '@appdyno/core';
import { DEFAULT_POLICY, openHar, ServerContext } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runHub } from '../src/hub.js';
import { HAR_STAGE } from '../src/window-har.js';
import { HAR_CUT, HAR_OPENED, HAR_TWO, HAR_UNREAD } from '../src/window-network-har.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-har-window-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const request = (at: number, path: string, status: number, text: string) => ({
  startedDateTime: `2026-11-20T10:00:0${at}.000Z`,
  time: 10 * (at + 1),
  request: {
    method: 'POST',
    url: `https://shop.test${path}`,
    headers: [{ name: 'Authorization', value: 'Bearer abcdefgh12345678' }],
    postData: { mimeType: 'application/json', text: `{"attempt":${at + 1}}` },
  },
  response: {
    status,
    headers: [{ name: 'Content-Type', value: 'application/json' }],
    content: { size: text.length, mimeType: 'application/json', text },
  },
});
const HAR = JSON.stringify({
  log: {
    version: '1.2',
    entries: [
      request(0, '/checkout?token=abc123', 500, '{"trace":"trace-09"}'),
      request(1, '/checkout', 201, '{"order":7}'),
      request(2, '/cart', 200, '{"total":380}'),
    ],
  },
});

/** The hub of a Mac with no device, its window held by the test. */
async function hub() {
  let listener: (m: ViewerMessage) => void = () => undefined;
  let ended: (tail: string) => void = () => undefined;
  const told: Record<string, unknown>[] = [];
  const link: ViewerLink = {
    send: (m) => told.push(m),
    onMessage: (l) => (listener = l),
    onExit: (l) => (ended = l),
    kill: () => ended(''),
  };
  const done = runHub(new ServerContext(DEFAULT_POLICY, []), {
    focus: false,
    log: () => undefined,
    viewer: () => link,
  });
  await vi.waitFor(() => expect(told.some((m) => m.op === 'hub')).toBe(true));
  /** What the file's own window was told last with that field. */
  const last = (field: string) =>
    told.findLast((m) => m.stage === HAR_STAGE && m.op === 'network' && field in m) ?? {};
  return {
    told,
    last,
    answers: () => told.filter((m) => m.stage === HAR_STAGE && m.op === 'answer'),
    control: (m: Record<string, unknown>) => {
      listener({ op: 'control', stage: HAR_STAGE, ...m } as ViewerMessage);
    },
    say: (m: ViewerMessage) => {
      listener(m);
    },
    async close() {
      listener({ op: 'closed' });
      ended('');
      await done;
    },
  };
}

const written = (name: string, text: string) => {
  const file = join(state, name);
  writeFileSync(file, text);
  return file;
};

describe('a HAR file opened with no device', () => {
  it('lists the requests by the places an agent reads them by, cleaned, in a window of its own', async () => {
    const h = await hub();
    const file = written('ci run.har', HAR);
    h.control({ name: 'networkHar', file });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ har: 'ci run.har', total: 3 }));
    const ids = (h.last('har').entries as { id: number }[]).map((e) => e.id);
    expect(ids).toEqual((await openHar(file)).entries.map((e) => e.id));
    expect(h.last('har').entries).toMatchObject([
      { method: 'POST', url: 'https://shop.test/checkout?token=•••', status: 500 },
      { url: 'https://shop.test/checkout', status: 201 },
      { url: 'https://shop.test/cart', status: 200 },
    ]);
    expect(h.answers().at(-1)).toMatchObject({ ok: true, text: HAR_OPENED });
    await h.close();
  });

  it('reads one whole, compares two and looks in their bodies, as on a device', async () => {
    const h = await hub();
    h.control({ name: 'networkHar', file: written('ci.har', HAR) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ total: 3 }));
    h.control({ name: 'networkDetail', id: 0 });
    await vi.waitFor(() =>
      expect(h.last('detail').detail).toMatchObject({
        id: 0,
        har: true,
        responseBody: '{"trace":"trace-09"}',
      }),
    );
    expect(JSON.stringify(h.last('detail'))).not.toContain('abcdefgh12345678');
    h.control({ name: 'networkCompare', id: 1, diff: 0 });
    await vi.waitFor(() => expect(h.last('compare').compare).toMatchObject({ id: 1, diff: 0 }));
    h.control({ name: 'networkFind', words: 'trace-09' });
    await vi.waitFor(() =>
      expect(h.last('sought')).toMatchObject({ sought: { words: 'trace-09' } }),
    );
    expect(Object.keys((h.last('sought').inside as object[])[0] ?? {})).toEqual(['0']);
    await h.close();
  });

  it('copies one as code, its secrets hidden unless the person asked to see them', async () => {
    const h = await hub();
    h.control({ name: 'networkHar', file: written('ci.har', HAR) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ total: 3 }));
    h.control({ name: 'networkCurl', id: 0 });
    await vi.waitFor(() =>
      expect(h.last('copy').copy).toBe(
        `curl -X POST 'https://shop.test/checkout?token=•••' -H 'Authorization: •••' --data-raw '{"attempt":1}'`,
      ),
    );
    h.control({ name: 'networkUrlSession', id: 0, real: true });
    await vi.waitFor(() => expect(h.last('copy').copy).toContain('Bearer abcdefgh12345678'));
    h.control({ name: 'networkFetch', id: 2 });
    await vi.waitFor(() =>
      expect(h.last('copy').copy).toContain('await fetch("https://shop.test/cart"'),
    );
    await h.close();
  });

  it('keeps some of its requests, and saves a few of them in a HAR of their own', async () => {
    const h = await hub();
    h.control({ name: 'networkHar', file: written('ci.har', HAR) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ total: 3 }));
    h.control({ name: 'networkPin', ids: [2, 0], on: true });
    await vi.waitFor(() => expect(h.last('pins').pins).toEqual([0, 2]));
    const file = join(state, 'two.har');
    h.control({ name: 'networkSave', ids: [2, 0], file });
    await vi.waitFor(() =>
      expect(h.answers().at(-1)).toMatchObject({ ok: true, text: 'HAR saved: 2 requests', file }),
    );
    expect((await openHar(file)).entries.map((e) => e.url)).toEqual([
      'https://shop.test/checkout?token=•••',
      'https://shop.test/cart',
    ]);
    await h.close();
  });

  it('says what a file lacks as an agent hears it, and why one cannot be read', async () => {
    const h = await hub();
    h.control({ name: 'networkHar', file: written('cut.har', HAR.slice(0, HAR.length - 40)) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ har: 'cut.har', note: HAR_CUT }));
    const two = HAR.replace(/\}\}$/, ',"entries":[]}}');
    h.control({ name: 'networkHar', file: written('two.har', two) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ har: 'two.har', note: HAR_TWO }));
    h.control({ name: 'networkHar', file: written('no.har', 'not a HAR') });
    await vi.waitFor(() =>
      expect(h.answers().at(-1)).toMatchObject({ ok: false, text: HAR_UNREAD }),
    );
    await h.close();
  });

  it('shows the file asked for last, and none once its window closed while it was read', async () => {
    const h = await hub();
    const long = written(
      'long.har',
      HAR.replace(
        '"entries":[',
        `"entries":[${`${JSON.stringify(request(0, '/long', 200, 'x'.repeat(2_000)))},`.repeat(2_000)}`,
      ),
    );
    h.control({ name: 'networkHar', file: long });
    h.control({ name: 'networkHar', file: written('ci.har', HAR) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ har: 'ci.har' }));
    await new Promise((done) => setTimeout(done, 300));
    expect(h.last('har')).toMatchObject({ har: 'ci.har' });
    h.control({ name: 'networkHar', file: long });
    h.control({ name: 'networkHar' });
    await new Promise((done) => setTimeout(done, 400));
    expect(h.last('har')).toMatchObject({ har: 'ci.har' });
    await h.close();
  });

  it('reads nothing of a file its window has closed, and does nothing that needs a device', async () => {
    const h = await hub();
    h.control({ name: 'networkHar', file: written('ci.har', HAR) });
    await vi.waitFor(() => expect(h.last('har')).toMatchObject({ total: 3 }));
    const before = h.told.filter((m) => m.stage === HAR_STAGE).length;
    h.control({ name: 'networkStart', via: 'probe' });
    h.control({ name: 'networkMock', rule: '"shop.test/cart" status=503' });
    h.say({ op: 'paneWatch', pane: 'network', on: false, stage: HAR_STAGE });
    h.control({ name: 'networkHar' });
    h.control({ name: 'networkFind', words: 'trace-09' });
    h.control({ name: 'networkDetail', id: 0 });
    await new Promise((done) => setTimeout(done, 50));
    const since = h.told.filter((m) => m.stage === HAR_STAGE).slice(before);
    expect(since.filter((m) => 'detail' in m)).toEqual([]);
    expect(JSON.stringify(since)).not.toContain('"id":0');
    await h.close();
  });
});
