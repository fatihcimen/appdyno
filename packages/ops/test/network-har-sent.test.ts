import { describe, expect, it } from 'vitest';
import { restOf } from '../src/network-har-sent.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const clean = (t: string) => redactNetwork(DEFAULT_POLICY, t);
const rest = (body: string, query = '') =>
  restOf({ url: `https://api.test/pay${query}`, postData: { text: body } }, clean);
const parts = (line: string, value: string) =>
  `--${line}\r\nContent-Disposition: form-data; name="q"\r\n\r\n${value}\r\n--${line}--\r\n`;

describe('whether two requests of a HAR to one address are one', () => {
  it.each([
    ['its keys in another order', '{"a":1,"b":null}', '{"b":null,"a":1}'],
    ['another nonce', '{"lat":1.5,"nonce":"n-1"}', '{"lat":1.5,"nonce":"n-2"}'],
    ['a time where the other has none', '{"lat":1.5,"ts":5}', '{"lat":1.5}'],
    ['seconds with a fraction', '{"a":1765530000.12}', '{"a":1765530009.5}'],
    ['a time in a text', '{"a":"sent 2026-12-12T10:00:00Z"}', '{"a":"sent 2026-12-12T10:00:07Z"}'],
    ['another token', '{"token":"t-11111"}', '{"token":"t-22222"}'],
    ['another address of a person', '{"a":"ada@a.test"}', '{"a":"bob@a.test"}'],
    ['another object under such a key', '{"token":{"a":"t-1"}}', '{"token":{"a":"t-2"}}'],
    ['a form with another time', 'a[b]=1&a[ts]=5', 'a[ts]=6&a[b]=1'],
    ['another line between its parts', parts('x1', 'tea'), parts('y2', 'tea')],
    ['XML with another time', '<s:a><b:ts>5</b:ts>1</s:a>', '<s:a><b:ts>6</b:ts>1</s:a>'],
    [
      'XML with another id of the message',
      '<a:MessageID>1</a:MessageID>',
      '<a:MessageID>2</a:MessageID>',
    ],
    ['XML with another nonce', '<a nonce="1" b="2"/>', '<a nonce="2" b="2"/>'],
  ])('they are, with %s', (_, a, b) => {
    expect(rest(a)).toBe(rest(b));
  });

  it.each([
    ['a number with a fraction', '{"lat":1.5}', '{"lat":1.25}'],
    ['an id of 19 digits', '[1234567890123456789]', '[1234567890123456790]'],
    ['a list and an object', '{"a":[]}', '{"a":{}}'],
    ['a value and none', '{"a":null}', '{}'],
    ['a text over two lines', '{"a":"one\\ntwo"}', '{"a":"one\\nthree"}'],
    ['a list of texts', '["a"]', '["b"]'],
    ['a field of a form', 'a[b]=1', 'a[b]=2'],
    ['a part of a form', parts('x', 'tea'), parts('x', 'milk')],
    ['an attribute', '<a b="1"/>', '<a b="2"/>'],
    ['words', 'tea', 'milk'],
    ['words beside what is hidden', '{"a":"to ada@a.test: tea"}', '{"a":"to bob@a.test: milk"}'],
  ])('they are not, with another of %s', (_, a, b) => {
    expect(rest(a)).not.toBe(rest(b));
  });

  it('reads their queries so too', () => {
    expect(rest('', '?a=1&b=2&_=5')).toBe(rest('', '?b=2&a=1&_=6'));
    expect(rest('', '?id=1')).not.toBe(rest('', '?id=1&id=1'));
    expect(rest('', `?q=${'a'.repeat(101)}`)).not.toBe(rest('', `?q=${'b'.repeat(101)}`));
  });

  it('reads a long body once', () => {
    const started = Date.now();
    for (const long of ['a-', '<a', '="', 'a="', '<a:'])
      expect(rest(long.repeat(200_000))).toBeDefined();
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
