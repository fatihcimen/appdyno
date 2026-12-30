import { mkdtempSync, readFileSync, realpathSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mockRule } from '@appdyno/flows';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bodiesOf, rulesFromHar, type Made } from '../src/network-from.js';
import { ruleStep } from '../src/network-rules.js';
import { DEFAULT_POLICY, redactNetwork } from '../src/policy.js';
import { RuleBook } from '../src/proxy/rules.js';
import { shop } from './shop-har.js';

const asking = (operationName: string) =>
  JSON.stringify({ operationName, query: `query ${operationName} { me { id } }`, variables: {} });

describe('rules from a HAR with GraphQL in it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-graphql-'));
  const entry = (method: string, url: string, status: number, text?: string) => ({
    request: { method, url, ...(text !== undefined && { postData: { text } }) },
    response: { status, content: { size: 0 } },
  });
  const file = join(dir, 'shop.har');
  writeFileSync(
    file,
    JSON.stringify({
      log: {
        entries: [
          entry('POST', 'https://api.test/graphql', 500, asking('GetCart')),
          entry('POST', 'https://api.test/graphql', 200, '{"query":"{ me { id } }"}'),
          entry('POST', 'https://api.test/graphql', 200, asking('GetCart')),
          entry('POST', 'https://api.test/graphql', 201, asking('AddItem')),
          entry('GET', 'https://api.test/graphql?operationName=GetCart&extensions=x', 200),
          entry('GET', 'https://api.test/graphql?operationName=Me&extensions=x', 203),
        ],
      },
    }),
  );
  let made: Made;
  beforeAll(async () => {
    made = await rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, file, {}, (t) => t);
  });

  it('have a rule for each answer of an operation at one address, in turn, the named ones first', () => {
    expect(made.lines.map((l) => ruleStep(l).args)).toEqual([
      {
        request: 'api.test/graphql',
        method: 'POST',
        op: 'GetCart',
        status: 500,
        times: 1,
        turn: 1,
      },
      { request: 'api.test/graphql', method: 'POST', op: 'GetCart', status: 200, turn: 2 },
      { request: 'api.test/graphql', method: 'POST', op: 'AddItem', status: 201 },
      {
        request: 'api.test/graphql',
        method: 'GET',
        query: 'operationName=GetCart&extensions=x',
        status: 200,
      },
      {
        request: 'api.test/graphql',
        method: 'GET',
        query: 'operationName=Me&extensions=x',
        status: 203,
      },
      { request: 'api.test/graphql', method: 'POST', status: 200 },
    ]);
    expect(made.notes[0]).toMatch(/^6 rules from /);
  });

  it('replay two operations sent to one address apart', () => {
    const book = new RuleBook(
      made.lines.map((l) => mockRule(ruleStep(l))),
      new Map(),
    );
    const url = new URL('https://api.test/graphql');
    const taken = (body: string) =>
      book.take({ method: 'POST', url, header: () => undefined, body })?.status;
    expect(taken(asking('AddItem'))).toBe(201);
    // it failed, and then worked
    expect(taken(asking('GetCart'))).toBe(500);
    expect(taken(asking('GetCart'))).toBe(200);
    expect(taken(asking('GetCart'))).toBe(200);
    // one that names no operation is answered as the one that named none was
    expect(taken('{"query":"{ me { id } }"}')).toBe(200);
    expect(
      book.take({
        method: 'GET',
        url: new URL('https://api.test/graphql?extensions=x&operationName=Me'),
        header: () => undefined,
      })?.status,
    ).toBe(203);
  });
});

describe('rules from a HAR of requests one address answered apart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-apart-'));
  const file = join(dir, 'search.har');
  const at = (body: object) => JSON.stringify({ ...body, sentAt: new Date().toISOString() });
  const entry = (method: string, url: string, status: number, text?: string) => ({
    request: { method, url, ...(text !== undefined && { postData: { text } }) },
    response: { status, content: { size: 0 } },
  });
  writeFileSync(
    file,
    JSON.stringify({
      log: {
        entries: [
          entry('POST', 'https://api.test/v1/search', 200, at({ q: 'tea' })),
          entry('POST', 'https://api.test/v1/search', 201, at({ q: 'coffee' })),
          entry('GET', `https://api.test/v1/users/${encodeURIComponent('•••')}/cart`, 202),
        ],
      },
    }),
  );
  let made: Made;
  let book: RuleBook;
  beforeAll(async () => {
    made = await rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, file, {}, (t) => t);
    book = new RuleBook(
      made.lines.map((l) => mockRule(ruleStep(l))),
      new Map(),
    );
  });
  const taken = (method: string, url: string, body?: string) =>
    book.take({ method, url: new URL(url), header: () => undefined, body })?.status;

  it('answer each body as it was answered, one never sent as the last was, and any value of a hidden part', () => {
    expect(made.lines.map((l) => ruleStep(l).args)).toEqual([
      { request: 'api.test/v1/search', method: 'POST', has: ['q=tea'], status: 200 },
      { request: 'api.test/v1/search', method: 'POST', status: 201 },
      { request: 'api.test/v1/users/*/cart', method: 'GET', status: 202 },
    ]);
    // the time it was sent at is no part of a rule: a replay sends another
    expect(taken('POST', 'https://api.test/v1/search', at({ q: 'tea' }))).toBe(200);
    expect(taken('POST', 'https://api.test/v1/search', at({ q: 'coffee' }))).toBe(201);
    expect(taken('POST', 'https://api.test/v1/search', at({ q: 'milk' }))).toBe(201);
    expect(taken('GET', 'https://api.test/v1/users/42/cart')).toBe(202);
    // what was never asked has no rule, which `unmatched=fail` fails
    expect(taken('GET', 'https://api.test/v1/other')).toBeUndefined();
    // and it is said, as a body the recording never saw gets an answer another one got
    expect(made.notes).toContain(
      'a body the file does not have is answered as the last one was: POST api.test/v1/search (201); with unmatched=fail it is answered by no rule',
    );
  });
});

/** The status the rules of some answers give a request, `undefined` where none takes it. */
async function replaying(entries: object[], unmatched?: 'fail') {
  const one = shop(JSON.stringify({ log: { entries } }));
  // the bodies go to a folder of the one the run started in
  vi.spyOn(process, 'cwd').mockReturnValue(realpathSync(one.dir));
  const policy = { ...DEFAULT_POLICY, writeDirs: [one.dir] };
  const { lines, notes } = await rulesFromHar(policy, one.har, {}, (t) => t, unmatched);
  const book = new RuleBook(
    lines.map((l) => mockRule(ruleStep(l))),
    new Map(),
  );
  const take = (method: string, body?: object) =>
    book.take({
      method,
      url: new URL('https://api.shop.test/v1/checkout'),
      header: () => undefined,
      body: body && JSON.stringify(body),
    })?.status;
  return { take, notes };
}
const answered = (method: string, status: number, body?: object, answer?: object) => ({
  request: {
    method,
    url: 'https://api.shop.test/v1/checkout',
    ...(body && { postData: { text: JSON.stringify(body) } }),
  },
  response: { status, content: { size: 0, ...(answer && { text: JSON.stringify(answer) }) } },
});

describe('a rule of a recorded answer', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('takes its own method alone, whichever was recorded first', async () => {
    for (const entries of [
      [answered('GET', 200), answered('POST', 201)],
      [answered('POST', 201), answered('GET', 200)],
    ]) {
      const { take } = await replaying(entries);
      expect([take('GET'), take('POST'), take('PUT'), take('HEAD')]).toEqual([
        200,
        201,
        undefined,
        undefined,
      ]);
    }
  });

  it('gives a body never recorded no answer where what no rule takes fails', async () => {
    const tries = [
      answered('POST', 401, { attempt: 1 }),
      answered('POST', 500, { attempt: 2 }),
      answered('POST', 201, { attempt: 3 }),
    ];
    const { take, notes } = await replaying(tries, 'fail');
    expect([1, 2, 3, 4].map((attempt) => take('POST', { attempt }))).toEqual([
      401,
      500,
      201,
      undefined,
    ]);
    expect(take('POST')).toBeUndefined();
    expect(notes).toHaveLength(1);
    // the one that holds nothing of its own is asked last, by what it does hold
    const first = await replaying(
      [
        answered('POST', 401, { cart: 42 }),
        answered('POST', 500, { cart: 42, attempt: 2 }),
        answered('POST', 201, { cart: 42, attempt: 3 }),
      ],
      'fail',
    );
    expect(first.take('POST', { cart: 42 })).toBe(401);
    expect(first.take('POST', { cart: 42, attempt: 2 })).toBe(500);
    expect(first.take('POST', { cart: 42, attempt: 3 })).toBe(201);
    expect(first.take('POST', { cart: 43 })).toBeUndefined();
  });

  it('takes any body where the bodies recorded made no difference to the answer', async () => {
    const seen = (event: string, n: number) =>
      answered('POST', 202, { event }, { ok: true, requestId: `r-${n}` });
    const { take } = await replaying([seen('open', 1), seen('tap', 2)], 'fail');
    expect(take('POST', { event: 'close' })).toBe(202);
    const one = await replaying([answered('POST', 201, { attempt: 1 })], 'fail');
    expect(one.take('POST', { attempt: 2 })).toBe(201);
  });
});

describe('rules from a HAR whose requests were answered more than once', () => {
  const { dir, har } = shop();
  // the bodies go to a folder of the one the run started in
  beforeEach(() => void vi.spyOn(process, 'cwd').mockReturnValue(realpathSync(dir)));
  afterEach(() => void vi.restoreAllMocks());
  const made = (asked = {}) =>
    rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, har, asked, (t) => t);

  it('answer each body as it was answered, and one never sent as the only one nothing tells apart', async () => {
    const { lines, notes } = await made({ contains: 'checkout' });
    const book = new RuleBook(
      lines.map((l) => mockRule(ruleStep(l))),
      new Map(),
    );
    const url = new URL('https://api.shop.test/v1/checkout');
    const pay = (body: object) =>
      book.take({ method: 'POST', url, header: () => undefined, body: JSON.stringify(body) })
        ?.status;
    expect(pay({ cartId: 42 })).toBe(401);
    expect(pay({ cartId: 42, attempt: 2 })).toBe(500);
    expect(pay({ cartId: 42, attempt: 3 })).toBe(201);
    // a fourth try was never answered: it is given no success another body got
    expect(pay({ cartId: 42, attempt: 4 })).toBe(401);
    expect(notes).toHaveLength(1);
  });

  it('say so of one query, of one GraphQL operation, and of a request no answer came to', async () => {
    const { notes } = await made();
    expect(notes.join('\n')).toContain("answered in the file's order, the last from there on: ");
    expect(notes.join('\n')).not.toContain('/v1/checkout');
    expect(notes.join('\n')).toContain(
      'GET api.shop.test/v1/cart?market=34 (request 2: 200; last, request 4: 200)',
    );
    expect(notes.join('\n')).toContain(
      'POST api.shop.test/graphql GetCart (request 5: 200; last, request 15: 200)',
    );
    expect(notes).toContain('1 request got no answer and has no rule');
  });

  it('say nothing where each was answered alike, but for a time or an id of the answer', async () => {
    const answer = (n: number) => ({
      request: { method: 'GET', url: 'https://a.test/poll' },
      response: {
        status: 200,
        content: { text: JSON.stringify({ state: 'on', requestId: `r-${n}`, at: 1765530000 + n }) },
      },
    });
    const same = shop(JSON.stringify({ log: { entries: [answer(1), answer(2), answer(3)] } }));
    const policy = { ...DEFAULT_POLICY, writeDirs: [same.dir] };
    expect((await rulesFromHar(policy, same.har, {}, (t) => t)).notes).toHaveLength(1);
  });

  it.each([
    // a link's code is hidden in what is said of it, whether or not the rule keeps it as a key
    ["a link's code", 'code=s3cr3t1x', /GET api\.test\/pay(\?code=•••)? /],
    ['a token by its name', 'token=s3cr3t-x', /GET api\.test\/pay /],
  ])('name one answered in turn with %s hidden', async (_, query, request) => {
    const pay = (status: number) => ({
      request: { method: 'GET', url: `https://api.test/pay?${query}` },
      response: { status, content: { size: 0 } },
    });
    const one = shop(JSON.stringify({ log: { entries: [pay(401), pay(201)] } }));
    const policy = { ...DEFAULT_POLICY, writeDirs: [one.dir] };
    const { notes } = await rulesFromHar(policy, one.har, {}, (t) => redactNetwork(policy, t));
    const said = notes.find((n) => n.startsWith("answered in the file's order"));
    expect(said).toMatch(request);
    expect(said).toMatch(/\(request 0: 401; last, request 1: 201\)$/);
    expect(notes.join('\n')).not.toContain('s3cr3t');
  });
});

describe('rules from a HAR another tool saved, its values unhidden', () => {
  it('are found by an address copied from an answer, as by one as it was sent', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-masked-')));
    const file = join(dir, 'other.har');
    const url = (path: string) => `https://api.test/${path}?token=s3cr3t-9f8e7d6c5b4a&page=1`;
    const entries = ['orders', 'cart'].map((path) => ({
      request: { method: 'GET', url: url(path) },
      response: { status: 200, content: { size: 0 } },
    }));
    writeFileSync(file, JSON.stringify({ log: { entries } }));
    const clean = (t: string) => redactNetwork(DEFAULT_POLICY, t);
    const made = (contains: string) =>
      rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, file, { contains }, clean);
    const shown = clean(url('orders')).replace('https://', '');
    expect(shown).toContain('•••');
    expect((await made(shown)).lines).toHaveLength(1);
    expect((await made('orders?token=s3cr3t')).lines).toHaveLength(1);
    await expect(made(shown.replace('orders', 'refunds'))).rejects.toThrow('that fits');
  });
});

describe('rules from a HAR past what is read whole', () => {
  it('are refused once the file is waited for, with none of it read', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-long-'));
    const file = join(dir, 'session.har');
    writeFileSync(file, '');
    // as long as a proxy's session, with nothing of it written
    truncateSync(file, 65 * 1024 * 1024);
    const made = rulesFromHar({ ...DEFAULT_POLICY, writeDirs: [dir] }, file, {}, (t) => t);
    await expect(made).rejects.toThrow(/session\.har is over 64 MB: save the part to replay$/);
  });
});

describe("the folder of a HAR's bodies", () => {
  it('is its path from where the run started, and a long one its end and a hash of it whole, so two never share one', () => {
    const deep = join(tmpdir(), 'appdyno-bodies', 'a'.repeat(70));
    const one = bodiesOf(join(deep, 'one', 'smoke.har'));
    expect(one).toMatch(/^appdyno-network[\\/][\w.-]*a-one-smoke-[0-9a-f]{8}$/);
    expect(bodiesOf(join(deep, 'two', 'smoke.har'))).not.toBe(one);
    expect(bodiesOf(join(process.cwd(), 'flows', 'checkout.har'))).toBe(
      join('appdyno-network', 'flows-checkout'),
    );
    expect(bodiesOf(join(process.cwd(), 'appdyno-network', 'smoke.har'))).toBe(
      join('appdyno-network', 'smoke'),
    );
  });
});

describe('rules from a HAR whose answers it does not hold whole', () => {
  afterEach(() => vi.restoreAllMocks());

  it('say how many are given in part, and how many with no body', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-part-')));
    // the bodies of its rules go to a folder where the run started
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    const file = join(dir, 'part.har');
    const of = (path: string, content: object) => ({
      request: { method: 'GET', url: `https://api.test/${path}` },
      response: { status: 200, content: { mimeType: 'application/json', ...content } },
    });
    const text = '{"items":[1,2';
    const entries = [
      of('cut', { size: 900, text }),
      of('left', { size: 900 }),
      of('unread', { size: -1 }),
      of('whole', { size: 2, text: '{}' }),
      of('empty', { size: 0 }),
    ];
    writeFileSync(file, JSON.stringify({ log: { entries } }));
    const policy = { ...DEFAULT_POLICY, writeDirs: [dir] };
    const { notes } = await rulesFromHar(policy, file, {}, (t) => t);
    expect(notes.slice(1)).toEqual([
      'the file holds only a part of what these were answered, given as it is: GET api.test/cut',
      'the file does not hold what these were answered, given with no body: GET api.test/left; GET api.test/unread',
    ]);
    const whole = await rulesFromHar(policy, file, { contains: 'whole' }, (t) => t);
    expect(whole.notes).toHaveLength(1);
  });

  it('say so of one that broke on its way, as far as it came', async () => {
    const reset = { _error: 'connection reset' };
    const { give, notes } = await madeOf([
      asked({ url: 'https://api.test/some' }, '{"items":[1,', {}, reset),
      asked({ url: 'https://api.test/none' }, '', {}, reset),
      asked({ url: 'https://api.test/no-body' }, '', { status: 204 }, reset),
    ]);
    expect(give(['GET', 'https://api.test/some'])).toBe('200 {"items":[1,');
    expect(notes).toEqual([
      'the file holds only a part of what these were answered, given as it is: GET api.test/some',
      'the file does not hold what these were answered, given with no body: GET api.test/none',
    ]);
  });
});

type Ask = [method: string, url: string, body?: string];
const PAY = 'https://api.test/pay';
const JSON_TYPE = 'application/json';
/** A request of a HAR and its answer, whole, but for what `request`, `response` and `more` change. */
const asked = (request: object, answer: string, response: object = {}, more: object = {}) => ({
  startedDateTime: '2026-12-01T12:00:00.000Z',
  time: 10,
  request: { method: 'GET', url: PAY, ...request },
  response: {
    status: 200,
    content: { size: Buffer.byteLength(answer), mimeType: JSON_TYPE, text: answer },
    ...response,
  },
  ...more,
});
/** The rules of a HAR, what is said of them, and what they give each request, one after the other. */
async function madeOf(har: string | object[], unmatched?: 'fail') {
  const text = typeof har === 'string' ? har : JSON.stringify({ log: { entries: har } });
  const one = shop(text);
  vi.spyOn(process, 'cwd').mockReturnValue(realpathSync(one.dir));
  const policy = { ...DEFAULT_POLICY, writeDirs: [one.dir] };
  const clean = (t: string) => redactNetwork(policy, t);
  const { lines, notes } = await rulesFromHar(policy, one.har, {}, clean, unmatched);
  const rules = lines.map((l) => mockRule(ruleStep(l)));
  const book = new RuleBook(rules, new Map());
  const give = ([method, url, body]: Ask) => {
    const rule = book.take({ method, url: new URL(url), header: () => undefined, body });
    const file = rule?.bodyFile;
    return rule && `${rule.status ?? ''} ${file ? readFileSync(file, 'utf8') : ''}`.trim();
  };
  return { rules, notes: notes.slice(1), give };
}

describe('rules from a HAR as a read lists its requests', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('count one the file has twice once, and name each by the place a read gives it', async () => {
    const tries = [
      asked({}, 'no', { status: 401 }, { _id: 1 }),
      asked({}, 'yes', { status: 201 }, { _id: 2 }),
    ];
    const { give, notes } = await madeOf([...tries, ...tries], 'fail');
    const [first, second, third] = [give(['GET', PAY]), give(['GET', PAY]), give(['GET', PAY])];
    expect([first, second, third]).toEqual(['401 no', '201 yes', undefined]);
    expect(notes).toEqual([
      "answered in the file's order, each once: GET api.test/pay (request 0: 401; last, request 1: 201)",
    ]);
  });

  it('are made of a file that begins with a byte order mark', async () => {
    const text = JSON.stringify({ log: { entries: [asked({}, 'yes')] } });
    expect((await madeOf(`\ufeff${text}`)).give(['GET', PAY])).toBe('200 yes');
  });

  it('are none of a file whose list of requests is not whole', async () => {
    const text = JSON.stringify({ log: { entries: [asked({}, 'a'), asked({}, 'b')] } });
    await expect(madeOf(text.slice(0, -20))).rejects.toThrow(
      /^not all requests of \S+ can be read: the file ends before its list of requests does$/,
    );
    await expect(madeOf('{"log":{}}')).rejects.toThrow(/ is no HAR: it has no log\.entries$/);
  });

  it('are made beside one whose address does not parse, which is said to have none', async () => {
    const { give, notes } = await madeOf([
      asked({ url: 'https://api.test:99999/x' }, 'a'),
      asked({}, 'yes'),
    ]);
    expect(give(['GET', PAY])).toBe('200 yes');
    expect(notes).toEqual(['1 request has an address that cannot be read and has no rule']);
  });
});

describe('a rule of a HAR by the address its request had', () => {
  afterEach(() => void vi.restoreAllMocks());
  const at = (url: string, answer: string) => asked({ url }, answer);
  const page = (path: string): Ask => ['GET', `https://api.test/${path}`];

  it('takes a method whatever its letters, two of them for one request answered in turn', async () => {
    const small = asked({ method: 'get' }, 'no', { status: 401 });
    const { give } = await madeOf([small, asked({}, 'yes')], 'fail');
    expect([give(['GET', PAY]), give(['GET', PAY])]).toEqual(['401 no', '200 yes']);
  });

  it("takes an IPv6 host, its port with it, and another host's request not", async () => {
    const { give } = await madeOf([at('http://[::1]:8080/x', 'six'), at('http://[::2]/x', 'two')]);
    expect(give(['GET', 'http://[::1]:8080/x'])).toBe('200 six');
    expect(give(['GET', 'http://[::1]:8081/x'])).toBeUndefined();
    expect(give(['GET', 'http://[::2]/x'])).toBe('200 two');
  });

  it('reads a star of its path as a star, and a hidden part beside it as any', async () => {
    const hidden = encodeURIComponent('•••');
    const { give } = await madeOf(
      [at('https://api.test/a*', 'star'), at(`https://api.test/${hidden}/b*.c`, 'part')],
      'fail',
    );
    expect(give(page('a*'))).toBe('200 star');
    expect(give(page('ab'))).toBeUndefined();
    expect(give(page('42/b*.c'))).toBe('200 part');
    expect(give(page('42/bc.c'))).toBeUndefined();
  });

  it('comes before one with no port, and one of a whole path before one with a hidden part', async () => {
    const hidden = encodeURIComponent('•••');
    const { give } = await madeOf(
      [
        at('https://api.test/users/me', 'main'),
        at('https://api.test:8443/users/me', 'admin'),
        at(`https://api.test/carts/${hidden}`, 'any'),
        at('https://api.test/carts/last', 'last'),
      ],
      'fail',
    );
    expect(give(['GET', 'https://api.test:8443/users/me'])).toBe('200 admin');
    expect(give(page('users/me'))).toBe('200 main');
    expect(give(page('carts/last'))).toBe('200 last');
    expect(give(page('carts/42'))).toBe('200 any');
  });
});

describe('an answer as a rule of a HAR gives it again', () => {
  afterEach(() => void vi.restoreAllMocks());
  const base64 = (mimeType: string, bytes: Buffer) => ({
    content: { size: bytes.length, mimeType, encoding: 'base64', text: bytes.toString('base64') },
  });

  it('is its text where the file has that in base64, and none where the bytes are no text', async () => {
    const { give, notes } = await madeOf([
      asked({}, '', base64(JSON_TYPE, Buffer.from('{"a":"ö"}'))),
      asked({ url: 'https://api.test/logo' }, '', base64(JSON_TYPE, Buffer.from([0x89, 0x50]))),
      asked({ url: 'https://api.test/plain' }, '', {
        content: { size: 2, mimeType: JSON_TYPE, encoding: '', text: '{}' },
      }),
    ]);
    expect(give(['GET', PAY])).toBe('200 {"a":"ö"}');
    expect(give(['GET', 'https://api.test/logo'])).toBe('200');
    expect(give(['GET', 'https://api.test/plain'])).toBe('200 {}');
    expect(notes).toEqual(['1 bodies are no text: those rules answer with none']);
  });

  it('names the charset its file is written in, whatever the one it came in', async () => {
    const typed = async (mimeType: string) => {
      const { rules } = await madeOf([
        asked({}, '', { content: { size: 6, mimeType, text: 'Ödeme' } }),
      ]);
      return rules[0]?.headers?.['Content-Type'];
    };
    expect(await typed('text/html; charset=windows-1254')).toBe('text/html; charset=utf-8');
    expect(await typed('text/xml;charset="iso-8859-9"; a=b')).toBe('text/xml;charset=utf-8; a=b');
    expect(await typed('text/html; charset=UTF-8')).toBe('text/html; charset=UTF-8');
    expect(await typed('text/html')).toBe('text/html');
  });

  it('says where a redirect leads, and which part of a file it is', async () => {
    const headers = (name: string, value: string) => ({ headers: [{ name, value }] });
    const { rules } = await madeOf([
      asked({}, '', { status: 302, ...headers('location', '/v2/pay?token=s3cr3t-9f8e7d') }),
      asked({ url: 'https://api.test/film' }, 'abc', {
        status: 206,
        ...headers('Content-Range', 'bytes 0-2/10'),
      }),
      asked({ url: 'https://api.test/moved' }, '', {
        status: 301,
        redirectURL: 'https://api.test/new',
      }),
      asked({ url: 'https://api.test/made' }, 'x', { status: 201, ...headers('Location', '/1') }),
    ]);
    expect(rules.map((r) => ({ ...r.headers, 'Content-Type': undefined }))).toEqual([
      { Location: '/v2/pay?token=•••' },
      { 'Content-Range': 'bytes 0-2/10' },
      { Location: 'https://api.test/new' },
      {},
    ]);
  });

  it('is one of two in turn where a request was sent on to two places', async () => {
    const to = (path: string) => ({
      status: 302,
      headers: [{ name: 'Location', value: `https://api.test/${path}` }],
    });
    const { rules, notes } = await madeOf([asked({}, '', to('a')), asked({}, '', to('b'))], 'fail');
    expect(rules.map((r) => [r.headers?.Location, r.times])).toEqual([
      ['https://api.test/a', 1],
      ['https://api.test/b', 1],
    ]);
    expect(notes).toHaveLength(1);
    // a word that is new each time is no other place
    const again = [asked({}, '', to('a?nonce=x1')), asked({}, '', to('a?nonce=y2'))];
    expect((await madeOf(again, 'fail')).rules).toHaveLength(1);
  });
});

describe('a rule of a HAR by the body its request had', () => {
  afterEach(() => void vi.restoreAllMocks());
  const post = (text: string, answer: string) =>
    asked({ method: 'POST', postData: { mimeType: JSON_TYPE, text } }, answer);
  const pay = (body: string): Ask => ['POST', PAY, body];

  it('tells two ids of 19 digits apart, each by its own', async () => {
    const [a, b] = ['{"id":1234567890123456789}', '{"id":1234567890123456790}'];
    const { give } = await madeOf([post(a, 'first'), post(b, 'second')], 'fail');
    expect([give(pay(b)), give(pay(a))]).toEqual(['200 second', '200 first']);
    expect(give(pay('{"id":1234567890123456788}'))).toBeUndefined();
    // nor are two answers one that differ in such an id
    const { rules } = await madeOf([asked({}, a), asked({}, b)], 'fail');
    expect(rules).toHaveLength(2);
  });

  it('reads the fields of a form the file gives alone, those that are sent as they are written', async () => {
    const form = (answer: string, fields: object, mimeType = 'application/x-www-form-urlencoded') =>
      asked(
        {
          method: 'POST',
          postData: {
            mimeType,
            params: Object.entries(fields).map(([name, value]) => ({ name, value: String(value) })),
          },
        },
        answer,
      );
    const said = { q: 'tea', note: 'one cup' };
    const { give } = await madeOf([form('a', said), form('b', { ...said, q: 'milk' })], 'fail');
    expect(give(pay('q=milk&note=one+cup'))).toBe('200 b');
    expect(give(pay('q=tea&note=one%20cup'))).toBe('200 a');
    // what is written in more than one way, or sent in parts, is asked for by no rule, and said
    const parts = 'multipart/form-data';
    for (const two of [
      [form('a', { q: 'one cup' }), form('b', { q: 'two cups' })],
      [form('a', { q: 'tea' }, parts), form('b', { q: 'milk' }, parts)],
    ])
      expect((await madeOf(two)).notes.at(-1)).toMatch(
        /^no rule can tell these apart, .*: POST api/,
      );
  });

  it('gives each of several bodies answered alike its answer, though others hold their values', async () => {
    const both = '{"q":"tea","page":1}';
    const alike = ['{"page":1}', '{"q":"tea"}', '{"page":1,"q":"tea"}'].map((b) => post(b, 'one'));
    const { give } = await madeOf([post('{"q":"tea","page":1,"id":7}', 'both'), ...alike], 'fail');
    expect(give(pay('{"page":1}'))).toBe('200 one');
    expect(give(pay('{"q":"tea"}'))).toBe('200 one');
    expect(give(pay(both))).toBe('200 one');
    expect(give(pay('{"q":"tea","page":1,"id":7}'))).toBe('200 both');
    expect(give(pay('{"q":"milk"}'))).toBeUndefined();
  });

  it('gives one answered otherwise before its turns, where the others were answered as it was last', async () => {
    const [tea, one] = ['{"q":"tea"}', '{"q":"tea","id":1}'];
    const { give } = await madeOf([post(tea, 'no'), post(one, 'yes'), post(tea, 'yes')], 'fail');
    expect([give(pay(tea)), give(pay(one)), give(pay(tea))]).toEqual([
      '200 no',
      '200 yes',
      '200 yes',
    ]);
  });
});
