import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { captures } from '../src/network-capture.js';
import { harFind } from '../src/network-har-find.js';
import { SHOP, shop } from './shop-har.js';

describe('a check of a HAR file', () => {
  const MISSED = 'no request not-in-this-file in ';

  it('fails where the file holds a request that must be absent, and names it', async () => {
    const r = await shop().network({ action: 'check', contains: 'checkout', absent: true });
    expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    // a file is there whole: all that fit are counted, and a few named
    expect(r.text).toContain('3 requests checkout came, where none may');
    expect(r.text).toContain('(id 7)');
    expect(r.text.split('\n').at(-1)).toBe(
      'hint: capture_network read with har and id gives it whole',
    );
    const any = await shop().network({ action: 'check', contains: 'api.shop.test', absent: true });
    expect(any.text).toMatch(
      /^CHECK_FAILED: \d+ requests .* came, where none may: .*; and \d+ more$/m,
    );
    expect(any.text.match(/\(id /g)).toHaveLength(5);
  });

  it.each([
    ['one that is not there', { contains: 'not-in-this-file', count: 1 }, MISSED],
    [
      'fewer than it holds',
      { contains: 'checkout', count: 2 },
      '3 requests checkout came, where only 2 may: ',
    ],
    ['more than it holds', { contains: 'checkout', count: 4 }, 'only 3 requests checkout in '],
    ['any, where none fits', { contains: 'not-in-this-file' }, MISSED],
    [
      'none, where it holds three',
      { contains: 'checkout', count: 0 },
      '3 requests checkout came, where none may: ',
    ],
  ])('fails on a count of %s', async (_, asked, said) => {
    const r = await shop().network({ action: 'check', ...asked });
    expect(r).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    expect(r.text).toContain(`CHECK_FAILED: ${said}`);
  });

  it('passes on what the file holds, by its ids, and waits for nothing', async () => {
    const { network } = shop();
    const began = Date.now();
    const three = await network({ action: 'check', contains: 'checkout', count: 3 });
    expect(three.error).toBe(false);
    expect(three.data.entries?.map((e) => [e.id, e.status])).toEqual([
      [7, 401],
      [8, 500],
      [9, 201],
    ]);
    const none = await network({ action: 'check', contains: 'not-in-this-file', absent: true });
    expect(none).toMatchObject({ error: false, data: { entries: [] } });
    const one = await network({ action: 'check', contains: 'checkout', status: '5xx' });
    expect(one.data.entries?.map((e) => e.id)).toEqual([8]);
    expect(Date.now() - began).toBeLessThan(2_000);
  });
});

describe('what does not go with a HAR file', () => {
  it.each([
    ['another action', { action: 'stop' }],
    ['a rule, which takes from', { action: 'mock' }],
    ['a check by id', { action: 'check', id: 8 }],
    ['absent and a count at once', { action: 'check', absent: true, count: 0 }],
    ['a count of a read', { action: 'read', count: 3 }],
    ['a value of a body with no request named', { action: 'read', path: 'code' }],
    ['two requests compared with none named', { action: 'read', diff: 8 }],
    ['a few by their ids and one by its own', { action: 'read', id: 8, ids: [7] }],
    ['a check of a few by their ids', { action: 'check', ids: [7] }],
  ])('is refused, as %s', async (_, args) => {
    const r = await shop().network(args);
    expect(r).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
  });

  it('refuses a folder given as the file, saying it could not be read and why, not that it is no HAR', async () => {
    const { dir, network } = shop();
    const folder = join(dir, 'folder.har');
    mkdirSync(folder);
    expect(await network({ action: 'read', har: folder })).toMatchObject({
      error: true,
      data: { code: 'INVALID_ARGUMENT' },
      text: expect.stringMatching(
        /^INVALID_ARGUMENT: \S*folder\.har could not be read: EISDIR/,
      ) as string,
    });
  });

  it('names what makes rules of a file, where a rule is asked of it', async () => {
    expect((await shop().network({ action: 'mock' })).text).toBe(
      'INVALID_ARGUMENT: har goes with read and check\nhint: from makes rules of a HAR file',
    );
  });
});

describe('one request of a HAR file by its id', () => {
  it.each([
    [0, 'https://api.shop.test/v1/bootstrap', 200],
    [8, 'https://api.shop.test/v1/checkout', 500],
  ])('gives request %i, and it alone', async (id, url, status) => {
    const { network } = shop();
    const r = await network({ action: 'read', id });
    expect(r.error).toBe(false);
    expect(r.data.entries).toMatchObject([{ id, url, status }]);
    expect(r.text).toMatch(new RegExp(`^${id} (GET|POST) ${url} ${status} `));
    expect(r.text.match(/https:/g)).toHaveLength(1);
    expect(r.text).toContain('\nresponse body (');
  });

  it.each([16, 51])('refuses %i, past its end', async (id) => {
    const { network, har } = shop();
    expect(await network({ action: 'read', id })).toMatchObject({
      error: true,
      data: { code: 'NOT_FOUND' },
      text: `NOT_FOUND: no request ${id}: ${har} has 16`,
    });
  });

  it('gives the ids a read of one takes in its list', async () => {
    const { network } = shop();
    const list = await network({ action: 'read', contains: 'checkout' });
    expect(list.data.entries?.map((e) => e.id)).toEqual([7, 8, 9]);
    expect(list.text).toMatch(/^8 POST https:\/\/api\.shop\.test\/v1\/checkout 500/m);
    const after = await network({ action: 'read', after: 8, contains: 'checkout' });
    expect(after.data.entries?.map((e) => e.id)).toEqual([9]);
  });
});

describe('what went wrong in a HAR file', () => {
  it('keeps a request that got no answer apart from one a server refused', async () => {
    const { network } = shop();
    const failed = await network({ action: 'read', status: 'failed' });
    expect(failed.data.entries).toMatchObject([
      { id: 10, status: 0, ms: 5000, error: 'The request timed out' },
    ]);
    const one = await network({ action: 'read', id: 10 });
    expect(one.text).toMatch(
      /^10 GET \S+\/v1\/delivery 5000 ms 0 B failed: The request timed out$/m,
    );
    const refused = await network({ action: 'read', status: '4xx' });
    expect(refused.data.entries?.map((e) => e.status)).toEqual([401, 429]);
    expect(refused.data.entries?.every((e) => e.error === undefined)).toBe(true);
  });

  it('is listed whole by status problem, with the errors a GraphQL answer holds, and failed names it where it finds none', async () => {
    const { network } = shop();
    const wrong = await network({ action: 'read', status: 'problem' });
    const all = await network({ action: 'read', limit: 200 });
    const refused = (all.data.entries ?? []).filter((e) => !!e.error || (e.status ?? 0) >= 400);
    const inside =
      wrong.text.match(/^\d+ POST \S+ 200 .*\[errors in its GraphQL answer\]$/gm) ?? [];
    expect(inside).toHaveLength(1);
    expect(wrong.data.entries).toHaveLength(refused.length + 1);
    expect(wrong.text).not.toContain('not looked in');
    const none = await network({ action: 'read', status: 'failed', contains: 'checkout' });
    expect(none.text).toContain(
      'failed means that no answer came: 2 requests got a 4xx, a 5xx or GraphQL errors, and status problem lists them',
    );
    // and a check of the file goes by the same rule
    const check = (more: object) => network({ action: 'check', status: 'problem', ...more });
    expect((await check({ count: refused.length + 1 })).error).toBe(false);
    expect((await check({ contains: '/graphql' })).text).toMatch(
      /^found: \d+ POST \S+graphql 200 /,
    );
  });

  it('says only that no answer came where the file gives no reason, and nothing of an empty answer', async () => {
    const one = (id: number, response: object | undefined, more: object = {}) => ({
      startedDateTime: `2026-01-01T00:00:0${id}.000Z`,
      time: 5,
      request: { method: 'GET', url: `https://a.test/${id}` },
      ...(response && { response }),
      ...more,
    });
    const { network } = shop(
      JSON.stringify({
        log: {
          entries: [
            one(0, { status: 0 }),
            one(1, undefined),
            one(2, { status: 204, content: { size: 0 } }),
            one(3, { status: 0, _error: 'net::ERR_ABORTED' }),
            one(4, { status: -1 }, { _error: `${'x'.repeat(400)}\nat line 2` }),
            one(5, { status: 0 }, { _error: 'no route to https://a.test/?token=abc123' }),
            one(6, { status: 500 }, { _error: '' }),
          ],
        },
      }),
    );
    const { data, text } = await network({ action: 'read', contains: 'a.test' });
    expect(data.entries?.map((e) => e.error?.slice(0, 30))).toEqual([
      'no answer came',
      'no answer came',
      undefined,
      'net::ERR_ABORTED',
      'x'.repeat(30),
      'no route to https://a.test/?to',
      undefined,
    ]);
    expect(data.entries?.[4]?.error).toHaveLength(200);
    expect(text).not.toContain('abc123');
    // read by its id, and named by a check that fails on it, it is hidden as the list hides it
    const read = await network({ action: 'read', id: 5 });
    expect(read.data.entries?.[0]?.error).toMatch(/^no route to https:\/\/a\.test\/\?token=/);
    expect(JSON.stringify(read)).not.toContain('abc123');
    for (const asked of [{ absent: true }, { status: '2xx' }]) {
      const r = await network({ action: 'check', contains: 'a.test/5', ...asked });
      expect(r.text, JSON.stringify(asked)).toContain('failed: no route to https://a.test/?token=');
      expect(JSON.stringify(r), JSON.stringify(asked)).not.toContain('abc123');
    }
  });

  it("marks a GraphQL answer's errors beside its 200, by its operation, and calls it no failure", async () => {
    const { network } = shop();
    const list = await network({ action: 'read' });
    expect(list.text).toMatch(/^ {2}5 POST \/graphql · GetCart 200 96 ms 29 B$/m);
    expect(list.text).toMatch(/^ {2}6 POST \/graphql · GetProfile 200/m);
    expect(list.text).toMatch(/^ {2}15 POST \/graphql · GetCart, GraphQL errors 200 96 ms 59 B$/m);
    expect(list.data.entries?.at(-1)).toMatchObject({ id: 15, status: 200 });
    expect(list.data.entries?.at(-1)?.error).toBeUndefined();
  });
});

describe('a HAR file that is not whole, or not of one session', () => {
  const at = (n: number) => `2026-01-01T00:00:${String(n).padStart(2, '0')}.000Z`;
  const one = (n: number, more: object = {}) => ({
    startedDateTime: at(n),
    time: 1,
    request: { method: 'GET', url: `https://a.test/${n}` },
    response: { status: 200, content: { size: 2, mimeType: 'application/json', text: '{}' } },
    ...more,
  });
  const har = (entries: object[]) => JSON.stringify({ log: { entries } });

  it('gives what can be read of a file cut short, says so, and lets none of it prove that nothing came', async () => {
    const { network, har: file } = shop(SHOP.slice(0, -100));
    const list = await network({ action: 'read' });
    expect(list.data.entries).toHaveLength(15);
    expect(list.data.note).toBe(
      '15 requests could be read, and the file ends before its list of requests does',
    );
    expect(list.text).toContain(list.data.note);
    for (const asked of [{ absent: true }, { count: 0 }, { count: 1 }]) {
      const contains = asked.count === 1 ? 'delivery' : 'not-in-this-file';
      const r = await network({ action: 'check', contains, ...asked });
      expect(r, JSON.stringify(asked)).toMatchObject({
        error: true,
        data: { code: 'CHECK_FAILED' },
      });
      expect(r.text).toContain('the file ends before its list of requests does');
      expect(r.text).toContain(`${asked.count === 1 ? 1 : 'none'} cannot be told of it`);
      expect(r.text.split('\n').at(-1)).toBe('hint: export the session again and check that file');
    }
    // one that is there is there, whatever the rest holds
    expect((await network({ action: 'check', contains: 'delivery' })).error).toBe(false);
    expect(await network({ action: 'read', id: 15 })).toMatchObject({
      error: true,
      data: { code: 'NOT_FOUND' },
      text: `NOT_FOUND: no request 15: ${file} has 15, and the file ends before its list of requests does`,
    });
  });

  it('says nothing of a whole file, an empty one too', async () => {
    expect((await shop().network({ action: 'read' })).data.note).toBeUndefined();
    const empty = shop(har([]));
    const none = await empty.network({ action: 'check', contains: 'a', absent: true });
    expect(none.error).toBe(false);
    // and one asked for is not there, with nothing nearer to name
    expect((await empty.network({ action: 'check', contains: 'a' })).text).toBe(
      `CHECK_FAILED: no request a in ${empty.har}: it holds none`,
    );
  });

  it('tells two sources that give one number from one request written twice', async () => {
    const twice = one(1, { _id: 7 });
    const { network } = shop(har([twice, one(2, { _id: 7 }), twice, one(3), one(3)]));
    const { data } = await network({ action: 'read', contains: 'a.test' });
    expect(data.entries?.map((e) => e.url)).toEqual([1, 2, 3, 3].map((n) => `https://a.test/${n}`));
  });

  it('reads letters and braces that fall across the parts a file is read in', async () => {
    // 64 kB a part: each shift puts another byte of the text on the border
    for (const shift of [0, 1, 2, 3]) {
      const body = `${'x'.repeat(65_536 - 260 + shift)}${'ğ{"\\😀}'.repeat(60)}`;
      const entry = one(1, {
        response: { status: 200, content: { size: 1, mimeType: 'text/plain', text: body } },
      });
      const { network, dir } = shop(har([entry, one(2)]));
      const save = join(dir, 'again.har');
      const r = await network({ action: 'read', contains: 'a.test', save });
      expect(r.data.entries).toHaveLength(2);
      const written = JSON.parse(readFileSync(save, 'utf8')) as {
        log: { entries: { response: { content: { text: string } } }[] };
      };
      expect(written.log.entries[0]?.response.content.text).toBe(body);
    }
  });

  it('is read whole beside a capture that began after it, but where it is that proxy’s export, which says what it leaves out', async () => {
    const { network, device } = shop(har([one(1), one(2), one(9)]));
    const since = Date.parse(at(5));
    captures.write(device.serial, { via: 'probe', since, handle: {} });
    expect((await network({ action: 'read' })).data.entries).toHaveLength(3);
    captures.write(device.serial, { via: 'proxy', since, proxy: '10.0.0.2:8888' });
    const r = await network({ action: 'read' });
    expect(r.data.entries?.map((e) => e.id)).toEqual([2]);
    expect(r.data.note).toBe(`2 from before ${at(5)}, when the capture began, left out`);
    const none = await network({ action: 'check', contains: '/1', absent: true });
    expect(none.text).toContain(r.data.note);
  });
});

describe('a socket of a HAR file', () => {
  const at = (time: number, type: string, data: string, opcode = 1) => ({
    type,
    time,
    opcode,
    data,
  });
  const socket = (over: object = {}) => ({
    startedDateTime: '2026-01-01T00:00:00.000Z',
    time: 900,
    request: { method: 'GET', url: 'wss://live.test/orders', bodySize: 0 },
    response: { status: 101, content: { size: 0 } },
    _webSocketMessages: [
      at(1_767_225_600.25, 'send', '{"op":"hello"}'),
      at(1_767_225_601.5, 'receive', '{"order":"failed","token":"s3cr3t-token"}'),
    ],
    ...over,
  });
  const file = (...entries: object[]) => shop(JSON.stringify({ log: { entries } }));

  it('is looked in by its messages, as one of a capture is', async () => {
    const { network } = file(socket());
    const none = await network({ action: 'check', has: 'order=failed', absent: true });
    expect(none).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    const found = await network({ action: 'read', has: 'failed' });
    expect(found.data.entries).toMatchObject([
      { id: 0, kind: 'ws', messages: { in: 1, out: 1, lastAt: '2026-01-01T00:00:01.500Z' } },
    ]);
    expect(found.text).toContain('[in its messages]');
    const one = await network({ action: 'read', id: 0 });
    expect(one.text).toContain('messages: the last 2 of 2 kept');
    expect(one.text).toContain('00:00:01.500 in text 41 B: {"order":"failed","token":"•••"}');
    expect(one.text).not.toContain('s3cr3t');
    // what is hidden of one finds nothing in a read, as of a body, and what it does not hold is not there
    expect((await network({ action: 'read', has: 's3cr3t' })).data.entries).toEqual([]);
    expect((await network({ action: 'check', has: 'refund', absent: true })).error).toBe(false);
  });

  it('is no proof that nothing came where a message is no text, was cut or was not kept', async () => {
    const said = async (over: object) =>
      (await file(socket(over)).network({ action: 'check', has: 'refund', absent: true })).text;
    const [first] = socket()._webSocketMessages;
    expect(await said({ _webSocketMessages: [first, at(2, 'receive', 'AAEC', 2)] })).toContain(
      '1 of its 2 messages is no text',
    );
    // an older file of appdyno's has nothing of a binary one but that it came
    expect(await said({ _webSocketMessages: [first, at(2, 'receive', '', 2)] })).toContain(
      '1 of its 2 messages is no text',
    );
    expect(await said({ _webSocketMessages: [{ ...first, _size: 70_000 }] })).toContain(
      '1 of its 1 messages were kept in part',
    );
    expect(await said({ _messageCount: { in: 300, out: 1 } })).toContain(
      '2 of its 301 messages were kept',
    );
    expect(await said({ _webSocketMessages: undefined })).toContain('its messages were not kept');
  });

  it('is searched by a window in its messages too', async () => {
    const { har } = file(socket());
    const clean = (text: string) => text;
    const found = await harFind(har, ['failed', 'nothing'], clean, () => true);
    expect(found?.inside).toEqual([{ 0: 'messages' }, {}]);
  });
});

describe('a form a HAR file gives by its fields alone', () => {
  it('is a body that is looked in', async () => {
    const { network } = shop(
      JSON.stringify({
        log: {
          entries: [
            {
              request: {
                method: 'POST',
                url: 'https://a.test/form',
                postData: {
                  mimeType: 'application/x-www-form-urlencoded',
                  params: [
                    { name: 'city', value: 'Van' },
                    { name: 'password', value: 's3cr3t' },
                  ],
                },
              },
              response: { status: 200, content: { size: 0 } },
            },
          ],
        },
      }),
    );
    const none = await network({ action: 'check', has: 'request: city=Van', absent: true });
    expect(none).toMatchObject({ error: true, data: { code: 'CHECK_FAILED' } });
    const one = await network({ action: 'read', id: 0 });
    expect(one.text).toContain('city=Van&password=•••');
  });
});
