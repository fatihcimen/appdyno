import { isText, type NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { namedHidden } from '../src/hidden-values.js';
import { detailOf, harOf } from '../src/network-har.js';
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
