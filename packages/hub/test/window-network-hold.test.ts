import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  captureFolder,
  folderDetail,
  HOLD_MOST_MS,
  holdFor,
  probeEntries,
  writeControl,
  type NetworkEntry,
  type NetworkHeld,
} from '@appdyno/core';
import { captures } from '@appdyno/ops';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import {
  editWords,
  EMPTIED,
  FILE_BODY,
  HELD_MOST,
  HIDDEN_SENT,
  newWords,
  NO_VALUE,
  NOT_HEADER,
  NOT_HELD,
  NOT_URL,
  OWN_HOST,
  SAME_NAME,
  type HeldForm,
} from '../src/window-network-hold.js';
import { notCalled } from '../src/window-network-repeat.js';
import { windowNetwork } from '../src/window-network.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-held-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const SHOWN: HeldForm = {
  id: 3,
  at: 'request',
  method: 'POST',
  url: 'https://api.test/v1/pay?token=•••',
  headers: [
    { name: 'Authorization', value: '•••' },
    { name: 'Content-Type', value: 'application/json' },
  ],
  body: '{"amount":5}',
  size: 12,
  until: 0,
  most: 0,
};

describe("the edits a person's editor makes of a held request", () => {
  it('never treats text typed into the body as a file to read', () => {
    expect(() => editWords(SHOWN, { body: '@example.txt' })).toThrow(FILE_BODY);
    expect(editWords({ ...SHOWN, body: '@text' }, { body: '@text' })).toEqual([]);
    expect(editWords(SHOWN, { body: 'test@example.test' })).toEqual(['body=test@example.test']);
  });

  it('are what changed, a header with no line taken out', () => {
    expect(
      editWords(SHOWN, {
        method: 'post',
        headers: 'Authorization: •••\nContent-Type: application/json',
      }),
    ).toEqual([]);
    expect(
      editWords(SHOWN, {
        method: 'put',
        headers: 'Authorization: •••\nX-Try: 2',
        body: '{"amount":7}',
      }),
    ).toEqual(['method=PUT', 'X-Try: 2', 'Content-Type:', 'body={"amount":7}']);
    expect(editWords({ ...SHOWN, at: 'answer', status: 200 }, { status: '503' })).toEqual([
      'status=503',
    ]);
  });

  it('send no hidden value, and no request to another host', () => {
    expect(() => editWords(SHOWN, { url: 'https://api.test/v2/pay?token=•••' })).toThrow(
      HIDDEN_SENT,
    );
    expect(() => editWords(SHOWN, { headers: 'Authorization: Bearer •••x' })).toThrow(HIDDEN_SENT);
    expect(() => editWords(SHOWN, { url: 'https://other.test/v1/pay' })).toThrow(OWN_HOST);
    expect(editWords(SHOWN, { url: 'https://api.test/v2/pay' })).toEqual(['path=/v2/pay']);
  });

  it('are refused where a line is no header, which taken as none would take one out unsaid', () => {
    expect(() =>
      editWords(SHOWN, { headers: 'Authorization •••\nContent-Type: application/json' }),
    ).toThrow(NOT_HEADER);
    expect(() => editWords(SHOWN, { headers: 'Authorization: •••\n: text/plain' })).toThrow(
      NOT_HEADER,
    );
    // an empty line is none
    const spaced = 'Authorization: •••\n\n  \nContent-Type: application/json\n';
    expect(editWords(SHOWN, { headers: spaced })).toEqual([]);
  });

  it('are refused where a name is given twice or a header has no value, as one of them would go unsaid', () => {
    expect(() =>
      newWords({ method: 'GET', url: 'https://api.test/a', headers: 'X-A: 1\nx-a: 2' }),
    ).toThrow(SAME_NAME);
    expect(() => newWords({ method: 'GET', url: 'https://api.test/a', headers: 'X-A:' })).toThrow(
      NO_VALUE,
    );
    const both = 'Authorization: •••\nContent-Type: application/json';
    expect(() =>
      editWords(SHOWN, { headers: `${both}\nSet-Cookie: a=1\nSet-Cookie: b=2` }),
    ).toThrow(SAME_NAME);
    expect(() => editWords(SHOWN, { headers: `${both}\nX-Try:` })).toThrow(NO_VALUE);
    // one that came with no value is left as it was
    const empty = { ...SHOWN, headers: [...SHOWN.headers, { name: 'X-Try', value: '' }] };
    expect(editWords(empty, { headers: `${both}\nX-Try:` })).toEqual([]);
  });

  it('are refused where a field is emptied, which sent as it was is not what the editor shows', () => {
    expect(() => editWords(SHOWN, { url: ' ' })).toThrow(NOT_URL);
    expect(() => editWords(SHOWN, { method: '' })).toThrow(EMPTIED);
    expect(() => editWords({ ...SHOWN, at: 'answer', status: 200 }, { status: '' })).toThrow(
      EMPTIED,
    );
  });
});

describe('the Network pane on a request a rule holds', () => {
  /** A window on a capture whose folder holds one request held, as its holder holds it until it goes on. */
  function pane() {
    const t = setup(new FakeDevice());
    const { dir, log } = captureFolder();
    writeControl(dir, { bodies: true, rules: [] });
    appendFileSync(log, '');
    captures.write(t.device.serial, {
      via: 'probe',
      since: Date.now(),
      handle: { via: 'probe', dir, log, app: 'dev.app' },
      bodies: true,
    });
    Object.assign(t.device, {
      network: {
        paths: () => Promise.resolve([{ via: 'probe', sees: 'requests' }]),
        start: () => Promise.resolve({}),
        read: () => Promise.resolve({ entries: probeEntries(readFileSync(log, 'utf8')) }),
        stop: () => Promise.resolve({ entries: [] }),
        control: () => undefined,
      },
    });
    const line = (o: object) => appendFileSync(log, `${JSON.stringify(o)}\n`);
    const at = Date.now();
    const held: NetworkHeld = {
      key: `${process.pid}-1`,
      n: 1,
      at,
      until: at + 10_000,
      phase: 'request',
      request: {
        method: 'POST',
        url: 'https://api.test/v1/pay',
        headers: { Authorization: 'Bearer real-77', 'Content-Type': 'application/json' },
        body: '{"amount":5}',
        size: 12,
      },
    };
    line({ begin: 1, at, method: 'POST', url: held.request.url });
    line({ hold: 1, at, phase: 'request', until: held.until, key: held.key });
    const longer = (until: number) =>
      line({ hold: 1, at: Date.now(), phase: 'request', until, key: held.key });
    const went = holdFor(dir, held, () => undefined, longer).then((r) => {
      line({ hold: 1, at: Date.now(), let: r.said });
      return r.go;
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
    const control = (m: Record<string, unknown>) =>
      network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
    const told = (has: string) => said.filter((m) => m.op === 'network' && has in m).at(-1) ?? {};
    const answered = () => said.filter((m) => m.op === 'answer').at(-1);
    return {
      went,
      control,
      told,
      answered,
      line,
      rules: () => captures.read(t.device.serial)?.rules,
    };
  }

  it('shows it cleaned, and lets it go as the editor holds it, its hidden values as they were sent', async () => {
    const p = pane();
    p.control({ name: 'networkHeld', id: 0 });
    await expect
      .poll(() => p.told('held').held)
      .toMatchObject({
        id: 0,
        at: 'request',
        method: 'POST',
        headers: [
          { name: 'Authorization', value: '•••' },
          { name: 'Content-Type', value: 'application/json' },
        ],
        body: '{"amount":5}',
      });
    p.control({
      name: 'networkRelease',
      id: 0,
      method: 'PUT',
      headers: 'Authorization: •••\nContent-Type: application/json\nX-Try: 2',
      body: '{"amount":9}',
    });
    expect(await p.went).toMatchObject({
      method: 'PUT',
      headers: { Authorization: 'Bearer real-77', 'X-Try': '2' },
      body: '{"amount":9}',
    });
    await expect
      .poll(() => p.answered())
      .toMatchObject({ ok: true, text: 'Continued, edited', id: 0 });
    p.control({ name: 'networkHeld', id: 0 });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NOT_HELD });
  });

  it('fails it, and refuses an edit that would send what it hides, or a file it names', async () => {
    const p = pane();
    p.control({ name: 'networkRelease', id: 0, headers: 'Authorization: Bearer •••x' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: HIDDEN_SENT, id: 0 });
    // what goes on next is the fail, so neither refusal let it go
    p.control({ name: 'networkRelease', id: 0, body: '@/etc/hosts' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: FILE_BODY, id: 0 });
    p.control({ name: 'networkRelease', id: 0, fail: 'offline' });
    expect(await p.went).toMatchObject({ fail: 'offline' });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Failed it', id: 0 });
  });

  it('pauses requests like one chosen by its method too, a GET no POST to its address', async () => {
    const p = pane();
    const cart = { at: Date.now(), url: 'https://api.test/v1/cart', status: 200, ms: 3 };
    p.line({ ...cart, method: 'GET' });
    p.control({ name: 'networkHoldFrom', id: 1, answer: false });
    await expect.poll(() => p.rules()).toEqual(['"api.test/v1/cart" method=GET hold']);
    p.control({ name: 'networkRelease', id: 0 });
    await p.went;
  });

  it('holds it as much longer as a person asks, to the longest a pause can be and no longer', async () => {
    const p = pane();
    p.control({ name: 'networkHeld', id: 0 });
    await expect.poll(() => p.told('held').held).toMatchObject({ id: 0 });
    const { until, most } = p.told('held').held as HeldForm;
    expect(most - until).toBe(HOLD_MOST_MS - 10_000);
    p.control({ name: 'networkHoldLonger', id: 0, ms: 30_000 });
    // its holder's line says its new time, which the list has
    const first = () => (p.told('entries').entries as NetworkEntry[] | undefined)?.[0];
    await expect.poll(() => first()?.holding?.until).toBe(new Date(until + 30_000).toISOString());
    p.control({ name: 'networkHoldLonger', id: 0, ms: HOLD_MOST_MS });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: HELD_MOST });
    await expect.poll(() => first()?.holding?.until).toBe(new Date(most).toISOString());
    p.control({ name: 'networkRelease', id: 0 });
    await p.went;
    p.control({ name: 'networkHoldLonger', id: 0, ms: 30_000 });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NOT_HELD });
  });
});

/** A window on a capture that holds one POST to a server of this Mac, what that server got, and what was asked of a person. */
async function sending(asks?: 'person') {
  const got: { method: string; url: string; auth: string | undefined; body: string }[] = [];
  const web = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      got.push({
        method: req.method ?? '',
        url: req.url ?? '',
        auth: req.headers.authorization,
        body: Buffer.concat(parts).toString(),
      });
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
  const port = (web.address() as AddressInfo).port;
  const t = setup(new FakeDevice());
  if (asks) t.ctx.policy.asks = asks;
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: true, rules: [] });
  writeFileSync(
    join(dir, 'bodies', '7-1.json'),
    JSON.stringify({
      requestHeaders: { Authorization: 'Bearer real-88', 'Content-Type': 'application/json' },
      responseHeaders: {},
      requestBody: '{"n":1}',
      requestBodySize: 7,
    }),
  );
  appendFileSync(
    log,
    `${JSON.stringify({ at: Date.now(), method: 'POST', url: `http://localhost:${port}/order`, status: 201, ms: 3, bytes: 2, detail: '7-1' })}\n`,
  );
  captures.write(t.device.serial, {
    via: 'probe',
    since: Date.now(),
    handle: { via: 'probe', dir, log, app: 'dev.app' },
    bodies: true,
  });
  Object.assign(t.device, {
    network: {
      paths: () => Promise.resolve([{ via: 'probe', sees: 'requests' }]),
      start: () => Promise.resolve({}),
      read: () => Promise.resolve({ entries: probeEntries(readFileSync(log, 'utf8')) }),
      stop: () => Promise.resolve({ entries: [] }),
      control: () => undefined,
      detail: folderDetail,
      // a simulator's, whose loopback is this Mac's
      sharesMacNetwork: true,
    },
  });
  const said: Record<string, unknown>[] = [];
  const asked: string[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const network = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    sends.call,
    {
      recording: t.flow.recording,
      measuring: () => false,
      inOrder: t.flow.inOrder,
      // the window's own question, answered yes as a person would
      ask: (question) => {
        asked.push(question);
        return Promise.resolve(true);
      },
    },
  );
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  const told = (has: string) => said.filter((m) => m.op === 'network' && has in m).at(-1) ?? {};
  const answered = () => said.filter((m) => m.op === 'answer').at(-1);
  return { got, port, asked, control, told, answered, close: () => web.close() };
}

describe('the Network pane sending a request again from this Mac', () => {
  it('shows it cleaned, asks the window first for a POST, and sends what the editor changed with what it hid', async () => {
    const { got, port, asked, control, told, answered, close } = await sending('person');
    control({ name: 'networkRepeatForm', id: 0 });
    await expect
      .poll(() => told('repeat').repeat)
      .toMatchObject({
        id: 0,
        method: 'POST',
        headers: [
          { name: 'Authorization', value: '•••' },
          { name: 'Content-Type', value: 'application/json' },
        ],
        body: '{"n":1}',
      });
    // asked for as it was sent, it says so, as what is edited from it must
    expect(told('repeat').repeat).not.toHaveProperty('real');
    control({ name: 'networkRepeatForm', id: 0, real: true });
    await expect
      .poll(() => told('repeat').repeat)
      .toMatchObject({
        headers: [{ name: 'Authorization', value: 'Bearer real-88' }, { name: 'Content-Type' }],
        real: true,
      });
    // a typed body that would name a file is refused before anything is asked or sent: the one question and the one
    // request below are the next edit's
    control({ name: 'networkRepeat', id: 0, body: '@/etc/hosts' });
    await expect.poll(() => answered()).toMatchObject({ ok: false, text: FILE_BODY, id: 0 });
    control({
      name: 'networkRepeat',
      id: 0,
      url: `http://localhost:${port}/order?again=1`,
      headers: 'Authorization: •••\nContent-Type: application/json',
      body: '{"n":2}',
    });
    await expect.poll(() => got.length).toBe(1);
    expect(got[0]).toEqual({
      method: 'POST',
      url: '/order?again=1',
      auth: 'Bearer real-88',
      body: '{"n":2}',
    });
    expect(asked).toEqual([
      expect.stringMatching(
        /^Send POST http:\/\/localhost:\d+\/order\?again=1 again from this Mac on /,
      ),
    ]);
    // answered with the number of the row it made, which the window opens on
    await expect
      .poll(() => answered())
      .toMatchObject({ ok: true, text: 'Sent again from this Mac', id: 0, sent: 1 });
    // the row it made, by which the window chooses it and compares it with the one it came from
    const listed = () => told('entries').entries as Record<string, unknown>[] | undefined;
    await expect.poll(() => listed()?.find((e) => e.id === 1)).toMatchObject({ again: 0 });
    close();
  });

  it('sends it several times, asked about once, each a row of its own with what was hidden in it sent', async () => {
    const { got, asked, control, told, close } = await sending('person');
    control({ name: 'networkRepeatMany', id: 0, times: 3, atOnce: 1 });
    await expect.poll(() => told('runs').runs).toMatchObject({ over: true, kinds: 1 });
    expect(got).toHaveLength(3);
    expect(new Set(got.map((g) => [g.method, g.auth, g.body].join(' ')))).toEqual(
      new Set(['POST Bearer real-88 {"n":1}']),
    );
    expect(asked).toEqual([expect.stringContaining('It goes 3 times')]);
    const { done } = told('runs').runs as { done: { id: number; status: number }[] };
    expect(done.map((d) => [d.id, d.status])).toEqual([
      [1, 200],
      [2, 200],
      [3, 200],
    ]);
    const listed = () => told('entries').entries as Record<string, unknown>[] | undefined;
    await expect.poll(() => listed()?.filter((e) => e.again === 0)).toHaveLength(3);
    expect(JSON.stringify(told('runs'))).not.toContain('real-88');
    close();
  });

  it('lets no more of them go once Stop is pressed in the window', async () => {
    const { got, control, told, close } = await sending();
    control({ name: 'networkRepeatMany', id: 0, times: 50, atOnce: 1 });
    await expect.poll(() => got.length).toBeGreaterThan(0);
    control({ name: 'networkRepeatStop' });
    await expect.poll(() => told('runs').runs).toMatchObject({ over: true, stopped: true });
    expect(got.length).toBeLessThan(50);
    close();
  });

  it('sends a new one with only what a person wrote, and opens it by its number', async () => {
    const { got, port, asked, control, answered, close } = await sending('person');
    control({
      name: 'networkNew',
      url: ` http://localhost:${port}/health?deep=1 `,
      method: 'get',
      headers: 'X-Try: 1\n\nAccept: application/json',
      body: '',
    });
    await expect
      .poll(() => answered())
      .toMatchObject({ ok: true, text: 'Sent from this Mac', new: true, sent: 1 });
    expect(got).toEqual([{ method: 'GET', url: '/health?deep=1', auth: undefined, body: '' }]);
    // a read is asked of nobody; one that may change something is, as a repeat is
    expect(asked).toEqual([]);
    control({
      name: 'networkNew',
      url: `http://localhost:${port}/order`,
      method: 'POST',
      body: '{"n":3}',
    });
    await expect.poll(() => answered()).toMatchObject({ ok: true, sent: 2 });
    expect(got.at(-1)).toMatchObject({ method: 'POST', body: '{"n":3}' });
    // it was never sent before, and the question does not say that it was
    expect(asked).toEqual([
      expect.stringMatching(/^Send POST http:\/\/localhost:\d+\/order from this Mac on /),
    ]);
    close();
  });

  it('refuses a new one a person can put right in the words of the window', async () => {
    const { got, port, control, answered, close } = await sending();
    const url = `http://localhost:${port}/order`;
    const refusals: [Record<string, unknown>, string][] = [
      [{ url: 'localhost/order' }, NOT_URL],
      [{ url: 'ftp://localhost/order' }, NOT_URL],
      [{ url, method: ' ' }, EMPTIED],
      [{ url, headers: 'Accept' }, NOT_HEADER],
      [{ url, headers: 'Authorization: •••' }, HIDDEN_SENT],
      [{ url, method: 'POST', body: '@/etc/hosts' }, FILE_BODY],
      [{ url: 'https://other.test/v1' }, notCalled('https://other.test')],
    ];
    for (const [form, text] of refusals) {
      control({ name: 'networkNew', method: 'GET', ...form });
      await expect.poll(() => answered()).toMatchObject({ ok: false, new: true, text });
    }
    expect(got).toEqual([]);
    close();
  });
});
