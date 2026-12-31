import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOP, shop } from './shop-har.js';

/** One checkout was refused, one failed with a code and one was taken: 7, 8 and 9 of the shop's file. */
const CODE = 'CARD_DECLINED_DEMO';

const ids = (r: { data: { entries?: { id?: number }[] } }) => r.data.entries?.map((e) => e.id);

describe('a request of a HAR file found by what is in it', () => {
  it.each([
    ['a trace id in a header', 'trace-09', 'response headers'],
    ['a code in the answer', CODE, 'response body'],
    ['a code in another case', CODE.toLowerCase(), 'response body'],
    ['a value of the answer by its path', `code=${CODE}`, 'response body'],
    ['a value of what was sent by its path', 'attempt=2', 'request body'],
    ['a header by its name and value', 'x-fixture=fx-09', 'request headers'],
  ])('by %s alone, and says which part held it', async (_, has, part) => {
    const r = await shop().network({ action: 'read', has });
    expect(ids(r)).toEqual([8]);
    expect(r.text).toMatch(/^1 of 1 that match, of 16 from /);
    expect(r.text).toContain(
      `8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B [in its ${part}]`,
    );
  });

  it('by a word before it in one part alone', async () => {
    const { network } = shop();
    const found = async (has: string) => ids(await network({ action: 'read', has }));
    expect(await found('header: X-Request-Id=trace-09')).toEqual([8]);
    expect(await found('header: x-request-id: TRACE-09')).toEqual([8]);
    expect(await found('header: X-Request-Id=trace-0')).toEqual([]);
    expect(await found('request: trace-09')).toEqual([]);
    expect(await found('response: trace-09')).toEqual([]);
    expect(await found(`header: ${CODE}`)).toEqual([]);
    expect(await found(`response: code=${CODE}`)).toEqual([8]);
    expect(await found('request: cartId=42')).toEqual([7, 8, 9]);
    // named, the part is not said again on each line
    expect((await network({ action: 'read', has: 'header: trace-09' })).text).not.toContain('[in');
  });

  it('and not by a value it hides', async () => {
    const har = JSON.parse(SHOP) as {
      log: { entries: { request: { headers: { name: string; value: string }[] } }[] };
    };
    har.log.entries[8]?.request.headers.push({ name: 'Authorization', value: 'Bearer abc123xyz' });
    const { network } = shop(JSON.stringify(har));
    for (const has of ['abc123xyz', 'header: abc123xyz', 'header: Authorization=Bearer abc123xyz'])
      expect(ids(await network({ action: 'read', has })), has).toEqual([]);
    const one = await network({ action: 'read', id: 8 });
    expect(one.text).toContain('  Authorization: •••');
    expect(one.text).not.toContain('abc123xyz');
  });

  it('is checked by the same words, and a miss says where else they are', async () => {
    const { network } = shop();
    const check = (args: Record<string, unknown>) => network({ action: 'check', ...args });
    expect(ids(await check({ has: `response: code=${CODE}` }))).toEqual([8]);
    expect(ids(await check({ has: 'header: X-Request-Id=trace-09', count: 1 }))).toEqual([8]);
    expect(await check({ has: `response: ${CODE}`, absent: true })).toMatchObject({
      error: true,
      data: { code: 'CHECK_FAILED' },
    });
    // a check asks of what was sent, as a flow's step does, unless it is told where
    const body = await check({ contains: 'checkout', status: '500', has: CODE });
    expect(body.text).toContain(
      `its request body has no ${CODE}, and its response body has: response: ${CODE}`,
    );
    const header = await check({ contains: 'checkout', status: '500', has: 'trace-09' });
    expect(header.text).toContain(
      'its request body has no trace-09, and its response headers have: header: trace-09',
    );
    const value = await check({ has: 'header: X-Request-Id=trace-99', status: '500' });
    expect(value.text).toContain('its headers have X-Request-Id: trace-09');
  });
});

describe('one request of a HAR file', () => {
  it('is read whole, as one of a capture is', async () => {
    const { network } = shop();
    const r = await network({ action: 'read', id: 8 });
    expect(r.text.split('\n')).toEqual([
      '8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B',
      'dns 4 ms, connect 10 ms, tls 6 ms, wait 2347 ms, receive 4 ms, HTTP/2.0, as the file has them',
      'request headers:',
      '  Accept: application/json',
      '  X-Fixture: fx-09',
      '  Accept-Language: tr-TR',
      '  Content-Type: application/json',
      'request body (25 B):',
      '  | {"cartId":42,"attempt":2}',
      'response headers:',
      '  Content-Type: application/json',
      '  X-Request-Id: trace-09',
      'response body (75 B):',
      `  | {"code":"${CODE}","message":"Ödeme başarısız. Tekrar dene."}`,
    ]);
    expect(ids(r)).toEqual([8]);
  });

  it('gives a value, a shape and what differs from another, headers with it', async () => {
    const { network } = shop();
    const value = await network({ action: 'read', id: 8, path: 'code' });
    expect(value.text.split('\n').at(-1)).toBe(`response code: "${CODE}"`);
    const shape = await network({ action: 'read', id: 9, shape: true });
    expect(shape.text).toContain('response body shape: {orderId: string, amount: number}');
    const diff = await network({ action: 'read', id: 9, diff: 8 });
    expect(diff.text.split('\n').slice(1)).toEqual([
      '8 → 9: 7 differ',
      'status: 500 → 201',
      `response.code: "${CODE}" → none`,
      'response.message: "Ödeme başarısız. Tekrar dene." → none',
      'response.orderId: none → "test-42"',
      'response.amount: none → 380',
      'request.attempt: 2 → 3',
      'request header X-Fixture: fx-09 → fx-10',
      '1 header that always differs: X-Request-Id',
    ]);
    expect(await network({ action: 'read', id: 9, diff: 99 })).toMatchObject({
      error: true,
      data: { code: 'NOT_FOUND' },
    });
  });

  it('is saved with the few others asked for, and none of the rest', async () => {
    const { network, dir } = shop();
    const save = join(dir, 'three.har');
    const r = await network({ action: 'read', ids: [9, 7, 8], save });
    expect(ids(r)).toEqual([7, 8, 9]);
    expect(r.text).toContain('3 of 3 that match, of 16 from ');
    const written = JSON.parse(readFileSync(save, 'utf8')) as {
      log: { entries: { response: { status: number } }[] };
    };
    expect(written.log.entries.map((e) => e.response.status)).toEqual([401, 500, 201]);
    const gone = await network({ action: 'read', ids: [7, 40] });
    expect(gone).toMatchObject({ error: true, data: { code: 'NOT_FOUND' } });
    expect(gone.text).toContain('no request 40: ');
  });
});
