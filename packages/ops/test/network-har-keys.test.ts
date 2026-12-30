import { bodyHas, bodyMatch } from '@appdyno/flows';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HarEntry } from '../src/network-har.js';
import { answersOf, requestOf } from '../src/network-har-keys.js';
import { bodyKeys, onceOnly, queryKeys } from '../src/network-har-tells.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';

const plain = (t: string) => t;
/** As an answer's redaction does: a field that names a credential is hidden. */
const hiding = (t: string) => t.replace(/\b(password|token)=[^&\s]*/gi, '$1=•••');
const all = () => true;
const sent = (method: string, url: string, body: unknown, status: number): HarEntry => ({
  request: {
    method,
    url,
    ...(body !== undefined && {
      postData: { text: typeof body === 'string' ? body : JSON.stringify(body) },
    }),
  },
  response: { status, content: { mimeType: 'application/json', text: `${status}` } },
});
const product = (id: string, extra: object = {}) => ({
  operationName: 'Product',
  query: 'query Product($id: ID!) { product(id: $id) { name } }',
  variables: { id, ...extra },
});
const GRAPHQL = 'https://api.test/graphql';

describe('what tells one recorded request from another', () => {
  it("is a GraphQL operation's variables, the one answered last taking the rest, the operation first", () => {
    const { answers } = answersOf(
      [
        sent('POST', GRAPHQL, product('7'), 200),
        sent('POST', GRAPHQL, product('8'), 201),
        sent('POST', GRAPHQL, { query: '{ me { id } }' }, 202),
        // asked again, it is answered as it was first, and then as it was here
        sent('POST', GRAPHQL, product('7'), 203),
      ],
      plain,
      all,
    );
    expect(answers.map((a) => [a.op, a.has, a.status])).toEqual([
      ['Product', ['variables.id=8'], 201],
      ['Product', ['variables.id=7'], 200],
      ['Product', undefined, 203],
      [undefined, undefined, 202],
    ]);
  });

  it('is a query pair or a form field, where several answers share an address, and none where one does', () => {
    const { answers } = answersOf(
      [
        sent('GET', 'https://api.test/v1/items?page=1&_=1765530000000', undefined, 200),
        sent('GET', 'https://api.test/v1/items?page=2&_=1765530000123', undefined, 201),
        sent('GET', 'https://api.test/v1/me?lang=tr', undefined, 202),
        sent('POST', 'https://api.test/v1/search', 'q=tea&limit=5', 203),
        sent('POST', 'https://api.test/v1/search', 'q=coffee&limit=5', 204),
      ],
      plain,
      all,
    );
    expect(answers.map((a) => [a.url.replace('https://api.test', ''), a.query, a.has])).toEqual([
      ['/v1/items?page=1&_=1765530000000', 'page=1', undefined],
      ['/v1/items?page=2&_=1765530000123', 'page=2', undefined],
      ['/v1/search', undefined, ['q=tea']],
      ['/v1/me?lang=tr', undefined, undefined],
      ['/v1/search', undefined, undefined],
    ]);
  });

  it('tells each from all the others by its own values, as a rule reads a body, and none where none does', () => {
    const list = (body: object, status: number) =>
      sent('POST', 'https://api.test/v1/list', body, status);
    const { answers } = answersOf(
      [
        list({ page: 1, size: 10, sort: 'a', id: 7 }, 200),
        list({ page: 1, size: 10, sort: 'a', id: 8 }, 201),
        list({ page: 2, size: 20, sort: 'b', id: 9 }, 202),
        // a form's field is found as text, so q=tea is no key where q=teapot was sent too: it takes what that one does not
        sent('POST', 'https://api.test/v1/find', 'q=tea', 203),
        sent('POST', 'https://api.test/v1/find', 'q=teapot', 204),
        sent('POST', 'https://api.test/v1/note', { text: 'one\ntwo' }, 205),
        sent('POST', 'https://api.test/v1/note', { text: 'three' }, 206),
      ],
      plain,
      all,
    );
    expect(answers.map((a) => [a.status, a.has])).toEqual([
      [200, ['id=7']],
      [201, ['id=8']],
      [204, ['q=teapot']],
      [206, ['text=three']],
      [202, undefined],
      [203, undefined],
      [205, undefined],
    ]);
  });

  it('is never a value the recording hid or the redaction would hide, nor names one', () => {
    const login = (user: string, token: string) => ({ user, token, password: '•••' });
    const { answers } = answersOf(
      [
        sent('POST', 'https://api.test/v1/login', login('ada', 't-1111'), 401),
        sent('POST', 'https://api.test/v1/login', login('ada', 't-2222'), 200),
        sent('POST', 'https://api.test/v1/cart', { user: '•••', page: 1 }, 200),
        sent('POST', 'https://api.test/v1/cart', { user: '•••', page: 2 }, 201),
      ],
      hiding,
      all,
    );
    // the logins differ by their token alone: what no rule may ask, so each is answered in its turn
    expect(answers.map((a) => [a.url, a.has, a.status])).toEqual([
      ['https://api.test/v1/cart', ['page=1'], 200],
      ['https://api.test/v1/login', undefined, 401],
      ['https://api.test/v1/login', undefined, 200],
      ['https://api.test/v1/cart', undefined, 201],
    ]);
    expect(JSON.stringify(answers)).not.toMatch(/t-1111|t-2222|•••|password|user=/);
    expect(bodyKeys('{"a":{"password":"•••"},"b":"x","c":"one ••• two"}', plain)).toEqual(['b=x']);
    expect(bodyKeys('{"token":"t-1"}', hiding)).toEqual([]);
    // nor what an object or a list under such a key holds, whose own path hides nothing
    const under = '{"token":{"value":"t-1","of":["t-2"]},"cookie":["t-3"],"b":"x"}';
    expect(bodyKeys(under, (t) => redactNetwork(DEFAULT_POLICY, t))).toEqual(['b=x']);
  });

  it('is never a time, a once-only word or an id of the request, by its name or its shape', () => {
    const body = {
      page: 2,
      count: 42,
      ts: 5,
      nonce: 'n-1',
      requestId: 'r-1',
      client_mutation_id: 'm-1',
      'X-Request-Id': 'x-1',
      sentAt: 'now',
      at: '2026-12-12T10:00:00Z',
      seconds: 1765530000,
      ms: 1765530000000,
      big: 'a'.repeat(101),
      on: true,
      price: 1.5,
    };
    expect(bodyKeys(JSON.stringify(body), plain)).toEqual(['page=2', 'count=42', 'on=true']);
    expect(onceOnly('id', '1765530000000')).toBe(true);
    expect(onceOnly('id', '42')).toBe(false);
    expect(onceOnly('id', '9999999999')).toBe(false);
    const u = new URL('https://a.test/x?_=1765530000000&page=2&ts=5&sig=abc&q=tea%20cup');
    expect(queryKeys(u, plain)).toBe('page=2&q=tea%20cup');
    expect(queryKeys(new URL('https://a.test/x?cb=1'), plain)).toBeUndefined();
  });

  it('is a whole number by its digits, as a rule reads them, and a pair of a query once', () => {
    const body = '{"id":1234567890123456789,"n":1.0,"k":1e3,"z":-0,"f":1.50}';
    expect(bodyKeys(body, plain)).toEqual(['id=1234567890123456789', 'n=1', 'k=1000', 'z=0']);
    for (const has of bodyKeys(body, plain)) expect(bodyHas(body, bodyMatch(has)), has).toBe(true);
    expect(queryKeys(new URL('https://a.test/x?id=1&page=2&id=1'), plain)).toBe('id=1&page=2');
  });

  it("keeps no pair of a query the address's redaction hides, however short its value", () => {
    const clean = (t: string) => redactNetwork(DEFAULT_POLICY, t);
    const u = new URL('https://api.test/oauth/callback?code=ab12cd34&state=x1');
    expect(clean(u.href)).toContain('code=•••');
    expect(queryKeys(u, clean)).toBe('state=x1');
  });

  it('takes a part of a path the recording hid as any, as the live request carries the real one', () => {
    const hidden = encodeURIComponent('•••');
    expect(requestOf(new URL(`https://api.test/v1/users/${hidden}/cart`))).toBe(
      'api.test/v1/users/*/cart',
    );
    expect(requestOf(new URL('https://api.test:8443/v1/users/42/cart'))).toBe(
      'api.test:8443/v1/users/42/cart',
    );
  });
});

describe('what is made of a long recording', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('costs in proportion to its requests: each body read once, each address once', () => {
    // one operation asked 80 times, each with its own id, and 300 addresses asked once each
    const asked = Array.from({ length: 80 }, (_, i) => sent('POST', GRAPHQL, product(`${i}`), 200));
    const once = Array.from({ length: 300 }, (_, i) =>
      sent('GET', `https://api.test/v1/items/${i}`, undefined, 200),
    );
    const parsed = vi.spyOn(JSON, 'parse');
    let addresses = 0;
    vi.stubGlobal(
      'URL',
      class extends URL {
        constructor(...a: ConstructorParameters<typeof URL>) {
          super(...a);
          addresses++;
        }
      },
    );
    const { answers } = answersOf([...asked, ...once], plain, all);
    const entries = asked.length + once.length;
    expect(parsed.mock.calls.length).toBeLessThan(entries * 5);
    expect(addresses).toBeLessThan(entries * 5);
    // each told apart by its id, but the last, which takes any other
    expect(answers.slice(0, 80).map((a) => a.has)).toEqual([
      ...asked.slice(0, -1).map((_, i) => [`variables.id=${i}`]),
      undefined,
    ]);
    expect(answers.slice(80).map((a) => [a.url, a.query])).toEqual(
      once.map((e) => [e.request?.url, undefined]),
    );
  });
});
