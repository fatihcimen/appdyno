import { realpathSync } from 'node:fs';
import { mockRule } from '@appdyno/flows';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rulesFromHar } from '../src/network-from.js';
import { ruleStep } from '../src/network-rules.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { RuleBook } from '../src/proxy/rules.js';
import { shop } from './shop-har.js';

const PAY = 'https://api.test/pay';
type Sent = { url?: string; method?: string; body?: object };
const entry = (status: number, { url = PAY, method = 'POST', body }: Sent = {}) => ({
  request: { method, url, ...(body && { postData: { text: JSON.stringify(body) } }) },
  response: { status, content: { text: `{"n":${status}}`, mimeType: 'application/json' } },
});

/** The rules of a HAR of these requests, and the status each live request is given by them, one after the other. */
async function replayed(entries: object[], unmatched?: 'fail') {
  const { dir, har } = shop(JSON.stringify({ log: { entries } }));
  // the bodies go to a folder of the one the run started in
  vi.spyOn(process, 'cwd').mockReturnValue(realpathSync(dir));
  const policy = { ...DEFAULT_POLICY, writeDirs: [dir] };
  const { lines, notes } = await rulesFromHar(policy, har, {}, (t) => t, unmatched);
  const rules = lines.map((l) => mockRule(ruleStep(l)));
  const book = new RuleBook(rules, new Map());
  const ask = ({ url = PAY, method = 'POST', body }: Sent = {}) =>
    book.take({
      method,
      url: new URL(url),
      header: () => undefined,
      body: body && JSON.stringify(body),
    })?.status;
  return { lines, notes, rules, ask };
}
const times = <T>(n: number, one: () => T) => Array.from({ length: n }, one);

afterEach(() => void vi.restoreAllMocks());

describe('a request a recording answered in turn', () => {
  it('is answered in that order, and as it was last from there on', async () => {
    const { ask, notes } = await replayed([entry(401), entry(500), entry(201)]);
    expect(times(5, ask)).toEqual([401, 500, 201, 201, 201]);
    expect(notes).toContain(
      "answered in the file's order, the last from there on: POST api.test/pay (request 0: 401; request 1: 500; last, request 2: 201)",
    );
  });

  it('gets each answer once where what no rule takes fails, and none past the last', async () => {
    const { ask, notes } = await replayed([entry(401), entry(500), entry(201)], 'fail');
    expect(times(4, ask)).toEqual([401, 500, 201, undefined]);
    expect(notes.join('\n')).toContain("answered in the file's order, each once: ");
  });

  it('gets one answer as often as it was given in a row, and one that comes back in its own place', async () => {
    const polled = await replayed([entry(202), entry(202), entry(200)], 'fail');
    expect(polled.lines).toHaveLength(2);
    expect(times(4, polled.ask)).toEqual([202, 202, 200, undefined]);
    // the first and the third are one answer, and two rules that count apart
    const back = await replayed([entry(401), entry(500), entry(401)], 'fail');
    expect(new Set(back.rules.map((r) => r.id)).size).toBe(3);
    expect(times(4, back.ask)).toEqual([401, 500, 401, undefined]);
  });

  it('takes no turn of a request its body, its query or its address tells apart', async () => {
    const other = { url: 'https://api.test/pay?page=2' };
    const body = { attempt: 2 };
    const { ask } = await replayed(
      [entry(401), entry(200, other), entry(500, { body }), entry(201), entry(503, { body })],
      'fail',
    );
    expect(ask(other)).toBe(200);
    expect(ask({ body })).toBe(500);
    expect(ask()).toBe(401);
    expect(ask({ body })).toBe(503);
    expect(ask()).toBe(201);
    expect(ask(other)).toBe(200);
  });

  it('spends no turn on a body the recording does not hold, which is answered as the address last was', async () => {
    const id = (n: number) => ({ body: { id: n } });
    const { ask } = await replayed([entry(200, id(7)), entry(201, id(8)), entry(203, id(7))]);
    expect(ask(id(9))).toBe(203);
    expect(ask(id(7))).toBe(200);
    expect(ask(id(8))).toBe(201);
    expect(times(2, () => ask(id(7)))).toEqual([203, 203]);
  });

  it('counts a rule set anew from none, and one that stayed from where it was', async () => {
    const { rules } = await replayed([entry(401), entry(201)], 'fail');
    const uses = new Map<string, number>();
    const asked = { method: 'POST', url: new URL(PAY), header: () => undefined };
    const taken = (since: number) =>
      new RuleBook(
        rules.map((r) => ({ ...r, since })),
        uses,
      ).take(asked)?.status;
    expect([taken(1), taken(1), taken(1)]).toEqual([401, 201, undefined]);
    expect(taken(2)).toBe(401);
  });

  it('asks nothing of an order where every answer was the same', async () => {
    const { lines, ask } = await replayed([entry(200), entry(200)], 'fail');
    expect(lines.join('\n')).not.toMatch(/times=|turn=/);
    expect(times(3, ask)).toEqual([200, 200, 200]);
  });
});

describe('a request a recording answered in turn that was more than one', () => {
  it('is answered in that order, and said to differ in what no rule asks', async () => {
    const { ask, notes } = await replayed([
      entry(401, { body: { lat: 41.5 } }),
      entry(201, { body: { lat: 40.5 } }),
    ]);
    expect(times(3, ask)).toEqual([401, 201, 201]);
    expect(notes.at(-1)).toBe(
      'no rule can tell these apart, though their bodies or queries differ, so they are answered in that order whichever comes: POST api.test/pay',
    );
    const once = [1, 2].map((n) => entry(400 + n, { body: { lat: 41.5, nonce: `n-${n}` } }));
    expect((await replayed(once)).notes).toHaveLength(2);
  });

  it('is one where it has the same values in another order, and more where its query has a pair twice', async () => {
    const at = (query: string) => ({ url: `${PAY}?${query}`, method: 'GET' });
    const same = [entry(401, at('a=1&b=2&_=17')), entry(200, at('b=2&_=18&a=1'))];
    const { ask, notes } = await replayed(same, 'fail');
    expect([ask(at('a=1&b=2')), ask(at('b=2&a=1')), ask(at('a=1&b=2'))]).toEqual([
      401,
      200,
      undefined,
    ]);
    expect(notes).toHaveLength(2);
    const [one, two] = [{ body: { a: 1, b: 2 } }, { body: { b: 2, a: 1 } }];
    const bodies = await replayed([entry(401, one), entry(200, two)], 'fail');
    expect([bodies.ask(two), bodies.ask(one), bodies.ask(two)]).toEqual([401, 200, undefined]);
    const twice = await replayed([entry(200, at('id=1')), entry(201, at('id=1&id=1'))], 'fail');
    expect(twice.notes.at(-1)).toMatch(
      /^no rule can tell these apart, .*: GET api\.test\/pay\?id=1$/,
    );
  });
});

describe('a recording with more answers than a capture has rules', () => {
  const ticker = Array.from({ length: 60 }, (_, i) => ({
    request: { method: 'GET', url: 'https://api.test/ticker' },
    response: { status: 200, content: { text: `{"price":${i}}`, mimeType: 'application/json' } },
  }));

  it('gives the request answered the most often its last answer alone, and says so', async () => {
    const { lines, notes, ask } = await replayed([...ticker, entry(401), entry(201)]);
    // the request answered twice keeps its turns
    expect(lines).toHaveLength(3);
    expect(times(3, ask)).toEqual([401, 201, 201]);
    expect(notes.join('\n')).toContain(
      'a rule gives one answer, the last, and these got others before it: GET api.test/ticker (request 0: 200;',
    );
  });

  it('is refused by the name of that request where each answer has to be given', async () => {
    await expect(replayed([...ticker, entry(201)], 'fail')).rejects.toThrow(
      /has 61 answers to give, 60 of them to GET api\.test\/ticker in turn, and a capture holds 50 rules/,
    );
  });
});
