import { describe, expect, it } from 'vitest';
import { content, entry, fileOf, named, type Fields } from './har-entry.js';
import { shop } from './shop-har.js';

const read = async (entries: unknown[], asked: Fields) =>
  (await shop(fileOf(entries)).network({ action: 'read', ...asked })).text;
describe('a list of requests', () => {
  it('says that an answer to several GraphQL operations at once holds errors, as of one', async () => {
    const asked = { method: 'POST', url: 'https://api.test/graphql' };
    const failed = { errors: [{ message: 'sold out' }] };
    const one = entry(asked, content(JSON.stringify(failed)));
    const several = entry(asked, content(JSON.stringify([{ data: {} }, failed])));
    expect(await read([one], {}), 'one').toContain('GraphQL errors');
    expect(await read([several], {}), 'several').toContain('GraphQL errors');
  });
});

describe('a comparison of two requests', () => {
  const NONE = 'no difference in address, status, query, headers or bodies';
  it.each<[string, unknown, unknown]>([
    [
      'of whose bodies the file says nothing',
      entry({}, { content: undefined }),
      entry({}, { content: undefined }),
    ],
    [
      'of whose headers the file says nothing',
      entry({ headers: [] }, { headers: [] }),
      entry({ headers: [] }, { headers: [] }),
    ],
    ['whose addresses do not parse', entry({ url: '/pay?a=1' }), entry({ url: '/pay?a=2' })],
    [
      'with a header in two spellings, of which the first differs',
      entry({ headers: [...named({ 'X-A': '1' }), ...named({ 'x-a': '2' })] }),
      entry({ headers: [...named({ 'X-A': '3' }), ...named({ 'x-a': '2' })] }),
    ],
  ])('does not say that all is alike %s', async (_, a, b) => {
    expect(await read([a, b], { id: 1, diff: 0 })).not.toContain(NONE);
  });

  it('is made of a body with a key that every object answers to', async () => {
    const both = [entry({}, content('{"a":1}')), entry({}, content('{"a":1,"constructor":"x"}'))];
    expect(await read(both, { id: 1, diff: 0 })).toContain('response.constructor: none → "x"');
  });

  it('takes a host in other letters, at its own port, for the same address', async () => {
    const both = [entry({ url: 'https://API.test:443/v1/pay' }), entry()];
    expect(await read(both, { id: 1, diff: 0 })).toContain('no difference in address');
  });
  it.each<[string, unknown, unknown]>([
    ['one broke on its way', entry({}, {}, { _error: 'connection reset' }), entry()],
    [
      'each failed for its own reason',
      entry({}, { status: 0 }, { _error: 'connection reset' }),
      entry({}, { status: 0 }, { _error: 'no such host' }),
    ],
  ])('says that %s', async (_, a, b) => {
    expect(await read([a, b], { id: 1, diff: 0 })).toContain('connection reset');
  });
});
