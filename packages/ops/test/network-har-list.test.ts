import { describe, expect, it } from 'vitest';
import { shop } from './shop-har.js';

const PAY = {
  startedDateTime: '2026-01-01T00:00:00.000Z',
  time: 25,
  request: { method: 'POST', url: 'https://example.test/checkout/A' },
  response: { status: 401, content: { size: 0, mimeType: 'text/plain' } },
};
/** A file with `before` written ahead of its one request, as text: a key may stand twice, or be escaped. */
const har = (before: string, key = '"entries"', after = '') =>
  `{"log":{"version":"1.2",${before}${key}:[${JSON.stringify(PAY)}]${after}}}`;

describe('the list of requests in a HAR file', () => {
  it.each([
    ['a comment that is the word itself', har('"comment":"entries","pages":[],')],
    ["a program's own part with a list of that name", har('"_meta":{"entries":[]},')],
    ['a page with a list of that name', har('"pages":[{"entries":[]},{"entries":[{}]}],')],
    ['a creator named so', har('"creator":{"name":"entries","version":"\\"entries\\":[]"},')],
    ['a part beside the log', `{"entries":[],"_log":{"entries":[]},${har('').slice(1)}`],
    ['its name escaped', har('"pages":[],', '"entr\\u0069es"')],
    ['room round its name', har('\n "pages" : [ ] ,\n ', '"entries"\n ')],
    ['a mark of its order before it', `\uFEFF${har('')}`],
    ['words that end in a stroke', har('"comment":"C:\\\\","pages":[],')],
  ])('is found past %s, so that no check passes on its request unseen', async (_, text) => {
    const { network } = shop(text);
    expect((await network({ action: 'read' })).data.entries).toMatchObject([
      { id: 0, status: 401, url: 'https://example.test/checkout/A' },
    ]);
    for (const asked of [{ absent: true }, { count: 0 }]) {
      const r = await network({ action: 'check', contains: '/checkout', ...asked });
      expect(r, JSON.stringify(asked)).toMatchObject({
        error: true,
        data: { code: 'CHECK_FAILED' },
      });
    }
  });

  it('is found where its name falls across the parts a file is read in', async () => {
    // 64 kB a part: each shift puts another byte of the name, and of what stands about it, on the border
    const at = har('"comment":"",').indexOf('"entries"');
    for (let shift = -3; shift <= 12; shift++) {
      const { network } = shop(har(`"comment":"${'x'.repeat(65_536 - at - shift)}",`));
      expect((await network({ action: 'read' })).data.entries, String(shift)).toHaveLength(1);
    }
  });

  it.each([
    ['there is none', '{"log":{"version":"1.2","pages":[]}}'],
    ['it stands elsewhere alone', '{"log":{"_meta":{"entries":[]}},"entries":[]}'],
    ['its name has no list', '{"log":{"entries":null,"pages":[]}}'],
    ['its name has a part of its own', `{"log":{"entries":{"a":[${JSON.stringify(PAY)}]}}}`],
    ['the file is a list', `[{"log":{"entries":[]}}]`],
  ])('is not made up where %s: the file is no HAR', async (_, text) => {
    const { network } = shop(text);
    for (const asked of [{ action: 'read' }, { action: 'check', contains: '/x', absent: true }])
      expect(await network(asked)).toMatchObject({
        error: true,
        data: { code: 'INVALID_ARGUMENT' },
        text: 'INVALID_ARGUMENT: not a HAR file: it has no log.entries',
      });
  });

  it('proves no count where the file has two, as programs differ on which one stands', async () => {
    const { network } = shop(har('', '"entries"', ',"pages":[],"entries":[]'));
    const list = await network({ action: 'read' });
    expect(list.data.entries).toHaveLength(1);
    expect(list.data.note).toBe(
      '1 request could be read, and the file has more than one list of them',
    );
    const r = await network({ action: 'check', contains: '/other', absent: true });
    expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
  });

  it('is not ended by a bracket in a word among its requests', async () => {
    const { network } = shop(har('').replace('[{', '["]{", {'));
    expect((await network({ action: 'read' })).data.entries).toHaveLength(1);
  });
});

describe('two requests of a HAR file that share a number, a time and an address', () => {
  const file = (...entries: object[]) => JSON.stringify({ log: { entries } });
  const seven = { ...PAY, _id: 7 };
  const list = async (...entries: object[]) =>
    (await shop(file(...entries)).network({ action: 'read' })).data.entries;

  it('are two where their answers differ, or what they sent', async () => {
    const taken = { ...seven, response: { ...PAY.response, status: 201 } };
    expect((await list(seven, taken))?.map((e) => e.status)).toEqual([401, 201]);
    const asks = (operationName: string) => ({
      ...seven,
      request: { ...PAY.request, postData: { text: JSON.stringify({ operationName }) } },
    });
    expect(await list(asks('Cart'), asks('User'))).toHaveLength(2);
    const body = (text: string) => ({
      ...seven,
      response: { status: 200, content: { size: 1, mimeType: 'text/plain', text } },
    });
    expect(await list(body('a'), body('b'))).toHaveLength(2);
    const head = (value: string) => ({
      ...seven,
      response: { ...PAY.response, headers: [{ name: 'X-Case', value }] },
    });
    expect(await list(head('A'), head('B'))).toHaveLength(2);
  });

  it.each([
    ['why it failed', { _error: 'net::ERR_CONNECTION_RESET' }],
    ['what a rule did to it', { _how: 'mocked' }],
  ])('are two where only one says %s, whichever stands first', async (_, more) => {
    const answered = { ...seven, response: { ...PAY.response, status: 200 } };
    const other = { ...answered, ...more };
    for (const both of [
      [answered, other],
      [other, answered],
    ])
      expect(await list(...both)).toHaveLength(2);
    if (!('_error' in more)) return;
    for (const both of [
      [answered, other],
      [other, answered],
    ]) {
      const { network } = shop(file(...both));
      const r = await network({ action: 'check', status: 'failed', absent: true });
      expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    }
  });

  it('are one where a program wrote it once for each group it falls in', async () => {
    expect(await list(seven, { ...seven, pageref: 'page_2' }, seven)).toHaveLength(1);
  });
});

describe('a host of a HAR file that was read by its name alone', () => {
  const connect = (url: string, more: object = {}) => ({
    ...PAY,
    request: { method: 'CONNECT', url },
    response: { status: 200, content: { size: 0, mimeType: 'text/plain' } },
    ...more,
  });
  const cart = { ...PAY, request: { method: 'GET', url: 'https://api.test/v1/cart' } };
  const none = async (entries: object[], contains: string) => {
    const { network } = shop(JSON.stringify({ log: { entries } }));
    const all = [{ absent: true }, { count: 0 }].map((way) =>
      network({ action: 'check', contains, ...way }),
    );
    return Promise.all(all);
  };

  it.each([
    ["as this program's own file says it", connect('https://example.test', { _how: 'passed' })],
    ["as another program's does", connect('https://example.test')],
    ['with its port', connect('https://example.test:443/')],
    ['with no scheme', connect('example.test:443')],
  ])('keeps a check of a path from passing, %s', async (_, tunnel) => {
    for (const asked of ['/checkout', 'https://example.test/checkout'])
      for (const r of await none([cart, tunnel], asked)) {
        expect(r, asked).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
        // why it was not read is not known of a file: another program may not have been set to read it
        expect(r.text).toMatch(
          /example\.test is read by its host only: none cannot be told of it\n/,
        );
        expect(r.text).toMatch(/record a session that reads the host whole, and check that file$/);
      }
    for (const r of await none([cart, tunnel], 'https://other.test/checkout'))
      expect(r.text).toMatch(/^none: no request .*\nread by host only: example\.test$/);
  });

  it('keeps none from it where the file has what was asked of that host, or the connection failed', async () => {
    const read = [connect('https://api.test'), cart];
    const failed = connect('https://example.test', { response: { status: 0 }, _error: 'refused' });
    for (const entries of [read, [cart, failed]])
      for (const r of await none(entries, '/checkout'))
        expect(r.text).toMatch(/^none: no request /);
  });
});
