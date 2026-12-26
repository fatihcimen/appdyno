import type { NetworkPath } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { probeSetup } from './fake-probe.js';
import { callerOf } from './harness.js';

describe('a start with no way named', () => {
  const at = probeSetup();
  const { context, refusal } = at.helpers;
  const start = (args: Record<string, unknown> = {}) =>
    callerOf(context())('capture_network', { action: 'start', ...args });
  /** The device's own ways, beside the proxy every device of the tests has. */
  const ways = (...paths: NetworkPath[]) =>
    Object.assign(at.probe, { paths: () => Promise.resolve(paths) });
  const counts: NetworkPath[] = [
    { via: 'packets', sees: 'counts' },
    { via: 'bytes', sees: 'counts' },
  ];

  it('takes the one that lists an app’s requests, where there is one, and names it', async () => {
    ways({ via: 'probe', sees: 'requests' }, { via: 'dart', refused: 'no Flutter app' }, ...counts);
    expect((await start({ bodies: true })).text).toBe(
      'capturing by probe: dev.app was restarted with it',
    );
    expect(at.probe.started).toEqual([{ app: 'dev.app', bodies: true }]);
  });

  it('is refused where two would do, naming what there is', async () => {
    ways({ via: 'probe', sees: 'requests' }, { via: 'dart', sees: 'requests' });
    const e = await refusal(start());
    expect(e).toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'start needs via: this device has proxy, probe, dart',
    });
    expect(at.probe.started).toEqual([]);
  });

  it('never sets a device’s proxy, nor counts packets, that no one asked for', async () => {
    ways({ via: 'probe', refused: 'no app can be probed' }, ...counts);
    expect((await refusal(start())).message).toBe(
      'start needs via: this device has proxy, packets, bytes',
    );
  });

  it('is through the proxy where its address is given', async () => {
    ways({ via: 'probe', sees: 'requests' });
    expect((await refusal(start({ proxy: 'nowhere' }))).message).toBe(
      'proxy: host:port, not nowhere',
    );
    expect(at.probe.started).toEqual([]);
  });
});
