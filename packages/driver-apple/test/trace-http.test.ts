import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tracedRequests } from '../src/trace-http.js';

// two HTTP Traffic exports of appdyno's fixture on an iPhone (iOS 27.2, Xcode 27.2), each a recording that launched it,
// its hosts, addresses, ids and HTML bodies made a fixture's own
const fixture = (f: string) => readFileSync(join(import.meta.dirname, 'fixtures', f), 'utf8');
const BEGAN = Date.parse('2026-11-20T20:49:29.208Z');

describe("an iPhone app's requests in a trace", () => {
  const [get, post, cached] = tracedRequests(fixture('ios-http-traffic.xml'), BEGAN, 4242);

  it('are its rows, oldest first, each ended at its start and duration on the trace clock', () => {
    expect(tracedRequests(fixture('ios-http-traffic.xml'), BEGAN)).toHaveLength(3);
    expect(get?.entry).toEqual({
      at: Math.round(BEGAN + 30_955.237541 + 783.442334),
      method: 'GET',
      url: 'https://api.fixture.test/?gate=1',
      status: 200,
      ms: 783,
      bytes: 37,
      timings: {
        dns: 85.999965,
        connect: 40.000081,
        tls: 62.999963,
        wait: 543.076992,
        receive: 9.40597,
        reused: false,
        cache: false,
        wire: 0,
        proto: 'HTTP/2',
        ip: '192.0.2.10',
      },
    });
    expect(post?.entry).toMatchObject({ method: 'POST', status: 405, ms: 167 });
  });

  it('keep the headers each way whole, as the tool lists them, and the bodies as their text', () => {
    expect(get?.request.headers).toMatchObject({
      Accept: '*/*',
      'Accept-Encoding': 'gzip, deflate, br',
      Host: 'api.fixture.test',
    });
    expect(get?.response).toMatchObject({
      type: 'text/html',
      body: Buffer.from('<!doctype html><title>Fixture</title>'),
      size: 37,
    });
    // what an app sends is kept as sent: an answer cleans it of credentials, as it does the probe's
    expect(post?.request).toMatchObject({
      type: 'application/json',
      body: Buffer.from('{"user":"fixture","password":"fixture-pass-77"}'),
    });
    expect(post?.request.headers.Authorization).toBe('Bearer fixture-bearer-0123456789');
    expect(get?.request.body).toBeUndefined();
  });

  it('say of a body the tool shows none of that it is not known, and not that there was none', () => {
    // a cell the tool leaves empty is written alike for both: the headers beside it tell them apart
    const none = (cell: RegExp) => {
      const xml = fixture('ios-http-traffic.xml');
      expect(xml).toMatch(cell);
      return tracedRequests(xml.replace(cell, '<sentinel/>'), BEGAN, 4242);
    };
    const sent = none(/<string id="99"[^>]*>[^<]*<\/string>/)[1]?.request;
    expect(sent).toMatchObject({ body: undefined, size: 47 });
    const answered = none(/<string id="113"[^>]*>[^<]*<\/string>/)[1]?.response;
    expect(answered).toMatchObject({ body: undefined, size: 0, part: true });
    // a request with none, and one that got no answer, had none
    expect(get?.request).not.toHaveProperty('part');
    const failed = tracedRequests(fixture('ios-http-traffic-failed.xml'), BEGAN, 4242);
    expect(failed[0]?.response).not.toHaveProperty('part');
  });

  it("say an answer from the cache, with no phases, and only the process asked for's", () => {
    expect(cached?.entry.timings).toMatchObject({
      dns: -1,
      connect: -1,
      tls: -1,
      wait: -1,
      receive: -1,
      cache: true,
    });
    expect(cached?.entry.timings).not.toHaveProperty('ip');
    expect(tracedRequests(fixture('ios-http-traffic.xml'), BEGAN, 4243)).toEqual([]);
  });

  it('list one still under way when the recording ended in flight, from when it began, with no phases', () => {
    // a tool on this Mac, recorded as an app is: one request answered, one its server held past the recording's end
    const [quick, slow] = tracedRequests(fixture('mac-http-traffic-unfinished.xml'), BEGAN, 84842);
    expect(quick?.entry).toMatchObject({ status: 200, timings: { ip: '127.0.0.1' } });
    expect(slow?.entry).toEqual({
      at: Math.round(BEGAN + 1_325.872),
      method: 'GET',
      url: 'http://127.0.0.1:47691/slow',
      ms: 6_313,
      inFlight: true,
    });
  });

  it('say that a request failed, as the tool does no more, with no status or answer', () => {
    const failed = tracedRequests(fixture('ios-http-traffic-failed.xml'), BEGAN, 4242);
    expect(failed.map((r) => r.entry)).toEqual([
      expect.objectContaining({
        url: 'https://appdyno-none.invalid/?gate8=1',
        error: 'failure',
        ms: 113,
      }),
      expect.objectContaining({ error: 'failure', ms: 5 }),
    ]);
    expect(failed[0]?.entry).not.toHaveProperty('status');
    expect(failed[1]?.request.headers).toMatchObject({ 'X-Fixture-Config': 'on' });
    expect(failed[1]?.response).toEqual({ headers: {}, type: 'application/octet-stream', size: 0 });
  });
});
