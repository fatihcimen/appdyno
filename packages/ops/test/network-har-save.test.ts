import { existsSync, linkSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { captures } from '../src/network-capture.js';
import { SHOP, shop } from './shop-har.js';

type Har = { log: { entries: Record<string, unknown>[] } };
const entriesOf = (path: string) => (JSON.parse(readFileSync(path, 'utf8')) as Har).log.entries;

describe('a HAR file saved as another', () => {
  const shopEntries = (JSON.parse(SHOP) as Har).log.entries;

  it('holds each request as the first has it: its time, query, headers, bodies, types, phases and error', async () => {
    const { network, dir, har } = shop();
    const save = join(dir, 'copy.har');
    const r = await network({ action: 'read', save });
    expect(r.error).toBe(false);
    expect(r.data.saved).toBe(
      `saved 16 requests as HAR 1.2 in ${save}; it holds 13 response bodies: keep it out of git`,
    );
    expect(entriesOf(save)).toEqual(shopEntries);
    expect(readFileSync(har, 'utf8')).toBe(SHOP);
  });

  it('holds only what was asked for, by a filter or by one id', async () => {
    const { network, dir } = shop();
    const some = join(dir, 'checkout.har');
    await network({ action: 'read', contains: 'checkout', save: some });
    expect(entriesOf(some)).toEqual(shopEntries.slice(7, 10));
    const one = join(dir, 'one.har');
    const r = await network({ action: 'read', id: 8, save: one });
    expect(r.data.saved).toContain(`saved 1 request as HAR 1.2 in ${one}`);
    expect(r.data.entries?.map((e) => e.id)).toEqual([8]);
    expect(entriesOf(one)).toEqual(shopEntries.slice(8, 9));
  });

  it('is refused onto the file it reads, whatever names it, and onto another without overwrite', async () => {
    const { network, dir, har } = shop();
    const link = join(dir, 'link.har');
    symlinkSync(har, link);
    const hard = join(dir, 'hard.har');
    linkSync(har, hard);
    for (const save of [har, har.replace(/\.har$/, ''), link, hard]) {
      const r = await network({ action: 'read', save, overwrite: true });
      expect(r, save).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
      expect(r.text, save).toMatch(
        / is the file being read: a save never writes over it\nhint: give save another name$/,
      );
    }
    const other = join(dir, 'other.har');
    writeFileSync(other, 'mine');
    expect(await network({ action: 'read', id: 8, save: other })).toMatchObject({
      error: true,
      text: `INVALID_ARGUMENT: ${other} exists: overwrite true replaces it`,
    });
    expect(readFileSync(other, 'utf8')).toBe('mine');
    expect(readFileSync(har, 'utf8')).toBe(SHOP);
  });

  it('keeps a header given twice, a form by its fields and a socket by its texts, each hidden where it must be', async () => {
    const one = {
      startedDateTime: '2026-01-01T00:00:00.000+03:00',
      time: 3,
      request: {
        method: 'POST',
        url: 'https://a.test/form',
        postData: {
          mimeType: 'multipart/form-data',
          params: [
            { name: 'password', value: 's3cr3t' },
            { name: 'city', value: 'Iğdır' },
            { name: 'user[password]', value: 'my s3cr3t\nphrase&a=b' },
            { name: 'note', value: 'a & b\nc=d' },
          ],
        },
      },
      response: {
        status: 200,
        headers: [
          { name: 'Via', value: 'one' },
          { name: 'Via', value: 'two' },
        ],
      },
      _webSocketMessages: [
        { type: 'send', time: 1, opcode: 1, data: '{"password":"s3cr3t","n":1}' },
        { type: 'receive', time: 2, opcode: 2, data: 's3cr3t' },
      ],
    };
    const { network, dir } = shop(JSON.stringify({ log: { entries: [one] } }));
    const save = join(dir, 'form.har');
    expect((await network({ action: 'read', save })).error).toBe(false);
    expect(entriesOf(save)).toMatchObject([
      {
        startedDateTime: one.startedDateTime,
        request: {
          postData: {
            params: [
              { name: 'password', value: '•••' },
              { name: 'city', value: 'Iğdır' },
              { name: 'user[password]', value: '•••' },
              { name: 'note', value: 'a & b\nc=d' },
            ],
          },
        },
        response: { headers: one.response.headers },
        _webSocketMessages: [
          { type: 'send', opcode: 1, data: '{"password":"•••","n":1}' },
          { type: 'receive', opcode: 2, data: '' },
        ],
      },
    ]);
  });

  it('hides what names a credential in every part of it, and keeps what was hidden so', async () => {
    const text = JSON.stringify({
      log: {
        entries: [
          {
            startedDateTime: '2026-01-01T00:00:00.000Z',
            time: 12.4,
            request: {
              method: 'POST',
              url: 'https://a.test/pay?token=s3cr3t-a&n=1',
              headers: [
                { name: 'Authorization', value: 'Bearer s3cr3t-b' },
                { name: 'Cookie', value: 'sid=s3cr3t-c' },
              ],
              cookies: [{ name: 'sid', value: 's3cr3t-c' }],
              queryString: [
                { name: 'token', value: 's3cr3t-a' },
                { name: 'n', value: '1' },
              ],
              postData: {
                mimeType: 'application/x-www-form-urlencoded',
                params: [{ name: 'password', value: 's3cr3t-d' }],
                text: 'password=s3cr3t-d&n=1',
              },
            },
            response: {
              status: 302,
              statusText: 'Found',
              headers: [{ name: 'Set-Cookie', value: 'sid=s3cr3t-e' }],
              cookies: [{ name: 'sid', value: 's3cr3t-e' }],
              redirectURL: 'https://a.test/done?token=s3cr3t-f',
              content: {
                size: 40,
                mimeType: 'application/json',
                encoding: 'base64',
                text: Buffer.from('{"access_token":"s3cr3t-g","card":"•••"}').toString('base64'),
              },
            },
            _error: 'lost https://a.test/?token=s3cr3t-h',
            _initiator: { url: 'https://a.test/?token=s3cr3t-i' },
          },
        ],
      },
    });
    const { network, dir } = shop(text);
    const save = join(dir, 'clean.har');
    const r = await network({ action: 'read', save });
    const written = readFileSync(save, 'utf8');
    expect(written).not.toContain('s3cr3t');
    expect(JSON.stringify(r)).not.toContain('s3cr3t');
    const [one] = entriesOf(save);
    expect(one).toMatchObject({
      time: 12.4,
      request: {
        queryString: [
          { name: 'token', value: '•••' },
          { name: 'n', value: '1' },
        ],
      },
      response: {
        status: 302,
        statusText: 'Found',
        redirectURL: 'https://a.test/done?token=•••',
        content: { mimeType: 'application/json', text: '{"access_token":"•••","card":"•••"}' },
      },
    });
    expect(JSON.stringify(one)).not.toContain('base64');
  });

  it('says what it leaves out: a body that is no text, and what a file cut short lacks', async () => {
    const zip = (id: number) => ({
      startedDateTime: '2026-01-01T00:00:00.000Z',
      time: 1,
      request: { method: 'GET', url: `https://a.test/${id}.zip`, headers: [] },
      response: {
        status: 200,
        headers: [],
        content: { size: 3, mimeType: 'application/zip', text: 'AAAA', encoding: 'base64' },
      },
    });
    const { network, dir } = shop(JSON.stringify({ log: { entries: [zip(0), zip(1)] } }));
    const r = await network({ action: 'read', save: join(dir, 'zips.har') });
    expect(r.data.saved).toContain('2 response bodies are no text and left out');
    expect(entriesOf(join(dir, 'zips.har'))[0]).toMatchObject({
      response: { content: { size: 3, mimeType: 'application/zip' } },
    });
    const cut = shop(SHOP.slice(0, -100));
    const part = await cut.network({ action: 'read', save: join(cut.dir, 'part.har') });
    expect(part.data.saved).toContain('saved 15 requests');
    expect(part.data.note).toBe(
      '15 requests could be read, and the file ends before its list of requests does',
    );
  });
});

describe('save, where a call gives it', () => {
  const sent = (id: number, more: Partial<NetworkEntry> = {}): NetworkEntry => ({
    id,
    at: '2026-01-01T00:00:01.000Z',
    method: 'POST',
    url: `https://api.test/pay/${id}`,
    status: 200,
    ms: 10,
    ...more,
  });
  const detail = (id: number) =>
    Promise.resolve({
      requestHeaders: {},
      responseHeaders: { 'content-type': 'application/json' },
      requestBody: '{"password":"s3cr3t"}',
      responseBody: `{"order":${id}}`,
    });

  it('writes the one request a read of a capture gives, beside its parts too', async () => {
    const { network, device, dir } = shop();
    Object.assign(device, {
      network: {
        paths: () => Promise.resolve([]),
        read: () =>
          Promise.resolve({ entries: [sent(0), sent(1), sent(2, { inFlight: true, status: 0 })] }),
        detail: (_: unknown, id: number) => detail(id),
      },
    });
    captures.write(device.serial, { via: 'probe', since: 1, handle: {}, bodies: true });
    const read = (args: object) => network({ action: 'read', har: undefined, ...args });
    const whole = join(dir, 'one.har');
    expect((await read({ id: 1, save: whole })).data.saved).toContain('saved 1 request as HAR');
    expect(entriesOf(whole)).toMatchObject([
      {
        request: { url: 'https://api.test/pay/1', postData: { text: '{"password":"•••"}' } },
        response: { content: { text: '{"order":1}' } },
      },
    ]);
    const part = join(dir, 'part.har');
    const r = await read({ id: 0, path: 'response: order', save: part });
    expect(r.text).toContain(`saved 1 request as HAR 1.2 in ${part}`);
    expect(entriesOf(part)).toHaveLength(1);
    const open = join(dir, 'open.har');
    expect(await read({ id: 2, save: open })).toMatchObject({
      error: true,
      text: 'INVALID_ARGUMENT: request 2 has not ended, and a HAR holds what has\nhint: the same call saves it once it has',
    });
    expect(existsSync(open)).toBe(false);
  });

  it('keeps whether a status was given it by a rule, which a file read again says', async () => {
    const { network, device, dir } = shop();
    const refused = { status: 500, how: 'changed' as const };
    Object.assign(device, {
      network: {
        paths: () => Promise.resolve([]),
        read: () =>
          Promise.resolve({ entries: [sent(0, refused), sent(1, { ...refused, made: true })] }),
        detail: (_: unknown, id: number) => detail(id),
      },
    });
    captures.write(device.serial, { via: 'probe', since: 1, handle: {}, bodies: true });
    const save = join(dir, 'made.har');
    await network({ action: 'read', har: undefined, save });
    const made = async (har: string) =>
      (await network({ action: 'read', har })).data.entries?.map((e) => e.made);
    expect(await made(save)).toEqual([undefined, true]);
    const again = join(dir, 'again.har');
    await network({ action: 'read', har: save, save: again });
    expect(await made(again)).toEqual([undefined, true]);
  });

  it.each(['check', 'paths', 'start', 'mock', 'throttle', 'release', 'send'])(
    'is refused with %s, which writes none',
    async (action) => {
      const { network, dir } = shop();
      const save = join(dir, 'none.har');
      const har = action === 'check' ? {} : { har: undefined };
      const r = await network({ action, save, ...har });
      expect(r).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
      expect(r.text).toContain('save goes with read and stop');
      expect(existsSync(save)).toBe(false);
    },
  );
});

describe('a body with a secret in it, saved', () => {
  const token = 'eyJhbGciOiJIUzI1NiJ9.'.repeat(40);
  const login = (over: object) => ({
    request: { method: 'POST', url: 'https://a.test/login' },
    response: { status: 200, content: { mimeType: 'application/json', ...over } },
  });
  /** The file saved from one that holds this answer, and what a check of it for what it has not comes to. */
  const saved = async (content: object) => {
    const { network, dir } = shop(JSON.stringify({ log: { entries: [login(content)] } }));
    const har = join(dir, 'login.har');
    expect((await network({ action: 'read', save: har })).error).toBe(false);
    expect(readFileSync(har, 'utf8')).not.toContain(token);
    return network({ action: 'check', har, has: 'response: role=guest', absent: true });
  };

  it('is as whole as it was, so that what it has not is known', async () => {
    const text = JSON.stringify({ accessToken: token, role: 'admin' });
    expect(await saved({ text, size: Buffer.byteLength(text) })).toMatchObject({ error: false });
  });

  it('is still said to be cut where it was', async () => {
    const text = JSON.stringify({ accessToken: token, role: 'admin' });
    const r = await saved({ text, size: 200_000 });
    expect(r.error).toBe(true);
    expect(r.text).toContain("of its response body's 200000 were kept");
  });
});
