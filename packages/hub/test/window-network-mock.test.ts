import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BODY_CAP,
  type NetworkControl,
  type NetworkDetail,
  type NetworkEntry,
  type NetworkSource,
} from '@appdyno/core';
import { captures, ruleId } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RuleForm } from '../src/window-network-form.js';
import { RULE_MOVED } from '../src/window-network-rules.js';
import { NO_REQUEST } from '../src/window-network-shows.js';
import { windowNetwork } from '../src/window-network.js';
import { NO_PROBE } from '../src/window-network-change.js';
import { windowSends } from '../src/window-sends.js';
import { setup } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-mock-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const LONG = JSON.stringify({ items: Array.from({ length: 600 }, (_, i) => ({ id: i })) });
const ENTRIES: NetworkEntry[] = [
  { method: 'GET', url: 'https://api.test/v2/orders/7?page=2', status: 200, ms: 4 },
  { method: 'POST', url: 'https://api.test/graphql', status: 200, ms: 4 },
  { method: 'GET', url: 'https://api.test/long', status: 200, ms: 4 },
  { method: 'GET', url: 'https://cdn.test/a', status: 200, ms: 4 },
];
const got = (body?: string, more: Partial<NetworkDetail> = {}): NetworkDetail => ({
  requestHeaders: { Accept: 'application/json' },
  responseHeaders: { 'content-type': 'application/json' },
  ...(body !== undefined && { responseBody: body, responseBodySize: body.length }),
  ...more,
});
const DETAILS: (NetworkDetail | undefined)[] = [
  got('{"id":7,"state":"open"}', {
    responseHeaders: {
      Date: 'Wed, 25 Dec 2026 10:00:00 GMT',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Content-Length': '99',
      Connection: 'keep-alive',
      'Set-Cookie': 'sid=abcdefgh12345678',
      'X-Trace': '12',
    },
  }),
  got('{"data":{}}', { requestBody: '{"operationName":"GetCart","query":"query GetCart { c }"}' }),
  got(LONG),
  got('{"half":', { responseBodySize: 900_000 }),
];
/** The first 64 kB of a longer one that came compressed, which is less than its text. */
const PACKED = got(JSON.stringify({ pad: 'x'.repeat(90_000) }).slice(0, 64 * 1024), {
  responseBodySize: 900,
});

/** A window's Network pane on a device whose probe captures, with what it was told and what the probe was. */
function pane(entries = ENTRIES) {
  const t = setup(new FakeDevice());
  const told: NetworkControl[] = [];
  const numbered = entries.map((e, id) => ({ ...e, id }));
  const network: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve({ via }),
    read: () => Promise.resolve({ entries: numbered }),
    stop: () => Promise.resolve({ entries: numbered }),
    control: (_, c) => void told.push(c),
    detail: (_, id) => Promise.resolve(DETAILS[id]),
  };
  Object.assign(t.device, { network });
  const { serial } = t.device;
  captures.write(serial, {
    via: 'probe',
    since: Date.now(),
    handle: { via: 'probe', app: 'dev.app' },
    bodies: true,
  });
  const said: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, t.device, () => ({ tell: () => undefined }), t.flow.inOrder);
  const window = windowNetwork(
    t.device,
    t.ctx.policy,
    () => ({ tell: (m: Record<string, unknown>) => void said.push(m) }),
    sends.call,
    { recording: t.flow.recording, measuring: () => false, inOrder: t.flow.inOrder },
  );
  const control = (m: Record<string, unknown>) =>
    window.onWindow({ op: 'control', ...m } as Parameters<typeof window.onWindow>[0]);
  const last = (has: string) =>
    said.filter((m) => m.op === 'network' && has in m).at(-1)?.[has] as
      Record<string, unknown> | undefined;
  const answered = () => said.filter((m) => m.op === 'answer' && 'ok' in m).at(-1);
  const rules = () => captures.read(serial)?.rules ?? [];
  let turn = 0;
  /** What the window is told of a form as it stands. */
  const tried = async (form: RuleForm, id?: string) => {
    turn += 1;
    control({ name: 'networkRuleTry', turn, form, ...(id && { id }) });
    await expect.poll(() => last('trying')?.turn).toBe(turn);
    return last('trying');
  };
  return { told, said, window, control, last, answered, rules, tried, serial };
}

const orders: RuleForm = { host: 'api.test', path: '/v2/orders/*', does: 'answer', status: '500' };
const har = (file: string) =>
  writeFileSync(
    file,
    JSON.stringify({
      log: {
        entries: [
          {
            startedDateTime: '2026-11-20T10:00:00.000Z',
            request: {
              method: 'POST',
              url: 'https://api.test/login?token=abc123',
              headers: [{ name: 'X-K', value: '1' }],
              postData: { text: '{"n":1}' },
            },
            response: {
              status: 401,
              headers: [{ name: 'Content-Type', value: 'application/json' }],
              content: { size: 12, mimeType: 'application/json', text: '{"ok":false}' },
            },
          },
        ],
      },
    }),
  );

describe('a rule as a form of the Network window', () => {
  it('is told with each rule as its fields, and by which rule above it is hidden', async () => {
    const p = pane();
    p.control({ name: 'networkRuleSave', rule: 'api.test/* fail=dns' });
    await expect.poll(p.rules).toHaveLength(1);
    p.control({ name: 'networkRuleSave', form: orders });
    await expect.poll(() => p.last('rules')).toHaveLength(2);
    expect(p.last('rules')).toMatchObject([
      { form: { host: 'api.test', path: '/*', does: 'fail', fail: 'dns' } },
      { form: orders, fields: { status: '500' }, hiddenBy: ruleId('api.test/* fail=dns') },
    ]);
    expect((p.last('rules') as unknown as object[])[0]).not.toHaveProperty('hiddenBy');
  });

  it('says which of the listed requests it would take, its line, and what is wrong with it', async () => {
    const p = pane();
    expect(await p.tried(orders)).toEqual({
      turn: 1,
      ids: [0],
      rule: '"api.test/v2/orders/*" status=500',
    });
    const cart = { is: 'operation' as const, value: 'GetCart' };
    expect(await p.tried({ ...orders, path: undefined, conditions: [cart] })).toMatchObject({
      ids: [1],
    });
    // one that kept no headers may be taken or not
    DETAILS.push(undefined);
    const more = pane([...ENTRIES, { method: 'GET', url: 'https://cdn.test/b', status: 200 }]);
    const asks = { is: 'header' as const, name: 'accept', value: '*json' };
    expect(await more.tried({ ...orders, host: 'cdn.test', path: '', conditions: [asks] })).toEqual(
      {
        turn: 1,
        ids: [3],
        unsure: 1,
        rule: '"cdn.test" when="accept: *json" status=500',
      },
    );
    DETAILS.pop();
    expect(await p.tried({ ...orders, status: 'x' })).toEqual({
      turn: 3,
      wrong: expect.stringContaining('status') as string,
    });
    // as its text, with the form that holds it
    const [text, id] = ['api.test/v2/* fail=dns turn=2', undefined];
    p.control({ name: 'networkRuleTry', turn: 40, rule: text, id });
    await expect.poll(() => p.last('trying')?.turn).toBe(40);
    expect(p.last('trying')).toEqual({
      turn: 40,
      ids: [0],
      rule: '"api.test/v2/*" fail=dns turn=2',
      form: { host: 'api.test', path: '/v2/*', does: 'fail', fail: 'dns', also: ['turn=2'] },
    });
    // hidden where it would stand: a new one after the rest, a changed one in its place
    p.control({ name: 'networkRuleSave', rule: 'api.test/* fail=dns' });
    await expect.poll(p.rules).toHaveLength(1);
    const first = ruleId(p.rules()[0] ?? '');
    expect(await p.tried(orders)).toMatchObject({ hiddenBy: first });
    expect(await p.tried(orders, first)).not.toHaveProperty('hiddenBy');
  });

  it('answers the last form asked of, and none a person typed over since', async () => {
    const p = pane();
    for (const turn of [1, 2, 3])
      p.control({ name: 'networkRuleTry', turn, form: { ...orders, status: `50${turn}` } });
    await expect.poll(() => p.last('trying')?.turn).toBe(3);
    expect(p.said.filter((m) => 'trying' in m)).toHaveLength(1);
  });

  it('is saved in place of the rule it was opened on, each word it did not change kept', async () => {
    const p = pane();
    const was = 'api.test/a query="q=a%26b" status=200 header="X-A:1" turn=2 off';
    p.control({ name: 'networkRuleSave', rule: was });
    await expect.poll(p.rules).toHaveLength(1);
    const [rule] = p.last('rules') as unknown as [{ id: string; form: RuleForm }];
    p.control({
      name: 'networkRuleSave',
      id: rule.id,
      form: { ...rule.form, status: '404' },
    });
    await expect
      .poll(p.rules)
      .toEqual(['"api.test/a" query="q=a%26b" status=404 header=X-A:1 turn=2 off']);
    // one that went meanwhile is not set again
    p.control({ name: 'networkRuleSave', id: rule.id, form: rule.form });
    await expect.poll(p.answered).toMatchObject({ ok: false, text: RULE_MOVED });
    expect(p.rules()).toHaveLength(1);
  });

  it('puts a body too long for a line in a file of its own', async () => {
    const p = pane();
    p.control({ name: 'networkRuleSave', form: { ...orders, body: LONG } });
    await expect.poll(() => p.told.at(-1)?.rules).toHaveLength(1);
    const file = p.told.at(-1)?.rules[0]?.bodyFile ?? '';
    expect(readFileSync(file, 'utf8')).toBe(LONG);
    expect(file).toContain(join('exports', 'mock '));
    // another body is another file: the first rule's still answers with its own
    p.control({ name: 'networkRuleSave', form: { ...orders, path: '/b', body: `${LONG} ` } });
    await expect.poll(() => p.told.at(-1)?.rules).toHaveLength(2);
    expect(readFileSync(file, 'utf8')).toBe(LONG);
  });

  it('answers with a file a person picked, wherever it is, and is switched with it', async () => {
    const p = pane();
    const picked = mkdtempSync(join(tmpdir(), 'appdyno-picked-'));
    const file = join(picked, 'an answer.json');
    writeFileSync(file, '{}');
    p.control({ name: 'networkRuleSave', form: { ...orders, file } });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: 'Rule added' });
    const id = ruleId(p.rules()[0] ?? '');
    p.control({ name: 'networkRuleSwitch', id, on: false });
    await expect.poll(() => p.rules()[0]).toMatch(/ off$/);
    // a file a rule's text names is read where a tool reads, as before
    p.control({ name: 'networkRuleSave', rule: `b.test body="@${file}"` });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false });
    expect(p.rules()).toHaveLength(1);
    rmSync(picked, { recursive: true, force: true });
  });
});

describe('a rule made of a request', () => {
  it("has its method, its address and the server's answer, without what is the connection's", async () => {
    const p = pane();
    p.control({ name: 'networkMockFrom', id: 0 });
    await expect
      .poll(() => p.last('form'))
      .toEqual({
        method: 'GET',
        host: 'api.test',
        path: '/v2/orders/7',
        does: 'answer',
        status: '200',
        headers: [
          { name: 'Content-Type', value: 'application/json; charset=utf-8' },
          { name: 'X-Trace', value: '12' },
        ],
        body: '{"id":7,"state":"open"}',
      });
    // for a window that has no form for it, as before
    expect(p.last('fields')).toMatchObject({ host: 'api.test', path: '/v2/orders/7' });
    p.control({ name: 'networkMockFrom', id: 99 });
    await expect.poll(p.answered).toMatchObject({ ok: false, text: NO_REQUEST });
  });

  it('names the GraphQL operation, has a long body whole, and says where only a part was kept', async () => {
    const p = pane();
    p.control({ name: 'networkMockFrom', id: 1 });
    await expect
      .poll(() => p.last('form'))
      .toMatchObject({ conditions: [{ is: 'operation', value: 'GetCart' }] });
    p.control({ name: 'networkMockFrom', id: 2 });
    await expect.poll(() => p.last('form')).toMatchObject({ path: '/long', body: LONG });
    p.control({ name: 'networkMockFrom', id: 3 });
    await expect.poll(() => p.last('form')).toMatchObject({ path: '/a' });
    expect(p.last('form')).not.toHaveProperty('body');
    expect(p.last('lacks')).toBe('part');
    DETAILS.push(PACKED);
    const q = pane([...ENTRIES, { method: 'GET', url: 'https://api.test/zip', status: 200 }]);
    q.control({ name: 'networkMockFrom', id: 4 });
    await expect.poll(() => q.last('form')).toMatchObject({ path: '/zip' });
    expect(q.last('form')).not.toHaveProperty('body');
    expect(q.last('lacks')).toBe('part');
    DETAILS.pop();
  });

  it('takes what one request asks and answers it as another was answered', async () => {
    const p = pane();
    p.control({ name: 'networkMockFrom', id: 1, like: 0 });
    await expect.poll(() => p.last('form')).toBeDefined();
    expect(p.last('form')).toMatchObject({
      method: 'POST',
      path: '/graphql',
      conditions: [{ is: 'operation', value: 'GetCart' }],
      does: 'answer',
      status: '200',
      body: '{"id":7,"state":"open"}',
    });
    // whose answer it has, by which a form that is open tells the one it asked for
    expect(p.last('of')).toEqual({ id: 1, like: 0 });
    p.control({ name: 'networkMockFrom', id: 1, like: 0, turn: 7 });
    await expect.poll(() => p.last('of')).toEqual({ id: 1, like: 0, turn: 7 });
    // what is lacking is said of the answer it takes
    p.control({ name: 'networkMockFrom', id: 0, like: 3 });
    await expect.poll(() => p.last('lacks')).toBe('part');
    expect(p.last('form')).toMatchObject({ path: '/v2/orders/7' });
    p.control({ name: 'networkMockFrom', id: 0, like: 99 });
    await expect.poll(p.answered).toMatchObject({ ok: false, text: NO_REQUEST });
  });

  it('says so of one that came compressed, though less came than was kept of its text', async () => {
    DETAILS.push(got(`{"rows":[${'1'.repeat(BODY_CAP - 9)}`, { responseBodySize: 9_000 }));
    const p = pane([...ENTRIES, { method: 'GET', url: 'https://api.test/zip', status: 200 }]);
    p.control({ name: 'networkMockFrom', id: 4 });
    await expect.poll(() => p.last('form')).toMatchObject({ path: '/zip' });
    expect(p.last('lacks')).toBe('part');
    DETAILS.pop();
  });

  it.each([
    ['a number', 'items[1].price', '7.5'],
    ['a text that no other value reads as', 'plan', 'free'],
    ['a text that reads as a number, in its quotes', 'code', '"42"'],
    ['null', 'next', 'null'],
    ['one that is hidden, left for the person to write', 'token', ''],
    ['one hidden with no quotes around it', 'pin', ''],
    ['one the answer no longer has', 'gone.away', ''],
  ])('starts a change of one value from the one that stands there: %s', async (_, path, value) => {
    const answer =
      '{"items":[{"price":3},{"price":7.5}],"plan":"free","code":"42","next":null,"token":"tok-0042","pin":4321}';
    DETAILS.push(got(answer));
    const p = pane([...ENTRIES, { method: 'GET', url: 'https://api.test/y', status: 200 }]);
    p.control({ name: 'networkMockFrom', id: 4, path });
    await expect.poll(() => p.last('form')?.changes).toEqual([{ is: 'value', name: path, value }]);
    DETAILS.pop();
  });

  it('is made of a HAR a person opened and of a capture that stopped, and tried on what they list', async () => {
    const p = pane();
    const file = join(state, 'ci.har');
    har(file);
    p.control({ name: 'networkHar', file });
    await expect.poll(() => p.last('har')).toBe('ci.har');
    p.control({ name: 'networkMockFrom', id: 0 });
    await expect
      .poll(() => p.last('form'))
      .toMatchObject({
        method: 'POST',
        host: 'api.test',
        path: '/login',
        status: '401',
        body: '{"ok":false}',
      });
    const asks = { is: 'value' as const, name: 'n', value: '1' };
    expect(await p.tried({ ...orders, path: '/login', conditions: [asks] })).toMatchObject({
      ids: [0],
    });
    // the capture that runs meanwhile takes the rule
    p.control({ name: 'networkRuleSave', form: { ...orders, path: '/login' } });
    await expect.poll(p.rules).toEqual(['"api.test/login" status=500']);
    p.control({ name: 'networkHar' });

    mkdirSync(join(state, 'exports'), { recursive: true });
    p.control({ name: 'networkStop' });
    await expect.poll(() => captures.read(p.serial)).toBeUndefined();
    await expect.poll(() => p.last('kept')).toBe(true);
    expect(existsSync(join(state, 'exports'))).toBe(true);
    p.control({ name: 'networkMockFrom', id: 1 });
    await expect.poll(() => p.last('form')).toMatchObject({ path: '/graphql', method: 'POST' });
    expect(await p.tried({ ...orders, host: '*', path: '' })).toMatchObject({ ids: [0, 1, 2, 3] });
    // while no capture runs it is kept for the next, and one that takes no rule has none of it
    p.control({ name: 'networkRuleSave', form: orders });
    await expect.poll(p.answered).toMatchObject({ ok: true, text: 'Rule added' });
    captures.write(p.serial, { via: 'bytes', since: 3, handle: { via: 'bytes' } });
    p.control({ name: 'networkRuleSave', form: orders });
    await expect.poll(p.answered).toMatchObject({ ok: false, text: NO_PROBE });
    await p.window.end();
  });
});
