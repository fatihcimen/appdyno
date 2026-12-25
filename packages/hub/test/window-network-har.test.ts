import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFolder, writeControl } from '@appdyno/core';
import { captures } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { HAR_CHANGED, HAR_CUT, HAR_EMPTY, HAR_UNREAD } from '../src/window-network-har.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-har-pane-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const DOT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** A CI's HAR: a login answered with JSON, its phases measured, and a picture. */
const HAR = {
  log: {
    version: '1.2',
    entries: [
      {
        startedDateTime: '2026-11-20T10:00:00.000Z',
        time: 120,
        serverIPAddress: '203.0.113.7',
        request: {
          method: 'POST',
          url: 'https://api.test/login?token=abc123',
          httpVersion: 'HTTP/2',
          headers: [
            { name: 'Authorization', value: 'Bearer abcdefgh12345678' },
            { name: 'Accept', value: '*/*' },
          ],
          bodySize: 21,
          postData: { mimeType: 'application/json', text: '{"user":"grace","n":1}' },
        },
        response: {
          status: 200,
          headers: [{ name: 'Content-Type', value: 'application/json' }],
          content: { size: 11, mimeType: 'application/json', text: '{"ok":true}' },
        },
        timings: { dns: 5, connect: 40, ssl: 30, send: 0, wait: 60, receive: 15 },
      },
      {
        startedDateTime: '2026-11-20T10:00:01.000Z',
        time: 9,
        request: { method: 'GET', url: 'https://cdn.test/dot.png', headers: [] },
        response: {
          status: 200,
          headers: [{ name: 'Content-Type', value: 'image/png' }],
          content: { size: 67, mimeType: 'image/png', text: DOT, encoding: 'base64' },
        },
      },
    ],
  },
};

/** A window's Network pane while appdyno's proxy captures, its requests in their folder. */
function pane() {
  const t = setup(new FakeDevice());
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: true, rules: [] });
  writeFileSync(
    log,
    `${JSON.stringify({ at: 1_000, method: 'GET', url: 'http://live.test/a', status: 200, ms: 3 })}\n`,
  );
  captures.write(t.device.serial, {
    via: 'proxy',
    since: Date.now(),
    handle: { via: 'proxy', dir, log, port: 1, ca: join(dir, 'ca.pem') },
    proxy: '127.0.0.1:1',
    bodies: true,
  });
  const said: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const network = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    sends.call,
    { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder },
  );
  const told = (has: string) => said.filter((m) => m.op === 'network' && has in m).at(-1) ?? {};
  const answered = () => said.filter((m) => m.op === 'answer').at(-1) ?? {};
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  return { said, network, told, answered, control };
}

describe('a HAR file opened in the Network pane', () => {
  it('lists its requests by their place, cleaned, in place of the capture, which goes on and comes back once it closes', async () => {
    const p = pane();
    const file = join(state, 'ci run.har');
    writeFileSync(file, JSON.stringify(HAR));
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.told('entries').capturing).toBe('proxy');
    p.control({ name: 'networkHar', file });
    await expect.poll(() => p.told('har').har).toBe('ci run.har');
    expect(p.told('har')).toMatchObject({ total: 2 });
    // what the pane was told of the capture stands: the file holds the list alone
    expect(p.told('har')).not.toHaveProperty('capturing');
    expect(p.told('har').entries).toMatchObject([
      { id: 0, method: 'POST', url: 'https://api.test/login?token=•••', status: 200 },
      { id: 1, method: 'GET', url: 'https://cdn.test/dot.png' },
    ]);
    // the capture is read again, and told nothing while the HAR holds the list
    const before = p.said.length;
    p.control({ name: 'networkRead' });
    await new Promise((r) => setTimeout(r, 200));
    expect(p.said.slice(before).filter((m) => m.op === 'network')).toEqual([]);
    p.control({ name: 'networkHar' });
    await expect.poll(() => p.told('entries').capturing).toBe('proxy');
    expect(p.told('entries')).not.toHaveProperty('har');
    await p.network.end();
  });

  it("gives a request whole as a capture's, its secrets hidden, its phases as the file has them, and a picture to draw", async () => {
    const p = pane();
    const file = join(state, 'ci.har');
    writeFileSync(file, JSON.stringify(HAR));
    p.control({ name: 'networkHar', file });
    await expect.poll(() => p.told('har').har).toBe('ci.har');
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => (p.told('detail').detail as { id?: number } | undefined)?.id).toBe(0);
    const login = p.told('detail').detail as Record<string, unknown>;
    expect(login).toMatchObject({
      har: true,
      kept: true,
      request: { method: 'POST', url: 'https://api.test/login?token=•••', status: 200 },
      requestHeaders: [
        { name: 'Authorization', value: '•••' },
        { name: 'Accept', value: '*/*' },
      ],
      requestBody: '{"user":"grace","n":1}',
      requestBodySize: 21,
      responseBody: '{"ok":true}',
      timings: { dns: 5, connect: 40, tls: 30, wait: 60, receive: 15, har: true, proto: 'HTTP/2' },
    });
    expect(JSON.stringify(login)).not.toContain('abcdefgh12345678');
    p.control({ name: 'networkDetail', id: 1 });
    await expect.poll(() => (p.told('detail').detail as { id?: number } | undefined)?.id).toBe(1);
    expect(p.told('detail').detail).toMatchObject({ responseImage: DOT, responseBodySize: 67 });
    expect(p.told('detail').detail).not.toHaveProperty('responseBody');
    // copied from the file, whose places are not the capture's
    p.control({ name: 'networkCurl', id: 0 });
    await expect
      .poll(() => p.told('copy').copy)
      .toBe(
        `curl -X POST 'https://api.test/login?token=•••' -H 'Authorization: •••' -H 'Accept: */*' --data-raw '{"user":"grace","n":1}'`,
      );
    // one changed since it was opened is opened again, not read by places that moved
    writeFileSync(file, JSON.stringify({ log: { entries: HAR.log.entries.slice(1) } }));
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => p.answered().text).toBe(HAR_CHANGED);
    await p.network.end();
  });

  it('says of a file cut short that requests may be missing, and not that it holds none', async () => {
    const p = pane();
    const entry = {
      request: { method: 'GET', url: 'https://a.test/x' },
      response: { status: 200 },
    };
    const whole = JSON.stringify({ log: { entries: [entry, entry] } });
    const cut = join(state, 'cut.har');
    writeFileSync(cut, whole.slice(0, -20));
    p.control({ name: 'networkHar', file: cut });
    await expect.poll(() => p.told('har')).toMatchObject({ total: 1, note: HAR_CUT });
    const bare = join(state, 'bare-cut.har');
    writeFileSync(bare, whole.slice(0, 40));
    p.control({ name: 'networkHar', file: bare });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: HAR_CUT });
    const full = join(state, 'whole.har');
    writeFileSync(full, whole);
    p.control({ name: 'networkHar', file: full });
    await expect.poll(() => p.told('har').total).toBe(2);
    expect(p.told('har')).not.toHaveProperty('note');
    await p.network.end();
  });

  it('refuses one with no request, or that is no HAR, and keeps the capture in the list, read as often', async () => {
    const p = pane();
    p.network.onWindow({ op: 'paneWatch', pane: 'network', on: true });
    await expect.poll(() => p.told('entries').capturing).toBe('proxy');
    const empty = join(state, 'empty.har');
    writeFileSync(empty, JSON.stringify({ log: { entries: [] } }));
    p.control({ name: 'networkHar', file: empty });
    await expect.poll(() => p.answered().text).toBe(HAR_EMPTY);
    const other = join(state, 'notes.har');
    writeFileSync(other, 'hello');
    p.control({ name: 'networkHar', file: other });
    await expect.poll(() => p.answered().text).toBe(HAR_UNREAD);
    p.control({ name: 'networkHar', file: join(state, 'gone.har') });
    await expect.poll(() => p.said.filter((m) => m.text === HAR_UNREAD).length).toBe(2);
    expect(p.told('har')).toEqual({});
    // the capture is still read every few seconds, as before the file was refused
    const listed = () => p.said.filter((m) => m.op === 'network' && 'entries' in m).length;
    const before = listed();
    await expect.poll(listed, { timeout: 8_000 }).toBeGreaterThan(before);
    await p.network.end();
  });
});
