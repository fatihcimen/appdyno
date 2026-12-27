import { readFileSync } from 'node:fs';
import { must, probeEntries, sleep } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RunningProxy } from '../../src/proxy/server.js';
import { Passing } from '../../src/proxy/passing.js';
import { NOT_TRUSTED } from '../../src/proxy/tunnel.js';
import { curl, folder, log, origin, proxyFor } from './proxy-net.js';

/** The last request once every one has ended: a connection's line is written as its two sides close. */
const ended = async (dir: string) => {
  const entries = () => probeEntries(log(dir));
  for (let i = 0; i < 100 && entries().some((e) => e.inFlight); i++) await sleep(20);
  return must(entries().at(-1), 'an entry');
};

/** Where the Mac app's gate stands for a paired iPhone; nothing listens there here. */
const GATE = { address: '192.0.2.20', port: 51234 };

describe('hosts whose app did not take the certificate', () => {
  it('pass through for good, where the app that refused it is what it is', () => {
    const hosts = new Passing(true, 1_000, () => 0);
    expect(hosts.has('a.test')).toBe(false);
    hosts.refused('a.test');
    expect(hosts.has('a.test')).toBe(true);
    hosts.taken();
    expect(hosts.has('a.test')).toBe(true);
  });

  it('are tried again on an iPhone till its person has turned the trust on, each time after a longer wait', () => {
    let now = 0;
    const hosts = new Passing(false, 1_000, () => now);
    // several connections at once are refused as one
    for (let i = 0; i < 6; i++) hosts.refused('a.test');
    expect(hosts.has('a.test')).toBe(true);
    now = 1_000;
    expect(hosts.has('a.test')).toBe(false);
    hosts.refused('a.test');
    now = 2_500;
    expect(hosts.has('a.test')).toBe(true);
    now = 3_000;
    expect(hosts.has('a.test')).toBe(false);
    for (let i = 0; i < 20; i++) {
      hosts.refused('a.test');
      now += 60_000;
      // no more than a minute, however often
      expect(hosts.has('a.test')).toBe(false);
    }
    // the first request read says the trust is on: every host is tried once more, and one that refuses then passes
    hosts.refused('b.test');
    hosts.taken();
    expect(hosts.has('b.test')).toBe(false);
    hosts.refused('b.test');
    now += 3_600_000;
    expect(hosts.has('b.test')).toBe(true);
  });
});

describe('a paired iPhone whose certificate is trusted while its capture runs', () => {
  let web: Awaited<ReturnType<typeof origin>>;
  let dir: string;
  let proxy: RunningProxy;
  beforeEach(async () => {
    web = await origin();
    dir = folder();
    proxy = await proxyFor(dir, { ca: web.ca, gate: GATE, trustWaitMs: 150 });
  });
  afterEach(() => {
    proxy.close();
    web.close();
  });
  const https = (host: string) => `https://${host}:${String(web.https)}/`;

  it('has the hosts it refused before read whole from then on, with no new capture', async () => {
    expect(await curl(proxy.port, https('early.test'), web.ca)).toMatch(/^error/);
    expect(await ended(dir)).toMatchObject({ method: 'CONNECT', error: NOT_TRUSTED });
    // meanwhile its apps reach the host, unread
    expect(await curl(proxy.port, https('early.test'), web.ca)).toBe('200');
    expect(await ended(dir)).toMatchObject({ method: 'CONNECT', how: 'passed' });
    // the person turned the trust on: another host is read, and the one before with it
    const ca = readFileSync(proxy.ca.certFile, 'utf8');
    expect(await curl(proxy.port, https('later.test'), ca)).toBe('200');
    expect(await ended(dir)).toMatchObject({ method: 'GET', url: https('later.test') });
    expect(await curl(proxy.port, https('early.test'), ca)).toBe('200');
    expect(await ended(dir)).toMatchObject({ method: 'GET', url: https('early.test') });
  });

  it('has the one host it goes to tried again by itself', async () => {
    expect(await curl(proxy.port, https('only.test'), web.ca)).toMatch(/^error/);
    await sleep(200);
    const ca = readFileSync(proxy.ca.certFile, 'utf8');
    expect(await curl(proxy.port, https('only.test'), ca)).toBe('200');
    expect(await ended(dir)).toMatchObject({ method: 'GET', url: https('only.test') });
  });
});
