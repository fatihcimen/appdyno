import { describe, expect, it } from 'vitest';
import { probeSetup } from './fake-probe.js';
import { callerOf, flowsFor } from './harness.js';

/** What stands in front while an app starts again: the system's own first screen. */
const LAUNCHER = 'com.google.android.apps.nexuslauncher';

describe('a capture whose start restarts the app', () => {
  const at = probeSetup();
  const { context } = at.helpers;
  /** The app is away for this long once the probe starts it, as an app takes its time to show anything. */
  const awayFor = (ms: number) => {
    let back = 0;
    const { probe, device } = at;
    const start = probe.start;
    probe.start = (...args) => {
      back = Date.now() + ms;
      return start(...args);
    };
    const current = device.current.bind(device);
    device.current = () => {
      const t = current();
      if (Date.now() < back) t.windows = t.windows.map((w) => ({ ...w, pkg: LAUNCHER }));
      return t;
    };
  };

  it.each([
    ['start', { via: 'probe', bodies: true }, 'capturing by probe: dev.app was restarted with it'],
    [
      'mock',
      { rules: ['a.test/cart status=500'] },
      'started a capture by the probe: dev.app was restarted with it',
    ],
  ])(
    'answers a %s once the app stands, with its screen, as a launch does',
    async (action, args, said) => {
      const call = callerOf(context());
      awayFor(1_500);
      const r = await call('capture_network', { action, ...args });
      expect(r.text.startsWith(said)).toBe(true);
      expect(r.text).toContain('\nforeground: dev.app');
      expect(r.text).not.toContain(LAUNCHER);
      expect(r.text).toMatch(/@\w+ \w+ "/);
      expect(r.data).toMatchObject({ foreground: 'dev.app', screen: 'full' });
    },
  );

  it('says that the app is not in front yet, where it never came', async () => {
    awayFor(60_000);
    const r = await callerOf(context())('capture_network', { action: 'start', via: 'probe' });
    expect(r.text).toContain('\ndev.app is not in front yet');
  });

  it('is not refused under strict for what the app asked as it started: the next action is told', async () => {
    const call = callerOf(context());
    at.probe.entries = [
      {
        at: new Date(Date.now() + 200).toISOString(),
        method: 'GET',
        url: 'https://a.test/config',
        status: 500,
        ms: 10,
      },
    ];
    const r = await call('capture_network', { action: 'start', via: 'probe', strict: true });
    expect(r.text).toContain('\nforeground: dev.app');
    expect(r.text).not.toContain('network strict');
    await expect(call('press_key', { key: 'back' })).rejects.toThrow(
      'network strict: GET a.test/config 500',
    );
  });

  it('waits for no screen under a flow, whose mock stands before its launch', async () => {
    awayFor(60_000);
    const from = Date.now();
    const r = await flowsFor(context()).replay(at.flowFile('mock a.test/cart status=500'));
    expect(r.passed).toBe(true);
    expect(at.probe.started).toHaveLength(1);
    expect(Date.now() - from).toBeLessThan(1_000);
  });

  it('reads no screen for rules a running capture takes: nothing was restarted', async () => {
    const call = callerOf(context());
    await call('capture_network', { action: 'start', via: 'probe' });
    const r = await call('capture_network', { action: 'mock', rules: ['a.test/cart status=500'] });
    expect(r.text).toMatch(/^rules set/);
    expect(r.text).not.toContain('foreground');
  });
});
