import type { NetworkEntry } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

const TAP = { selector: { text: 'Ana sayfa' } };
const iso = (t: number) => new Date(t).toISOString();

describe("an action's wait for the app's requests", () => {
  const at = probeSetup();
  const { context } = at.helpers;

  /** The probe's list as the app makes requests from the tap on: `made` gives them by how long since the first read. */
  function requests(made: (since: number, begun: number) => NetworkEntry[]) {
    let begun = 0;
    let reads = 0;
    at.probe.read = () => {
      reads++;
      begun ||= Date.now();
      return Promise.resolve({
        entries: made(Date.now() - begun, begun).map((e, id) => ({ ...e, id })),
      });
    };
    return { reads: () => reads };
  }

  it('waits, while a capture runs, for a request the action began, and answers with the screen its answer loaded', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    requests((since, begun) => {
      if (since < 1_200)
        return [
          {
            at: iso(begun),
            method: 'GET',
            url: 'https://api.test/slow?q=1',
            inFlight: true,
            ms: since,
          },
        ];
      at.device.screen = 'form';
      return [
        {
          at: iso(begun + 1_200),
          method: 'GET',
          url: 'https://api.test/slow?q=1',
          status: 200,
          ms: 1_200,
        },
      ];
    });
    const tap = await call('tap_screen', TAP);
    expect(tap.text).toMatch(
      /\nnetwork: waited 1\.\d s for the app's requests: GET api\.test\/slow\n/,
    );
    // the screen once it came, settled again: the form its answer opened
    expect(tap.text).toContain('Bilgiler');
  });

  it('waits for no socket, stream, tunnel passed unread, request begun before the action or long poll, and names a long poll it stopped for', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    const open = (over: Partial<NetworkEntry>, begun: number): NetworkEntry => ({
      at: iso(begun),
      method: 'GET',
      url: 'https://api.test/open',
      inFlight: true,
      ...over,
    });
    requests((since, begun) => [
      open({ kind: 'ws', ms: since }, begun),
      open({ kind: 'sse', ms: since }, begun),
      // HTTPS that appdyno's proxy passes unread: its tunnel lasts as long as the app keeps the connection
      open({ method: 'CONNECT', url: 'api.test:443', ms: since }, begun),
      open({ ms: 60_000 + since }, begun - 60_000),
    ]);
    const started = Date.now();
    const quiet = await call('tap_screen', TAP);
    expect(quiet.text).not.toContain('network: waited');
    expect(Date.now() - started).toBeLessThan(2_000);
    // a poll the action began, never answered: waited for to the bound, then named as left
    requests((since, begun) => [open({ url: 'https://api.test/poll', ms: since }, begun)]);
    const poll = await call('tap_screen', TAP);
    expect(poll.text).toMatch(/\nnetwork: waited 5\.\d s for the app's requests\n/);
    expect(poll.text).toContain(
      'network: still in flight past 5 s, not waited for: GET api.test/poll',
    );
  });

  it('waits for no request a rule holds, and names it with how it is let go', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    requests((since, begun) => [
      {
        at: iso(begun),
        method: 'POST',
        url: 'https://api.test/pay?card=1',
        inFlight: true,
        ms: since,
        holding: { at: 'request', until: iso(begun + 30_000), key: '1-1' },
      },
    ]);
    const started = Date.now();
    const tap = await call('tap_screen', TAP);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(tap.text).not.toContain('network: waited');
    expect(tap.text).toContain(
      'network: held by a rule, not waited for: POST api.test/pay; appdyno capture-network release lets it go',
    );
  });

  it('reads nothing and waits for nothing with no capture by the probe or appdyno proxy', async () => {
    const call = callerOf(context());
    const { reads } = requests((_, begun) => [
      { at: iso(begun), method: 'GET', url: 'https://api.test/slow', inFlight: true, ms: 0 },
    ]);
    const started = Date.now();
    const tap = await call('tap_screen', TAP);
    expect([reads(), tap.text.includes('network:')]).toEqual([0, false]);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
