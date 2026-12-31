import { must, probeEntries, sleep, type NetworkControl } from '@appdyno/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { controlLines } from '../../src/network-answer.js';
import { howOf } from '../../src/network-line.js';
import { ruleLine, rulesOf } from '../../src/network-rules.js';
import { RuleBook } from '../../src/proxy/rules.js';
import type { RunningProxy } from '../../src/proxy/server.js';
import { NOT_TRUSTED } from '../../src/proxy/tunnel.js';
import { readFileSync } from 'node:fs';
import {
  folder,
  log,
  origin,
  proxyFor,
  raw,
  tell,
  viaProxy,
  viaTunnel,
  type Answer,
} from './proxy-net.js';

const entries = (dir: string) => probeEntries(log(dir));
/** The last request once every one has ended. */
const ended = async (dir: string) => {
  for (let i = 0; i < 100 && entries(dir).some((e) => e.inFlight); i++) await sleep(20);
  return must(entries(dir).at(-1), 'an entry');
};
const answered = (a: Answer) => {
  if (!('body' in a)) throw new Error(a.error);
  return a;
};

describe("appdyno's proxy, by a rule that changes what it takes", () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let dir: string;
  let proxy: RunningProxy;
  const http = (path: string) => `http://api.test:${String(web.http)}${path}`;
  const lines = [
    'api.test/zipped set="data.plan=premium" set=data.trial=true set="request X-Plan: asked" status=203 header="X-Changed: yes"',
    'api.test/always-zipped set="data.plan=premium"',
    'api.test/big set="data.plan=premium"',
    'api.test/events set="data.plan=premium"',
    'api.test/headers set="X-Only: this"',
    'api.test/huge* set="data.plan=premium"',
    'secure.test/zipped set="data.plan=premium"',
    'ws.test set="data.plan=premium"',
  ];
  const control = (): NetworkControl => ({ bodies: true, rules: rulesOf(lines.map(ruleLine)) });
  beforeAll(async () => {
    web = await origin();
    dir = folder();
    proxy = await proxyFor(dir, { ca: web.ca });
    tell(dir, control());
  });
  afterAll(() => {
    proxy.close();
    web.close();
  });

  it("sends the request on with the rule's headers, and answers with the real answer changed, its length new", async () => {
    const got = answered(
      await viaProxy(proxy.port, http('/zipped'), {
        headers: { 'Accept-Encoding': 'gzip', 'X-Plan': 'mine' },
      }),
    );
    expect(got.status).toBe(203);
    const body = JSON.parse(got.body) as { data: unknown; asked: Record<string, string> };
    expect(body.data).toEqual({ plan: 'premium', trial: true });
    // asked for plain, as an encoded body cannot be changed, and with the rule's header in place of the app's
    expect(body.asked).toMatchObject({ 'accept-encoding': 'identity', 'x-plan': 'asked' });
    expect(got.headers).toMatchObject({
      'x-changed': 'yes',
      'content-length': String(Buffer.byteLength(got.body)),
    });
    const line = await ended(dir);
    // its status is the rule's, not the server's
    expect(line).toMatchObject({ status: 203, how: 'changed', made: true });
    expect(line.unset).toBeUndefined();
  });

  it("passes as it came what it cannot change, and says why, in its line and in the rule's count", async () => {
    const zipped = answered(await viaProxy(proxy.port, http('/always-zipped')));
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(await ended(dir)).toMatchObject({
      how: 'changed',
      unset: 'its body is encoded (gzip)',
    });
    expect(await viaProxy(proxy.port, http('/big'))).toMatchObject({
      status: 200,
      body: 'x'.repeat(100_000),
    });
    const big = await ended(dir);
    expect(big).toMatchObject({ how: 'changed', unset: 'its body is not JSON' });
    expect(howOf(big)).toBe(' [changed by a rule; not set: its body is not JSON]');
    expect(answered(await viaProxy(proxy.port, http('/events'))).body).toContain('data: three');
    expect(await ended(dir)).toMatchObject({ unset: 'a stream of events is not changed' });
    // a header alone changes the answer, and its body goes as it came
    const only = answered(await viaProxy(proxy.port, http('/headers')));
    expect(only.headers['x-only']).toBe('this');
    expect(JSON.parse(only.body)).toMatchObject({ path: '/headers' });
    expect((await ended(dir)).made).toBeUndefined();
    const counted = controlLines({ rules: lines } as never, entries(dir));
    expect(counted[0]).toMatch(/\(1 taken, 1 set\)$/);
    expect(counted[1]).toMatch(/\(1 taken, 0 set; not set: its body is encoded \(gzip\)\)$/);
    expect(counted[4]).toMatch(/\(1 taken, 1 set\)$/);
  });

  it('takes no connection read by its host alone, as it changes what such a one never shows', () => {
    const [rule] = rulesOf(['secure.test set="X-A: b"'].map(ruleLine));
    const book = new RuleBook([must(rule, 'the rule')], new Map());
    const url = new URL('https://secure.test/');
    expect(book.takeHost(url)).toBeUndefined();
    expect(book.unread(url)).toEqual([rule?.id]);
    // its line says so, where the capture saw that host host only: a rule by the host alone says nothing more
    const passed = { method: 'CONNECT', url: 'https://secure.test', how: 'passed' as const };
    const lines = ['secure.test/v1/* fail=offline', 'secure.test fail=offline'];
    const [byPath, byHost] = controlLines({ rules: lines } as never, [passed]);
    expect(byPath).toMatch(
      /\(0 taken; its host is read host only, as the app takes no certificate/,
    );
    expect(byHost).toMatch(/\(0 taken\)$/);
    // and from the first refused handshake, before a connection has passed
    const refused = { method: 'CONNECT', url: 'https://secure.test', error: NOT_TRUSTED };
    expect(controlLines({ rules: lines } as never, [refused])[0]).toMatch(
      /; its host is read host only/,
    );
  });

  it('changes an HTTPS answer for a client that trusts the capture’s CA, and passes one over 4 MB or a WebSocket as it came', async () => {
    const secure = answered(
      await viaTunnel(
        proxy.port,
        `https://secure.test:${String(web.https)}/zipped`,
        readFileSync(proxy.ca.certFile, 'utf8'),
      ),
    );
    expect(JSON.parse(secure.body)).toMatchObject({ data: { plan: 'premium' } });
    expect(await ended(dir)).toMatchObject({ how: 'changed', status: 200 });
    for (const path of ['/huge', '/huge-chunked']) {
      const huge = answered(await viaProxy(proxy.port, http(path)));
      expect(JSON.parse(huge.body)).toMatchObject({ data: { plan: 'free' } });
      expect(await ended(dir), path).toMatchObject({ unset: 'its body is over 4 MB' });
    }
    expect(
      await raw(proxy.port, `http://ws.test:${String(web.http)}/socket`, {
        Upgrade: 'websocket',
        Connection: 'Upgrade',
      }),
    ).toMatch(/^HTTP\/1\.1 101 /);
    expect(await ended(dir)).toMatchObject({ kind: 'ws', unset: 'a WebSocket is not changed' });
  });
});
