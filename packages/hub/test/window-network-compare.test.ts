import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

const SHOP = join(import.meta.dirname, '../../testing/src/fixtures/shop.har');

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-compare-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

/** What the window is told of two of a file's requests compared. */
async function compared(file: string, id: number, diff: number) {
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
  network.onWindow({ op: 'control', name: 'networkHar', file });
  await expect.poll(() => said.some((m) => 'har' in m)).toBe(true);
  network.onWindow({ op: 'control', name: 'networkCompare', id, diff });
  await expect.poll(() => said.some((m) => 'compare' in m)).toBe(true);
  await network.end();
  return said.find((m) => 'compare' in m)?.compare as Record<string, unknown>;
}

const har = (entries: Record<string, unknown>[]) =>
  JSON.stringify({ log: { version: '1.2', creator: { name: 'x', version: '1' }, entries } });

describe("two of a file's requests compared in the Network window", () => {
  it('says which two, each place they differ as it was and is, their headers and their time apart', async () => {
    const told = await compared(SHOP, 9, 8);
    expect(told.was).toMatchObject({
      method: 'POST',
      url: 'https://api.shop.test/v1/checkout',
      status: 500,
      ms: 2367,
      at: '2026-12-19T16:00:03.320Z',
    });
    expect(told.now).toMatchObject({ status: 201, ms: 96 });
    // a place one of them lacks has no value there, so the window says it came or went in its own words
    expect(told.differ).toEqual([
      { in: 'status', was: '500', now: '201' },
      { in: 'request', at: 'attempt', was: '2', now: '3' },
      { in: 'response', at: 'code', was: '"CARD_DECLINED_DEMO"' },
      { in: 'response', at: 'message', was: '"Ödeme başarısız. Tekrar dene."' },
      { in: 'response', at: 'orderId', now: '"test-42"' },
      { in: 'response', at: 'amount', now: '380' },
    ]);
    expect(told.headers).toEqual([
      { in: 'request', at: 'X-Fixture', was: 'fx-09', now: 'fx-10' },
      { in: 'response', at: 'X-Request-Id', was: 'trace-09', now: 'trace-10', always: true },
    ]);
    expect(told).toMatchObject({ id: 9, diff: 8 });
  });

  it('tells a JSON null from a field that is not there, and bodies that are no JSON by their size', async () => {
    const file = join(state, 'null.har');
    const entry = (text: string, url = 'https://a.test/x?page=1') => ({
      request: { method: 'GET', url, headers: [] },
      response: { status: 200, headers: [], content: { text } },
    });
    writeFileSync(
      file,
      har([
        entry('{"a":null,"b":1}'),
        entry('{"b":null}', 'https://a.test/x?page=2'),
        entry('plain'),
      ]),
    );
    const told = await compared(file, 1, 0);
    expect(told.differ).toEqual([
      { in: 'query', at: 'page', was: '"1"', now: '"2"' },
      { in: 'response', at: 'a', was: 'null' },
      { in: 'response', at: 'b', was: '1', now: 'null' },
    ]);
    expect(told.headers).toEqual([]);
    const text = await compared(file, 2, 1);
    expect(text.unlike).toEqual([{ in: 'response', was: 10, now: 5 }]);
  });

  it('says where only the part of two bodies that was kept could be compared', async () => {
    const file = join(state, 'part.har');
    const entry = () => ({
      request: { method: 'GET', url: 'https://a.test/x', headers: [] },
      response: { status: 200, headers: [], content: { size: 900, text: 'start' } },
    });
    writeFileSync(file, har([entry(), entry()]));
    const told = await compared(file, 1, 0);
    expect(told).toMatchObject({ differ: [], unlike: [], unsure: ['response'] });
  });

  it('takes the one made first as the earlier, wherever the file lists it', async () => {
    const file = join(state, 'late.har');
    const entry = (startedDateTime: string, status: number) => ({
      startedDateTime,
      request: { method: 'GET', url: 'https://a.test/x', headers: [] },
      response: { status, headers: [], content: {} },
    });
    writeFileSync(
      file,
      har([entry('2026-11-20T12:00:05.000+03:00', 201), entry('2026-11-20T09:00:01.000Z', 500)]),
    );
    const told = await compared(file, 1, 0);
    expect(told).toMatchObject({ id: 0, diff: 1 });
    expect(told.differ).toEqual([{ in: 'status', was: '500', now: '201' }]);
  });

  it('says that a hidden header differs, and neither value', async () => {
    const file = join(state, 'hidden.har');
    const entry = (token: string) => ({
      request: {
        method: 'GET',
        url: 'https://a.test/me',
        headers: [{ name: 'Authorization', value: `Bearer ${token}` }],
      },
      response: { status: 200, headers: [], content: {} },
    });
    writeFileSync(file, har([entry('first0123456789abc'), entry('second123456789abc')]));
    const told = await compared(file, 1, 0);
    expect(told.headers).toEqual([{ in: 'request', at: 'Authorization', was: '•••', now: '•••' }]);
    expect(JSON.stringify(told)).not.toMatch(/first0123|second123/);
  });
});
