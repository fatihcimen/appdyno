import { isText, type NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { namedHidden } from '../src/hidden-values.js';
import { diffLines } from '../src/network-diff.js';
import { bodyKeys, queryKeys } from '../src/network-har-tells.js';
import { cleanHeaders, detailOf, harOf } from '../src/network-har.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const policy = { ...DEFAULT_POLICY, named: namedHidden(['devices', 'x-user']) };
const clean = (text: string) => redactNetwork(policy, text);

/** A form of parts, each a head's lines and a value. */
const form = (parts: [head: string, value: string][], line = '\r\n') =>
  `${parts.map(([head, value]) => `--b0${line}${head}${line}${line}${value}${line}`).join('')}--b0--${line}`;
const field = (name: string) => `Content-Disposition: form-data; name="${name}"`;

describe('a form sent in parts', () => {
  it.each([
    ['a password, spaces and all', field('password'), 'my pass & "phrase"', '•••'],
    ['one of several lines', field('client_secret'), 'abc\r\n\r\n--b\r\ndef', '•••'],
    ['a name the project lists', field('X-User'), 'Ada', '•••'],
    ['a type and a length after it', `${field('password')}\r\nContent-Length: 3`, 'abc', '•••'],
    ['a type before it', `Content-Type: text/plain\r\n${field('password')}`, 'abc', '•••'],
    ['a name with no quotes', 'content-disposition: form-data; name=password', 'abc', '•••'],
    ['a file', `${field('token')}; filename="a.txt"`, 'abc', '•••'],
    ['JSON', field('operations'), '{"token":{"a":{"b":"abc"}},"n":1}', '{"token":"•••","n":1}'],
    ['what is none', field('token'), 'null', 'null'],
    ['no value', field('password'), '', ''],
    ['another name', field('city'), 'password', 'password'],
    ['another name of a file', `${field('doc')}; filename="password"`, 'abc', 'abc'],
  ])('has the value of a credential’s part hidden: %s', (_, head, value, shown) => {
    const around = (one: string) =>
      form([
        [field('n'), '1'],
        [head, one],
        [field('m'), 'Iğdır'],
      ]);
    expect(clean(around(value))).toBe(around(shown));
    expect(clean(form([[head, value]]))).toBe(form([[head, shown]]));
  });

  it('is read with lines that end in a line feed alone, and after an empty line', () => {
    const of = (value: string) =>
      form(
        [
          [field('password'), value],
          [field('n'), '1'],
        ],
        '\n',
      );
    expect(clean(of('abc'))).toBe(of('•••'));
    expect(clean(`\r\n${of('abc')}`)).toBe(`\r\n${of('•••')}`);
  });

  it('has a cut value hidden to the end', () => {
    const whole = form([
      [field('n'), '1'],
      [field('password'), 'abc'],
    ]);
    const at = whole.indexOf('abc');
    expect(clean(whole.slice(0, at))).toBe(whole.slice(0, at));
    for (let end = at + 1; end < whole.length - '--\r\n'.length; end++) {
      const rest = clean(whole.slice(0, end)).slice(at);
      expect(rest.replace(/\r(\n--b0)?$/, ''), whole.slice(at, end)).toBe('•••');
    }
  });

  it('leaves a text that only begins as one to the rules it had', () => {
    for (const text of ['-- a note\n\nname="password"\n\nabc', '--\n', '---\ntitle: x\n---\n\nabc'])
      expect(clean(text)).toBe(text);
    expect(clean('-- a note\n{"token":{"a":["abc"]}}')).toBe('-- a note\n{"token":"•••"}');
  });

  it('of a HAR is hidden where it is read and in the file saved from it', async () => {
    const text = form([
      [field('password'), 'abc'],
      [field('city'), 'Van'],
    ]);
    // a capture of appdyno's own keeps none of one as text
    expect(isText('multipart/form-data; boundary=b0')).toBe(false);
    const url = 'https://api.test/in';
    const d = detailOf({
      request: { method: 'POST', url, postData: { mimeType: 'multipart/form-data', text } },
      response: { status: 200 },
    });
    expect(d.requestBody).toBe(text);
    const e: NetworkEntry = { id: 0, method: 'POST', url, status: 200 };
    const har = await harOf([e], () => Promise.resolve(d), clean);
    expect(har.log.entries[0]?.request.postData?.text).toBe(text.replace('abc', '•••'));
  });
});

/** A field's name in brackets, as a form's nested values are written. */
describe('a field named in brackets', () => {
  const bare = (name: string) => name.replaceAll('[', '%5B').replaceAll(']', '%5D');
  const written = (name: string) => [name, bare(name), bare(name).toLowerCase()];

  it.each([
    ['user[password]', "a)b'c,d"],
    ['user[token][value]', 'abc'],
    ['access_token[]', 'abc'],
    ['otp[0]', '4'],
    ['order[X-User]', 'Ada'],
    ['devices[0][id]', '7'],
    ['user[0][client-secret]', 'abc'],
  ])('has its value hidden: %s', (name, value) => {
    for (const one of written(name)) {
      const around = (v: string) => [
        `${one}=${v}`,
        `n=1&${one}=${v}&m=Van`,
        `https://x.test/in?${one}=${v}&m=2`,
        `GET https://x.test/in?n=1&${one}=${v} 200`,
        `{"url":"https://x.test/?${one}=${v}","n":[1]}`,
        `{"b":"{\\"url\\":\\"/in?${one}=${v}\\",\\"n\\":1}"}`,
        `v=${encodeURIComponent(`{"url":"/in?${one}=`)}${v}${encodeURIComponent('","n":1}')}`,
      ];
      expect(around(value).map(clean)).toEqual(around('•••'));
    }
    expect(clean(form([[field(name), value]]))).toBe(form([[field(name), '•••']]));
  });

  it.each(['items[][count]=2', 'tokens[]=a', 'user[city]=Van', 'user[pin]=12', 'user[token]=null'])(
    'stays where it is no credential’s: %s',
    (pair) => {
      const [name = '', value = ''] = pair.split('=');
      for (const one of written(name).map((n) => `${n}=${value}`))
        for (const text of [one, `a=1&${one}&b=2`, `https://x.test/?${one}`, `x ${one} y`])
          expect(clean(text)).toBe(text);
    },
  );

  it('is asked by no rule and told of by no diff', () => {
    const url = (v: string) => `https://x.test/in?user%5Bpassword%5D=${v}&page=2`;
    expect(queryKeys(new URL(url('abc')), clean)).toBe('page=2');
    expect(bodyKeys('user[password]=abc&n=1', clean)).toEqual([]);
    const d = { requestHeaders: {}, responseHeaders: {} };
    const of = (v: string) => ({ e: { method: 'GET', url: url(v) }, d });
    expect(JSON.stringify(diffLines(of('abc'), of('abd'), clean))).not.toMatch(/ab[cd]/);
  });
});

/** A HAR may give a form by its fields alone, each value as it was typed. */
describe('an element of XML', () => {
  it.each([
    ['its own name', '<a><password>S3CR3T</password></a>', '<a><password>•••</password></a>'],
    [
      'a name with a prefix, and attributes',
      '<wsse:Password Type="Text">S3CR3T &amp; more</wsse:Password><n>1</n>',
      '<wsse:Password Type="Text">•••</wsse:Password><n>1</n>',
    ],
    [
      'the end of a longer name',
      '<AccessToken>\n  S3CR3T\n</AccessToken><refresh_token>S3CR3T</refresh_token>',
      '<AccessToken>•••</AccessToken><refresh_token>•••</refresh_token>',
    ],
    ['a text kept whole', '<pwd><![CDATA[S3<CR>3T]]></pwd><n>1</n>', '<pwd>•••</pwd><n>1</n>'],
    [
      'XML that a text of it holds',
      '<in>&lt;a&gt;&lt;password&gt;S3CR3T&lt;/password&gt;&lt;/a&gt;</in>',
      '<in>&lt;a&gt;&lt;password&gt;•••&lt;/password&gt;&lt;/a&gt;</in>',
    ],
    [
      'a body that was cut',
      '<a><user>ada</user><password>S3CR',
      '<a><user>ada</user><password>•••',
    ],
  ])('has its text hidden under a credential’s name: %s', (_, body, shown) => {
    expect(clean(body)).toBe(shown);
    expect(clean(JSON.stringify({ x: body, n: 1 }))).toBe(JSON.stringify({ x: shown, n: 1 }));
  });

  it('is hidden by a name the project lists, whole and in any case', () => {
    const listed = (s: string) =>
      redactNetwork({ ...DEFAULT_POLICY, named: namedHidden(['pin_code']) }, s);
    expect(listed('<Pin_Code>S3CR3T</Pin_Code><my_pin_code>12345</my_pin_code>')).toBe(
      '<Pin_Code>•••</Pin_Code><my_pin_code>12345</my_pin_code>',
    );
  });

  it('is left where it is no credential’s, has none or holds elements', () => {
    for (const body of [
      '<compass>north</compass><passport>U123</passport><code>E_NOT_FOUND</code>',
      '<password></password><token/><token>\n  <type>bearer</type>\n</token>',
      '<hasPassword>true</hasPassword><otp>6</otp>',
      'if (a <password && b> c) return d < e;',
    ])
      expect(clean(body), body).toBe(body);
  });

  it('is found in 4 MB in a moment, whatever that is made of', () => {
    for (const part of [
      '<a>',
      '<token ',
      '<token>x',
      '&lt;token&gt;',
      '&lt;token a=',
      '<token><![CDATA[',
      '<',
      '&lt;',
    ]) {
      const started = Date.now();
      clean(part.repeat(4e6 / part.length));
      expect(Date.now() - started, part).toBeLessThan(2_000);
    }
  });
});

describe('the fields of a form', () => {
  const typed = [
    'my pass phrase',
    "a)b'c,d;e}",
    'a&b',
    'a&b=c',
    '-----BEGIN KEY-----\nTUlJ\nQUJD==\n-----END KEY-----',
  ];

  it.each(typed)('are each hidden to their end in what is read of a HAR: %j', (value) => {
    for (const name of ['password', 'user[password]', 'X-User', 'Client Secret', 'token[0]']) {
      const params = [
        { name: 'city', value: 'New York' },
        { name, value },
        { name: 'note', value: 'a & b' },
      ];
      const { requestBody = '' } = detailOf({ request: { postData: { params } } });
      const shown = clean(requestBody);
      expect(shown).toBe(`city=New York&${name.replace(' ', '%20')}=•••&note=a & b`);
    }
  });

  it('are left where they are no credential’s, and JSON in one is read as it is', () => {
    for (const text of [
      'city=New York&token=null&pin=12\r\n',
      'q=a&b&c=d e',
      'level=info user Ada\nn=1',
      '=&=&a',
      'https://x.test/?a=b c',
    ])
      expect(clean(text)).toBe(text);
    const json = '{\n "token": {"a": ["abc"]},\n "n": 1\n}';
    expect(clean(`n=1&v=${json}`)).toBe('n=1&v={\n "token": "•••",\n "n": 1\n}');
  });

  it('are hidden to the line’s end where each has its own', () => {
    expect(clean('API_KEY=a b\r\nCITY=New York\nSECRET=c d\n')).toBe(
      'API_KEY=•••\r\nCITY=New York\nSECRET=•••',
    );
  });
});

/** As most write a query's value, as iOS does, a form, one with its hex in lower case, and a browser. */
const WRITINGS: Record<string, (text: string) => string> = {
  whole: encodeURIComponent,
  loose: (text) => encodeURI(text).replaceAll('[', '%5B').replaceAll(']', '%5D'),
  form: (text) => new URLSearchParams({ a: text }).toString().slice(2),
  'lower case': (text) => encodeURIComponent(text).replace(/%../g, (hex) => hex.toLowerCase()),
  'a browser’s': (text) =>
    new URL(`https://x.test/?${text.replaceAll('\n', '%0A')}`).search.slice(1),
};

describe('JSON percent-encoded in a query or a form', () => {
  it.each([
    ['a text', '{"token":"abc","n":1}', '{"token":"•••","n":1}'],
    ['with a quote in it', '{"password":"ab\\"c, d}","n":1}', '{"password":"•••","n":1}'],
    ['an object', '{"n":[1],"token":{"a":{"b":["abc"]}},"m":{}}', '{"n":[1],"token":"•••","m":{}}'],
    ['a list a project names', '{"devices":[{"id":"abc"}],"n":1}', '{"devices":"•••","n":1}'],
    ['a number', '{"pin":482100}', '{"pin":"•••"}'],
    ['two of them', '{"token":"abc","n":{"jwt":"abc"}}', '{"token":"•••","n":{"jwt":"•••"}}'],
    ['over lines', '{\n  "token": "abc",\n  "n": 1\n}', '{\n  "token": "•••",\n  "n": 1\n}'],
    [
      'beside other letters',
      '{"city":"Iğdır 100%","token":"abc"}',
      '{"city":"Iğdır 100%","token":"•••"}',
    ],
    ['by its shape', '{"to":"ada@example.com","n":1}', '{"to":"•••","n":1}'],
    ['none', '{"pin":12,"token":null,"pass":true,"city":"Van"}', undefined],
  ])('has a credential’s value hidden, and the rest as it was: %s', (_, json, hidden = json) => {
    for (const [name, write] of Object.entries(WRITINGS)) {
      const shown = write(hidden).replace(/%E2%80%A2/gi, '•');
      const around = (value: string) => [
        `https://x.test/graphql?op=in&variables=${value}&n=%7B1%7D#top`,
        `https://x.test/graphql?${value}`,
        `a=b+c&payload=${value}&n=1`,
        `{"url":"https://x.test/?v=${value}","n":[1]}`,
      ];
      expect(around(write(json)).map(clean), name).toEqual(around(shown));
    }
    const { searchParams } = new URL(clean(`https://x.test/?v=${encodeURIComponent(json)}`));
    expect(JSON.parse(searchParams.get('v') ?? '')).toEqual(JSON.parse(hidden));
  });

  it('leaves the rest saying the same where a character of it is written two ways', () => {
    const shown = clean('v={%22token%22:%22abc%22,%22t%22:%22a%3Ab+c%20d%2Be%22}&n=a:b%3Ac');
    expect(shown).toMatch(/^v=\{%22token%22.*%22•••%22,%22t%22.*b\+c%20d%2Be%22\}&n=a:b%3Ac$/);
    expect(new URLSearchParams(shown).get('v')).toBe('{"token":"•••","t":"a:b c d+e"}');
  });

  it('is hidden in an address that another holds, encoded once more for each', () => {
    let [url, shown] = ['{"token":"abc","n":1}', '{"token":"•••","n":1}'];
    const encoded = (text: string) => encodeURIComponent(text).replaceAll('%E2%80%A2', '•');
    for (const deep of [1, 2, 3]) {
      url = `https://x.test/in?n=1&next=${encoded(url)}`;
      shown = `https://x.test/in?n=1&next=${encoded(shown)}`;
      expect(clean(url), `${deep} deep`).toBe(shown);
    }
  });

  it('has a cut value hidden to the end', () => {
    const whole = `n=1&v=${encodeURIComponent('{"n":1,"token":{"a":"abc"}}')}`;
    const at = whole.indexOf('%7B%22a');
    for (let end = at + 3; end <= whole.length - '%7D'.length; end++)
      expect(clean(whole.slice(0, end))).toBe(`${whole.slice(0, at)}%22•••%22`);
    expect(clean('v=%7B%22city%22%3A%22V%C4%9')).toBe('v=%7B%22city%22%3A%22V%C4%9');
    expect(clean('v=%7B%22token%22%3A%22abc%22%2C%22c%22%3A%22%C4%9')).toBe(
      'v=%7B%22token%22%3A%22•••%22%2C%22c%22%3A%22%C4%9',
    );
  });

  it('is told of nowhere: a saved file, a header, two that differ, a rule', async () => {
    const value = (token: string) => encodeURIComponent(`{"token":{"a":["${token}"]},"n":1}`);
    const url = (token: string) => `https://x.test/in?variables=${value(token)}`;
    const e = (token: string): NetworkEntry => ({ method: 'GET', url: url(token), status: 302 });
    const d = { requestHeaders: {}, responseHeaders: { Location: url('abc') } };
    expect(cleanHeaders(clean, d.responseHeaders)[0]?.value).toBe(clean(url('abc')));
    const har = await harOf([{ ...e('abc'), id: 0 }], () => Promise.resolve(d), clean);
    expect(JSON.stringify(har)).toContain('%22token%22%3A%22•••%22%2C%22n%22%3A1%7D');
    expect(JSON.stringify(har)).not.toContain('abc');
    const [was, now] = [
      { e: e('abc'), d },
      { e: e('abd'), d },
    ];
    expect(JSON.stringify(diffLines(was, now, clean))).not.toMatch(/ab[cd]/);
    expect(queryKeys(new URL(`${url('abc')}&page=2`), clean)).toBe('page=2');
    expect(bodyKeys(`payload=${value('abc')}&n=1`, clean)).toEqual(['n=1']);
  });

  it('has a value hidden whole that is encoded more than four times', () => {
    let json = '{"city":"Van"}';
    const at = (value: string) => `https://x.test/in?n=1&v=${value}&m=%22a%22`;
    for (let deep = 1; deep <= 6; deep++) {
      json = encodeURIComponent(json);
      expect(clean(at(json)), `${deep} times`).toBe(at(deep > 4 ? '•••' : json));
    }
  });

  it('has each value hidden whole past as much as an answer can wait for', () => {
    const value = '%7B%22a%22%3A%22abc%22%7D';
    const shown = clean(`v=${`${value}&v=`.repeat(170_000)}`);
    const fields = shown.split('&v=');
    const first = fields.findIndex((field) => field.includes('•••'));
    expect(first).toBeGreaterThan(20_000);
    expect(fields.slice(first, -1).every((field) => field === '•••')).toBe(true);
    // one too long to be read is hidden, and those after it are read
    const long = encodeURIComponent(`"${'a'.repeat(4 * 1024 * 1024)}"`);
    expect(clean(`v=${long}&w=%22b%22&x=1`)).toBe('v=•••&w=%22b%22&x=1');
  });

  it('is found in 4 MB in a moment, whatever that is made of', () => {
    const of = (text: string) => text.repeat(Math.ceil((4 * 1024 * 1024) / text.length));
    const deep = Array.from({ length: 2_000 }, (_, i) => `%${'25'.repeat(i)}22`).join('');
    for (const body of [
      `v=${of('%22token%22%3A%7B')}`,
      `{"a":"${of('%22 ')}"}`,
      of('a=%7B%22token%22%3A%22abc%22%7D&'),
      `v=%7B%22a%22%3A%22${of('%5C')}`,
      `${of('a')}%22`,
      of('=/'),
      `v=${deep}`,
      `--b\r\n${of('a\r\n')}`,
      `--b\r\n${of('\r\n--b\r\n\r\n')}`,
    ]) {
      const started = Date.now();
      expect(clean(body)).not.toContain('abc');
      expect(Date.now() - started, body.slice(0, 40)).toBeLessThan(2_000);
    }
  });
});
