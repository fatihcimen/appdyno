import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NetworkDetail, NetworkHandle, NetworkSource } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { windowNetwork } from '../src/window-network.js';
import { copyAs } from '../src/window-network-copy.js';
import { NO_REQUEST, NOT_KEPT } from '../src/window-network-shows.js';
import { SAVED } from '../src/window-network-save.js';
import { windowSends } from '../src/window-sends.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-copy-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const SECRETS = ['abcdefgh12345678', 'hunter2', 'abc123', 'tok-0042', 'tok-0043'];

/** Two logins a probe saw, alike but for a token each got back and a field each sent, their bodies kept. */
const entries = [
  { id: 0, method: 'POST', url: 'https://a.test/login?token=abc123&v=1', status: 200, ms: 3 },
  { id: 1, method: 'POST', url: 'https://a.test/login?token=abc123&v=2', status: 401, ms: 4 },
  { id: 2, method: 'GET', url: 'https://a.test/feed', status: 200, ms: 2 },
];
const details: Record<number, NetworkDetail> = {
  0: {
    requestHeaders: { Authorization: 'Bearer abcdefgh12345678', Accept: '*/*' },
    requestBody: '{"user":"grace","password":"hunter2"}',
    responseHeaders: { 'Content-Type': 'application/json' },
    responseBody: '{"token":"tok-0042","items":[{"id":1,"price":3}],"ok":true}',
  },
  1: {
    requestHeaders: { Authorization: 'Bearer abcdefgh12345678', Accept: '*/*' },
    requestBody: '{"user":"ada","password":"hunter2"}',
    responseHeaders: { 'Content-Type': 'application/json' },
    responseBody: '{"token":"tok-0043","items":[],"ok":false}',
  },
};

/** A window's Network pane on a probe that keeps bodies, what it was told, and an agent's call to the same op. */
async function pane(kept = details) {
  const device = new FakeDevice();
  device.apps = {
    listApps: () => Promise.resolve([{ id: 'dev.app', name: 'Dev App' }]),
  } as unknown as FakeDevice['apps'];
  const source: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'probe', sees: 'the requests' }]),
    start: (via) => Promise.resolve<NetworkHandle>({ via }),
    read: () => Promise.resolve({ entries }),
    stop: () => Promise.resolve({ entries }),
    control: () => undefined,
    detail: (_, id) => Promise.resolve(kept[id]),
  };
  Object.assign(device, { network: source });
  const told: Record<string, unknown>[] = [];
  const session = () => ({ tell: (m: Record<string, unknown>) => void told.push(m) });
  const ctx = new ServerContext(DEFAULT_POLICY, []);
  const sends = windowSends(ctx, device, session);
  const network = windowNetwork(device, ctx.policy, session, sends.call, {
    recording: () => false,
    measuring: () => false,
  });
  const control = (m: Record<string, unknown>) =>
    network.onWindow({ op: 'control', ...m } as Parameters<typeof network.onWindow>[0]);
  const last = (key: string) => told.filter((m) => m.op === 'network' && key in m).at(-1)?.[key];
  const answered = () => told.filter((m) => m.op === 'answer').at(-1);
  control({ name: 'networkStart', via: 'probe', bodies: true });
  await expect.poll(() => last('capturing')).toBe('probe');
  return { network, control, last, answered, told, call: sends.call };
}

/** What a window is given to copy, once it differs from what it was given before. */
async function copied(p: Awaited<ReturnType<typeof pane>>, m: Record<string, unknown>) {
  const before = p.told.length;
  p.control(m);
  await expect.poll(() => p.told.slice(before).some((t) => 'copy' in t)).toBe(true);
  return String(p.last('copy'));
}

describe('a request copied from the Network pane', () => {
  it('as cURL, fetch, URLSession, Kotlin and Python, each from the same parts, hidden unless the person asked for real values', async () => {
    const p = await pane();
    expect(await copied(p, { name: 'networkCurl', id: 0 })).toBe(
      'curl -X POST \'https://a.test/login?token=•••&v=1\' -H \'Authorization: •••\' -H \'Accept: */*\' --data-raw \'{"user":"grace","password":"•••"}\'',
    );
    expect(await copied(p, { name: 'networkFetch', id: 0 })).toBe(
      [
        'await fetch("https://a.test/login?token=•••&v=1", {',
        '  "method": "POST",',
        '  "headers": {',
        '    "Authorization": "•••",',
        '    "Accept": "*/*"',
        '  },',
        '  "body": "{\\"user\\":\\"grace\\",\\"password\\":\\"•••\\"}"',
        '});',
      ].join('\n'),
    );
    expect(await copied(p, { name: 'networkUrlSession', id: 0 })).toBe(
      [
        'var request = URLRequest(url: URL(string: "https://a.test/login?token=•••&v=1")!)',
        'request.httpMethod = "POST"',
        'request.setValue("•••", forHTTPHeaderField: "Authorization")',
        'request.setValue("*/*", forHTTPHeaderField: "Accept")',
        'request.httpBody = Data("{\\"user\\":\\"grace\\",\\"password\\":\\"•••\\"}".utf8)',
        'let (data, response) = try await URLSession.shared.data(for: request)',
      ].join('\n'),
    );
    expect(await copied(p, { name: 'networkKotlin', id: 0 })).toBe(
      [
        'import okhttp3.OkHttpClient',
        'import okhttp3.Request',
        'import okhttp3.RequestBody.Companion.toRequestBody',
        '',
        'val request = Request.Builder()',
        '    .url("https://a.test/login?token=•••&v=1")',
        '    .addHeader("Authorization", "•••")',
        '    .addHeader("Accept", "*/*")',
        '    .method("POST", "{\\"user\\":\\"grace\\",\\"password\\":\\"•••\\"}".toRequestBody())',
        '    .build()',
        'OkHttpClient().newCall(request).execute().use { println("${it.code} ${it.body?.string()}") }',
      ].join('\n'),
    );
    expect(await copied(p, { name: 'networkPython', id: 0 })).toBe(
      [
        'import requests',
        '',
        'response = requests.request(',
        '    "POST",',
        '    "https://a.test/login?token=•••&v=1",',
        '    headers={',
        '        "Authorization": "•••",',
        '        "Accept": "*/*",',
        '    },',
        '    data="{\\"user\\":\\"grace\\",\\"password\\":\\"•••\\"}".encode(),',
        ')',
        'print(response.status_code, response.text)',
      ].join('\n'),
    );
    const names = [
      'networkCurl',
      'networkFetch',
      'networkUrlSession',
      'networkKotlin',
      'networkPython',
    ];
    for (const name of names) {
      const hidden = await copied(p, { name, id: 0 });
      for (const secret of SECRETS) expect(hidden).not.toContain(secret);
      const real = await copied(p, { name, id: 0, real: true });
      for (const secret of ['abcdefgh12345678', 'hunter2', 'abc123'])
        expect(real).toContain(secret);
    }
    await p.network.end();
  });

  it('from a capture this window stopped as from one that runs, with nothing hidden given back', async () => {
    const p = await pane();
    const running = await copied(p, { name: 'networkCurl', id: 0 });
    p.control({ name: 'networkStop' });
    await expect.poll(() => p.last('kept')).toBe(true);
    for (const real of [false, true]) {
      const kept = await copied(p, { name: 'networkCurl', id: 0, ...(real && { real }) });
      expect(kept).toBe(running);
      for (const secret of SECRETS) expect(kept).not.toContain(secret);
    }
    await p.network.end();
  });

  it("writes what each form's strings cannot hold as they are in that form's own way", () => {
    const body = 'it\'s "quoted", a \\ back\nand a tab\t\u0001';
    const sent = { method: 'PUT', url: 'https://a.test/x', headers: [], body };
    expect(copyAs('curl', sent)).toBe(
      `curl -X PUT 'https://a.test/x' --data-raw 'it'\\''s "quoted", a \\ back\nand a tab\t\u0001'`,
    );
    // JSON's strings are JavaScript's: what it writes reads back as the body
    const init = copyAs('fetch', sent).replace(/^await fetch\("https:\/\/a\.test\/x", /, '');
    expect((JSON.parse(init.slice(0, -2)) as { body: string }).body).toBe(body);
    expect(copyAs('urlsession', sent)).toContain(
      'Data("it\'s \\"quoted\\", a \\\\ back\\nand a tab\\t\\u{1}".utf8)',
    );
    expect(copyAs('kotlin', { ...sent, body: `${body} $5` })).toContain(
      '.method("PUT", "it\'s \\"quoted\\", a \\\\ back\\nand a tab\\t\\u0001 \\$5".toRequestBody())',
    );
    expect(copyAs('python', sent)).toContain(
      'data="it\'s \\"quoted\\", a \\\\ back\\nand a tab\\t\\u0001".encode(),',
    );
    // a body is asked of some methods there, and others take none
    expect(copyAs('kotlin', { ...sent, body: undefined })).toContain(
      '.method("PUT", "".toRequestBody())',
    );
    expect(copyAs('kotlin', { ...sent, method: 'GET' })).toContain(
      '.method("GET", null) // the body is left out: OkHttp sends none with GET',
    );
    const plain = copyAs('kotlin', { ...sent, method: 'GET', body: undefined });
    expect(plain).toContain('.url("https://a.test/x")\n    .build()');
    expect(plain).not.toContain('toRequestBody');
    expect(copyAs('python', { ...sent, body: undefined })).toBe(
      'import requests\n\nresponse = requests.request(\n    "PUT",\n    "https://a.test/x",\n)\nprint(response.status_code, response.text)',
    );
    expect(copyAs('fetch', { ...sent, body: undefined })).toBe(
      'await fetch("https://a.test/x", {\n  "method": "PUT"\n});',
    );
  });
});

describe('a copied request, run as it is', () => {
  const sent = { method: 'POST', url: 'https://a.test/x', headers: [], body: '' };
  /** A Kotlin string read as its compiler reads one: it knows no `\\f`, and a `$` begins a name. */
  const kotlinRead = (code: string) => {
    const written = /"((?:[^"\\]|\\.)*)"\.toRequestBody/s.exec(code)?.[1] ?? '';
    const ends: Partial<Record<string, string>> = { n: '\n', r: '\r', t: '\t', b: '\b' };
    expect(written.replaceAll(/\\./gs, '')).not.toContain('$');
    return written.replaceAll(
      /\\(?:u([\da-f]{4})|(.))/gs,
      (_: string, code4?: string, c?: string) => {
        if (code4) return String.fromCharCode(parseInt(code4, 16));
        const letter = c ?? '';
        expect('nrtb"\'\\$').toContain(letter);
        return ends[letter] ?? letter;
      },
    );
  };

  it.each([
    'C:\\files',
    '{"at":"C:\\\\files\\\\new"}',
    'a form feed \f, and \\\f after a backslash',
    '$5 \\$five \\\\f',
  ])('holds %j in Kotlin as it was sent', (body) => {
    expect(kotlinRead(copyAs('kotlin', { ...sent, body }))).toBe(body);
  });

  const headers = [
    { name: ':authority', value: 'a.test' },
    { name: ':path', value: '/x' },
    { name: 'accept-encoding', value: 'gzip, br' },
    { name: 'X-Try', value: '2' },
  ];

  it('names no header that is none, as a file of a browser has them', () => {
    for (const form of ['curl', 'fetch', 'urlsession', 'kotlin', 'python'] as const) {
      const code = copyAs(form, { ...sent, headers });
      expect(code).toContain('X-Try');
      expect(code).not.toMatch(/:authority|:path/);
    }
  });

  it('asks in Kotlin and in Python for no packing that they would not open', () => {
    for (const form of ['kotlin', 'python'] as const)
      expect(copyAs(form, { ...sent, headers })).not.toMatch(/accept-encoding/i);
    const only = headers.filter((h) => h.name !== 'X-Try');
    expect(copyAs('python', { ...sent, headers: only })).not.toContain('headers=');
  });

  it('has cURL open what it asks packed, which prints the packed bytes otherwise', () => {
    expect(copyAs('curl', { ...sent, headers })).toBe(
      "curl -X POST 'https://a.test/x' -H 'X-Try: 2' --compressed --data-raw ''",
    );
    expect(copyAs('curl', sent)).not.toContain('--compressed');
  });
});

describe('two requests compared in the Network pane', () => {
  it("finds what an agent's read with diff finds, a hidden value hidden unless the person asked", async () => {
    const p = await pane();
    type Place = { in: string; at?: string; was?: string; now?: string };
    const places = () => (p.last('compare') as { differ: Place[] } | undefined)?.differ;
    const line = (x: Place) =>
      `${x.in === 'query' ? 'request.query' : x.in}${x.at ? `.${x.at}` : ''}: ${x.was ?? 'none'} → ${x.now ?? 'none'}`;
    p.control({ name: 'networkCompare', id: 1, diff: 0 });
    await expect.poll(places).toBeDefined();
    const { data } = await p.call('capture_network', 'capture_network', {
      action: 'read',
      id: 1,
      diff: 0,
    });
    const lines = places()?.map(line) ?? [];
    // the headers of these two are alike, which the pane lists apart
    expect([`0 → 1: ${lines.length} differ`, ...lines]).toEqual(
      (data?.detail as string[] | undefined)?.slice(1),
    );
    expect(lines).toContain('response.token: ••• → •••');
    expect(lines).toContain('request.user: "grace" → "ada"');
    for (const secret of SECRETS) expect(JSON.stringify(p.last('compare'))).not.toContain(secret);
    p.control({ name: 'networkCompare', id: 1, diff: 0, real: true });
    await expect
      .poll(() => places()?.map(line))
      .toContain('response.token: "tok-0042" → "tok-0043"');
    // one whose bodies were not kept is refused, as the op refuses a diff of a capture that keeps none
    p.control({ name: 'networkCompare', id: 2, diff: 0 });
    await expect.poll(() => p.answered()).toMatchObject({ ok: false, text: NOT_KEPT });
    await p.network.end();
  });

  it('tells a card that asks by itself why two cannot be compared, in place of the comparison', async () => {
    const p = await pane();
    p.control({ name: 'networkCompare', id: 2, diff: 0, card: true });
    await expect.poll(() => p.last('compare')).toEqual({ id: 2, diff: 0, why: NOT_KEPT });
    p.control({ name: 'networkCompare', id: 1, diff: 77, card: true });
    await expect.poll(() => p.last('compare')).toEqual({ id: 1, diff: 77, why: NO_REQUEST });
    // nobody pressed anything, so nothing is said at the window's foot
    expect(p.told.filter((m) => m.op === 'answer' && m.ok === false)).toEqual([]);
    await p.network.end();
  });

  it("gives a JSON body's shape as an agent's read with shape has it", async () => {
    const p = await pane();
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => p.last('detail')).toBeDefined();
    const detail = p.last('detail') as Record<string, string>;
    expect(detail.responseShape).toBe(
      '{token: string, items: [1 × {id: number, price: number}], ok: boolean}',
    );
    expect(detail.requestShape).toBe('{user: string, password: string}');
    const { data } = await p.call('capture_network', 'capture_network', {
      action: 'read',
      id: 0,
      shape: true,
    });
    expect(data?.detail).toContain(`response body shape: ${String(detail.responseShape)}`);
    await p.network.end();
  });

  it('shows none of what a token holds on more lines than one, on its card and in a copy', async () => {
    const requestBody = '{\n "user": "grace",\n "token": {\n  "value": ["abc123"]\n }\n}';
    const p = await pane({ 0: { requestHeaders: {}, responseHeaders: {}, requestBody } });
    p.control({ name: 'networkDetail', id: 0 });
    await expect.poll(() => p.last('detail')).toBeTruthy();
    const shown = '{\n "user": "grace",\n "token": "•••"\n}';
    expect(p.last('detail')).toMatchObject({ requestBody: shown });
    expect(await copied(p, { name: 'networkCurl', id: 0 })).toContain(`--data-raw '${shown}'`);
    await p.network.end();
  });

  it('saves the capture as a HAR where the person chose, as clean as an agent’s', async () => {
    const p = await pane();
    const file = join(state, 'chosen.har');
    p.control({ name: 'networkSave', file });
    await expect.poll(() => p.answered()).toMatchObject({ ok: true, text: SAVED, file });
    expect(existsSync(file)).toBe(true);
    for (const secret of SECRETS) expect(readFileSync(file, 'utf8')).not.toContain(secret);
    await p.network.end();
  });
});
