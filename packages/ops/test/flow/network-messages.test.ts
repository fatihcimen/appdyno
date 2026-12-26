import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkDetail, NetworkEntry, NetworkMessage } from '@appdyno/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { probeSetup, type FakeProbe } from './fake-probe.js';
import { callerOf } from './harness.js';

const SECRET = 's3cr3t-pass';
const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, s)).toISOString();

/** A socket's messages, each way by turns, the last with what the policy hides. */
const said = (n: number): NetworkMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    at: at(i),
    dir: i % 2 ? 'in' : 'out',
    type: 'text',
    bytes: 300,
    text: `${i === n - 1 ? `token ${SECRET} ` : ''}message ${i} ${'x'.repeat(300)}`,
  }));

const SOCKET: NetworkEntry = {
  at: at(0),
  method: 'GET',
  url: 'ws://live.test/orders',
  ms: 720_000,
  inFlight: true,
  kind: 'ws',
  messages: { in: 340, out: 2, lastAt: new Date(Date.now() - 240_000).toISOString() },
};

describe("a socket's and a stream's messages through the tool", () => {
  const setup = probeSetup();
  let probe: FakeProbe;
  beforeEach(() => ({ probe } = setup));
  const { context, refusal } = setup.helpers;

  it('lists each socket and stream as one line with its counts among fifty requests, and never a message', async () => {
    const call = callerOf(context([SECRET]));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    const requests = Array.from({ length: 50 }, (_, i): NetworkEntry => ({
      at: at(i),
      method: 'GET',
      url: `https://api.test/items/${i % 5}`,
      status: 200,
      ms: 20,
      bytes: 10,
    }));
    probe.entries = [
      ...requests.slice(0, 20),
      SOCKET,
      ...requests.slice(20, 40),
      { ...SOCKET, url: 'wss://live.test/chat', inFlight: undefined, status: 101, ms: 5_000 },
      { ...SOCKET, url: 'https://live.test/events', kind: 'sse', messages: { in: 7, out: 0 } },
      ...requests.slice(40),
    ];
    probe.details = { 20: { requestHeaders: {}, responseHeaders: {}, messages: said(12) } };
    const list = (await call('capture_network', { action: 'read' })).text.split('\n');
    expect(list.filter((l) => l.includes('live.test'))).toEqual([
      expect.stringMatching(
        /^20 GET ws:\/\/live\.test\/orders open 720 s, 340 in, 2 out, last message 4 min ago$/,
      ),
      '41 GET wss://live.test/chat 101 5000 ms, 340 in, 2 out',
      expect.stringMatching(/^42 GET https:\/\/live\.test\/events open 720 s, 7 in, 0 out$/),
    ]);
    // the requests stay folded, and nothing that is open stands as in flight
    expect(list.filter((l) => l.startsWith('  GET /items/'))).toHaveLength(5);
    expect(list.join('\n')).not.toMatch(/in flight|message \d+ x/);
  });

  it('gives the last ten messages with id, cut and cleaned, the ones with a text, and up to fifty', async () => {
    const call = callerOf(context([SECRET]));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    probe.entries = [{ ...SOCKET, messages: { in: 340, out: 2, lastAt: at(59) } }];
    probe.details = { 0: { requestHeaders: {}, responseHeaders: {}, messages: said(60) } };
    const one = (await call('capture_network', { action: 'read', id: 0 })).text.split('\n');
    expect(one.slice(0, 3)).toEqual([
      expect.stringMatching(/^0 GET ws:\/\/live\.test\/orders open 720 s, 340 in, 2 out/),
      'it has not ended: its headers and bodies are kept when it does',
      'messages: the last 10 of 60 kept',
    ]);
    expect(one).toHaveLength(13);
    expect(one[3]).toBe(`  12:00:50.000 out text 300 B: message 50 ${'x'.repeat(189)}`);
    expect(one.at(-1)).toMatch(/^ {2}12:00:59\.000 in text 300 B: token ••• message 59 x+$/);
    expect(one.join('\n')).not.toContain(SECRET);
    const some = await call('capture_network', { action: 'read', id: 0, contains: 'message 1' });
    const [head, ...shown] = some.text.split('\n').slice(2);
    expect(head).toBe('messages with message 1: the last 10 of 11 kept');
    expect(shown.map((l) => /message (\d+)/.exec(l)?.[1])).toEqual(
      Array.from({ length: 10 }, (_, i) => `1${i}`),
    );
    // hidden, a secret is no text to find, nor said back
    const hidden = await call('capture_network', { action: 'read', id: 0, contains: SECRET });
    expect(hidden.text).toContain('messages with •••: the last 0 of 0 kept');
    const many = await call('capture_network', { action: 'read', id: 0, limit: 200 });
    expect(many.text).toContain('messages: the last 50 of 60 kept');
    expect(many.text).not.toContain('were not kept');
    // what came once the capture's 20 MB were full is counted, and said not to be there
    probe.entries = [SOCKET];
    expect((await call('capture_network', { action: 'read', id: 0 })).text.split('\n').at(-1)).toBe(
      "its messages after 12:00:59.000 were not kept: the capture's 20 MB of bodies is full",
    );
  });

  it('says a socket whose texts were not kept, and lists requests to fifty where no limit is given', async () => {
    const call = callerOf(context([]));
    await call('capture_network', { action: 'start', via: 'probe' });
    probe.entries = [SOCKET];
    expect((await call('capture_network', { action: 'read', id: 0 })).text).toContain(
      'its messages are counted, and kept with bodies: true',
    );
    probe.entries = Array.from({ length: 60 }, (_, i) => ({
      method: 'GET',
      url: `https://api.test/${i}`,
      status: 500,
    }));
    expect((await call('capture_network', { action: 'read', status: '5xx' })).text).toMatch(
      /^50 of 60 from probe/,
    );
  });

  it('waits for a message by its text, says the nearest socket where none came, and writes them into a HAR', async () => {
    const call = callerOf(context([]));
    await call('capture_network', { action: 'start', via: 'probe', bodies: true });
    probe.entries = [SOCKET];
    const detail: NetworkDetail = {
      requestHeaders: {},
      responseHeaders: {},
      messages: [
        { at: at(1), dir: 'out', type: 'text', bytes: 13, text: '{"op":"hello"}' },
        { at: at(2), dir: 'in', type: 'binary', bytes: 3 },
        { at: at(3), dir: 'in', type: 'text', bytes: 17, text: '{"order":"ready"}' },
      ],
    };
    probe.details = { 0: detail };
    const found = await call('capture_network', {
      action: 'check',
      contains: 'live',
      has: 'order=ready',
    });
    expect(found.text).toMatch(/^found: 0 GET ws:\/\/live\.test\/orders open/);
    const missed = await refusal(
      call('capture_network', {
        action: 'check',
        contains: 'live',
        has: 'order=gone',
        timeoutMs: 0,
      }),
    );
    expect(missed.message).toMatch(/none of its 2 messages kept has order=gone$/);
    probe.entries = [{ ...SOCKET, inFlight: undefined, status: 101 }];
    await call('capture_network', { action: 'read', save: 'socket' });
    const har = JSON.parse(
      readFileSync(join(setup.dir, 'appdyno-network', 'socket.har'), 'utf8'),
    ) as { log: { entries: { _webSocketMessages: unknown[] }[] } };
    expect(har.log.entries[0]?._webSocketMessages).toEqual([
      { type: 'send', time: Date.parse(at(1)) / 1000, opcode: 1, data: '{"op":"hello"}' },
      { type: 'receive', time: Date.parse(at(2)) / 1000, opcode: 2, data: '', _size: 3 },
      { type: 'receive', time: Date.parse(at(3)) / 1000, opcode: 1, data: '{"order":"ready"}' },
    ]);
  });
});
