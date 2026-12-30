import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { namedHidden } from '../src/hidden-values.js';
import { shownAt, valueLine } from '../src/network-body.js';
import { ruleFromRequest } from '../src/network-from.js';
import { harOf } from '../src/network-har.js';
import { hiddenAt } from '../src/network-has.js';
import { messagesTold } from '../src/network-messages.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const policy = { ...DEFAULT_POLICY, named: namedHidden(['devices']) };
const clean = (text: string) => redactNetwork(policy, text);
const inString = (text: string) => JSON.stringify(text).slice(1, -1);

describe('a body that is JSON, under a credential’s key', () => {
  it.each([
    ['nested', '{"token":{"a":{"b":"abc"}},"n":1}', '{"token":"•••","n":1}'],
    ['a list', '{"access_token":["abc",{"b":["abc"]}],"n":1}', '{"access_token":"•••","n":1}'],
    [
      'over several lines',
      '{\n  "token": {\n    "value": "abc",\n    "b": [\n      1\n    ]\n  },\n  "n": 1\n}',
      '{\n  "token": "•••",\n  "n": 1\n}',
    ],
    ['with brackets and quotes in it', '{"token":{"a":"}]\\"abc"},"n":1}', '{"token":"•••","n":1}'],
    ['ended by a backslash', '{"token":["abc\\\\"],"n":"\\\\"}', '{"token":"•••","n":"\\\\"}'],
    ['a number', '{"pin":482100,"n":1}', '{"pin":"•••","n":1}'],
    ['a cookie, and not its line', '{"cookie":["abc"],"n":1}', '{"cookie":"•••","n":1}'],
    ['a name the project lists', '{"devices":[{"id":"abc"}],"n":1}', '{"devices":"•••","n":1}'],
    ['a key of its own line', '{"n":1}\n{"token":{"a":["abc"]}}\n', '{"n":1}\n{"token":"•••"}\n'],
    ['a list that begins with no key', '[null,{"token":["abc"]}]', '[null,{"token":"•••"}]'],
    ['a socket’s event', '42["in",{"token":{"a":["abc"]}}]', '42["in",{"token":"•••"}]'],
  ])('hides all it holds: %s', (_, body, shown) => {
    expect(clean(body)).toBe(shown);
  });

  it('hides it in JSON that a string holds, however deep, and in one of several lines', () => {
    const held = '{"token":{"a":["abc"]},"password":"ab\\"c","n":[1]}';
    const shown = '{"token":"•••","password":"•••","n":[1]}';
    const lines = JSON.stringify(JSON.parse(held), null, 2);
    const shownLines = JSON.stringify(JSON.parse(shown), null, 2);
    let [body, hidden] = [held, shown];
    for (const deep of [1, 2, 3]) {
      body = `{"body":"${inString(body)}","n":1}`;
      hidden = `{"body":"${inString(hidden)}","n":1}`;
      expect(clean(body), `${deep} deep`).toBe(hidden);
    }
    expect(clean(`{"b":"${inString(lines)}"}`)).toBe(`{"b":"${inString(shownLines)}"}`);
    expect(clean(JSON.stringify(held))).toBe(JSON.stringify(shown));
    // one that writes a quote by its number, and one in the other
    const named = (text: string) => inString(text).replaceAll('\\"', '\\u0022');
    expect(clean(`{"b":"${named(held)}","n":1}`)).toBe(`{"b":"${named(shown)}","n":1}`);
    for (const [one, two] of [
      [named, named],
      [named, inString],
      [inString, named],
    ] as const) {
      const deep = (text: string) => `{"b":"${one(`{"c":"${two(text)}","n":[1]}`)}","n":1}`;
      expect(clean(deep(held))).toBe(deep(shown));
    }
    const code = `{"b":"${inString('{"code":"4a0AdeuBWx91kQzT7abc","n":1}')}"}`;
    expect(clean(code)).toBe(`{"b":"${inString('{"code":"•••","n":1}')}"}`);
  });

  it('changes nothing else of it: its spaces, its numbers, how its text is written, a literal', () => {
    const body =
      '{ "id": 12345678901234567890123,  "p":1.10, "t":"\\u00e9\\/x \\"token\\"",\n\t"token": null, "pass":true, "pin": 12, "tokens":[1],"e":"token {" ,"big":1e+3 }';
    expect(clean(body)).toBe(body);
    for (const none of ['{"token":,"n":1}', '{"token":}', '{"token":'])
      expect(clean(none)).toBe(none);
    const secret = body.replace('null', '{"a":[{"b":"abc"}]}');
    expect(clean(secret)).toBe(body.replace('null', '"•••"'));
  });

  it('hides a cut one to its end from the first of them that is open', () => {
    const whole = '{"n":1,"token":{"a":["abc","de}"],"b":"abc"},"m":2}';
    for (let end = whole.indexOf('{"a"') + 1; end < whole.indexOf(',"m"'); end++)
      expect(clean(whole.slice(0, end))).toBe('{"n":1,"token":"•••"');
    const held = `{"b":"${inString('{"token":{"a":"abc')}`;
    expect(clean(held)).toBe('{"b":"{\\"token\\":\\"•••\\"');
    // a string that ends before the JSON in it does: what follows is the body's own
    expect(clean(`${held}","n":1}`)).toBe('{"b":"{\\"token\\":\\"•••\\"","n":1}');
  });

  it('hides it in each event of a stream', () => {
    const event = (token: string) => `event: in\ndata: {"token":${token},"n":1}`;
    const said = [event('{"a":{"b":"abc"}}'), event('["abc"'), event('["abc",["d"]]')];
    const open = 'event: in\ndata: {"token":"•••"';
    expect(clean(said.join('\n\n'))).toBe([event('"•••"'), open, event('"•••"')].join('\n\n'));
  });

  it('leaves what is no JSON to the rules it had', () => {
    for (const text of ['a=1&b={x}', '<p title="token">: {1}</p>', '[main] "token" seen'])
      expect(clean(text)).toBe(text);
  });

  it('agrees with what is told of a value by its path', () => {
    const keys = ['user', 'token', 'items', 'api_key', 'devices', 'Cookie', 'a b', 'pass', 'x"y'];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let leaf = 0;
    const made = (deep: number): unknown => {
      const kind = deep === 0 ? 0 : next(3);
      if (kind === 0) return `v${leaf++}v`;
      const kids = Array.from({ length: 1 + next(3) }, () => made(deep - 1));
      return kind === 1 ? kids : Object.fromEntries(kids.map((k) => [keys[next(keys.length)], k]));
    };
    const leaves = (v: unknown, path: (string | number)[] = []): (string | number)[][] =>
      typeof v !== 'object' || v === null
        ? [path]
        : Object.entries(v).flatMap(([k, one]) =>
            leaves(one, [...path, Array.isArray(v) ? Number(k) : k]),
          );
    let hid = 0;
    for (let i = 0; i < 300; i++) {
      const body = { user: made(4) };
      for (const space of [0, 2]) {
        const text = clean(JSON.stringify(body, null, space));
        expect(() => JSON.parse(text) as unknown).not.toThrow();
        for (const path of leaves(body)) {
          const value = String(path.reduce<unknown>((at, k) => (at as never)[k], body));
          const shown = shownAt(body, path, clean);
          if (shown === '•••') hid++;
          expect(text.includes(value), `${path.join('.')} of ${text}`).toBe(shown !== '•••');
          if (hiddenAt(body, path, clean)) expect(shown).toBe('•••');
        }
      }
    }
    expect(hid).toBeGreaterThan(500);
  });

  it('is hidden in a HAR, which still reads as JSON, and in a socket’s message', async () => {
    const e: NetworkEntry = { id: 0, method: 'POST', url: 'https://api.test/in', status: 200 };
    const text = '{"user":"Ada","token":{"a":{"b":"abc"}}}';
    const at = '2026-12-26T10:00:00.000Z';
    const messages = [{ at, dir: 'in' as const, type: 'text' as const, bytes: text.length, text }];
    const d: NetworkDetail = { requestHeaders: {}, responseHeaders: {}, requestBody: text };
    const har = await harOf([{ ...e, at }], () => Promise.resolve(d), clean);
    expect(JSON.stringify(har)).not.toContain('abc');
    const requestBody = har.log.entries[0]?.request.postData?.text ?? '';
    expect(valueLine({ ...d, requestBody }, 'request: user', clean)).toBe('request user: "Ada"');
    const said = messagesTold({ ...d, messages }, clean, {});
    expect(JSON.stringify(said)).toContain('Ada');
    expect(JSON.stringify(said)).not.toContain('abc');
  });

  it('is hidden in the file a rule of the request answers with', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-rule-')));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
    const e: NetworkEntry = { id: 7, method: 'GET', url: 'https://api.test/me', status: 200 };
    const responseBody = '{\n "user": "Ada",\n "token": {\n  "value": "abc"\n }\n}';
    const d: NetworkDetail = { requestHeaders: {}, responseHeaders: {}, responseBody };
    const { lines } = ruleFromRequest({ ...policy, writeDirs: [dir] }, e, d, clean, undefined);
    cwd.mockRestore();
    const file = /body=@(\S+)/.exec(lines[0] ?? '')?.[1] ?? '';
    expect(readFileSync(file, 'utf8')).toBe('{\n "user": "Ada",\n "token": "•••"\n}');
  });

  it('is found in a body of 4 MB in a moment, whatever that is made of', () => {
    const row = { id: 1, name: 'Tea', token: { a: { b: 'abc' } }, tags: ['x'] };
    const list = JSON.stringify({ items: Array.from({ length: 60_000 }, () => row) });
    const bodies = [list, JSON.stringify({ b: list }), `{"token":{"a":"${'\\\\'.repeat(2e6)}`];
    for (const body of bodies) {
      const started = Date.now();
      expect(clean(body)).not.toContain('abc');
      expect(Date.now() - started).toBeLessThan(2_000);
    }
  });
});

describe('a string of a body that is JSON', () => {
  const said = (text: string) => (JSON.parse(clean(text)) as { t: string }).t;
  /** A text as each of those who write JSON has it: as it is, past ASCII and in HTML by number, and with `\\/`. */
  const written = (t: string) => {
    const plain = JSON.stringify({ t, n: 1 });
    const byNumber = (c: string) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
    return [
      plain,
      plain.replace(/[^ -~]/g, byNumber),
      plain.replace(/[&<>+=@]/g, byNumber),
      plain.replaceAll('/', '\\/'),
    ];
  };

  it.each([
    ['an address after a line’s end', 'Contact:\nada@site.test', 'Contact:\n•••'],
    ['one after a letter past ASCII', 'çada@site.test', '•••'],
    ['a card after a line’s end', 'Card:\n4111 1111 1111 1111', 'Card:\n•••'],
    [
      'a signature in a link',
      'https://a.test/f?e=1&sig=Zm9v/Ym+Fy&x=1',
      'https://a.test/f?e=1&sig=•••&x=1',
    ],
    ['a link’s password', 'https://ada:hunter2@db.test/x', 'https://ada:•••@db.test/x'],
    [
      'a link in quotes',
      '<a href="https://a.test/?token=abc">x</a>',
      '<a href="https://a.test/?token=•••">x</a>',
    ],
    ['a password in quotes', 'password: "a b" ok', 'password: "•••" ok'],
    ['a header', 'Cookie: sid=abc', 'Cookie: •••'],
  ])('is read as the text it is, however it is written: %s', (_, t, shown) => {
    for (const text of written(t)) {
      expect(said(text), text).toBe(shown);
      for (const deep of written(text))
        expect(JSON.parse(said(deep)), deep).toEqual({ t: shown, n: 1 });
    }
  });

  it.each([
    [
      'a link with no path',
      '{"u":"https://a.test","n":1,"m":"ada@site.test"}',
      '{"u":"https://a.test","n":1,"m":"•••"}',
    ],
    [
      'a link with a port',
      '{"u":"https://a.test:8443","m":"x@y"}',
      '{"u":"https://a.test:8443","m":"x@y"}',
    ],
    [
      'a label',
      '{"label":"Password:","n":1,"hint":"8 letters"}',
      '{"label":"Password:","n":1,"hint":"8 letters"}',
    ],
    ['a quote with no end', `{"t":"password: 'abc","n":1}`, `{"t":"password: '•••'","n":1}`],
  ])('has what comes after it left as it was: %s', (_, body, shown) => {
    expect(clean(body)).toBe(shown);
  });

  it('has a code or a signature with an escaped / hidden, and one that is none left', () => {
    expect(clean('{"code":"4\\/0AeanS0SECRETVALUE99","n":1}')).toBe('{"code":"•••","n":1}');
    expect(clean('{"sig" : "Zm9v\\/YmFyYmF6cXV4MTIz"}')).toBe('{"sig" : "•••"}');
    const ordinary = '{"code":"ERR_\\/HTTP2","zipcode":"4\\/0AeanS0SECRETVALUE99"}';
    expect(clean(ordinary)).toBe(ordinary);
  });

  it('is read so where the body was cut in it, and stays cut', () => {
    expect(clean('{"n":1,"t":"tea\\nada@site.test and')).toBe('{"n":1,"t":"tea\\n••• and');
    expect(clean('{"n":1,"u":"https:\\/\\/a.test?a=1\\u0026sig=abc\\u00')).toBe(
      '{"n":1,"u":"https://a.test?a=1&sig=•••',
    );
  });

  it('stays as it was written where it holds nothing to hide', () => {
    const text =
      '{"a":"\\u00e7\\/ \\"b\\"\\n", "c" : "\\ud83d", "d":"\ue2000\ue201", "e":"\\ue2000\\ue201"}';
    expect(clean(text)).toBe(text);
    expect(clean(`${text.slice(0, -1)}, "f":"\\nada@site.test"}`)).toBe(
      `${text.slice(0, -1)}, "f":"\\n•••"}`,
    );
  });

  it('is read in a body of 4 MB in a moment: one long, many lines, escapes alone', () => {
    const bodies = [
      JSON.stringify({ t: 'line\n'.repeat(8e5) }),
      JSON.stringify(Array.from({ length: 1e5 }, (_, i) => `line ${i}\nand what is said after`)),
      `{"t":"${'\\"'.repeat(2e6)}\\\n`,
      `{"t":"${'\\'.repeat(4e6)}"}`,
      `{"t":"${'\\"'.repeat(2e6)}`,
    ];
    for (const body of bodies) {
      const started = Date.now();
      clean(body);
      expect(Date.now() - started).toBeLessThan(2_000);
    }
  });
});
