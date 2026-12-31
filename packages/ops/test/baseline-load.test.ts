import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { inCall, type MeasureSource } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onFakeTime } from '@appdyno/testing/fake-time.js';
import { fresh, phone } from './journey-phone.js';

// the Mac's load is this test's to set
const host = vi.hoisted(() => ({ load: 1 }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof import('node:os')>()),
  loadavg: () => [host.load, host.load, host.load],
}));

beforeEach(() => {
  host.load = 1;
  vi.stubEnv('APPDYNO_STATE_DIR', fresh());
  vi.stubEnv('APPDYNO_HOST_VIRTUAL', '0');
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const LIMIT = Math.round(cpus().length * 0.8 * 10) / 10;
const BUSY = `this Mac's load is 200, and a baseline needs ${LIMIT} or less`;

describe("a baseline and this Mac's load", () => {
  /** An emulator each of whose launches, as one is made, does `then` with how many there were. */
  const emulator = (then: (n: number) => void = () => undefined) => {
    const said: string[] = [];
    let launches = 0;
    const launch: MeasureSource['launch'] = () => {
      launches++;
      then(launches);
      return Promise.resolve({
        value: {
          mode: 'cold',
          samples: Array.from({ length: 5 }, (_, i) => ({ totalMs: 500 + i, state: 'COLD' })),
          medianMs: 502,
        },
        raw: 'TotalTime',
        at: new Date().toISOString(),
      });
    };
    const p = phone({ launch }, (line) => void said.push(line));
    p.device.virtual = true;
    const keep = () => p.call('measure_performance', { metric: 'launch', baseline: true });
    return { ...p, said, keep, launches: () => launches };
  };

  it('launches nothing under a load that stays: says the load, the limit and what to do', async () => {
    host.load = 200;
    const { keep, launches, said } = emulator();
    const began = Date.now();
    await expect(keep()).rejects.toMatchObject({
      message: `inconclusive: ${BUSY}: nothing was measured`,
      hint: 'end builds and other simulators, then measure again',
    });
    expect(Date.now() - began).toBeGreaterThanOrEqual(60_000);
    expect(Date.now() - began).toBeLessThan(70_000);
    expect(launches()).toBe(0);
    expect(said).toContain(`waiting for this Mac's load to come down: ${BUSY}`);
  });

  it('goes on once the load has come down', async () => {
    host.load = 200;
    const { keep, launches } = emulator();
    setTimeout(() => (host.load = 1), 20_000);
    const kept = await keep();
    expect(launches()).toBe(3);
    expect(existsSync(String(kept.data.baselineFile))).toBe(true);
  });

  it('stops before the next run where the load rose and stayed, and keeps what was measured', async () => {
    // the load is read once more as a run is kept, so it rises after that of the second
    const { keep, launches } = emulator((n) => {
      if (n === 2) setTimeout(() => (host.load = 200), 1);
    });
    const kept = await keep();
    expect(launches()).toBe(2);
    expect(kept.data.next).toContain(
      `stopped after 2 of the 3 runs: ${BUSY}: end builds and other simulators, then measure again`,
    );
    // what is to be done stands once, whatever became of the runs before
    expect(kept.text.match(/measure (\S+ )?again/g)).toHaveLength(1);
    expect(kept.text.match(/of the 3 runs a comparison needs/g)).toHaveLength(1);
  });

  it("waits no longer than its client's call lasts", async () => {
    host.load = 200;
    const { keep } = emulator();
    const began = Date.now();
    await expect(
      onFakeTime(inCall({ callsTools: true, deadline: began + 45_000 }, keep)),
    ).rejects.toThrow(BUSY);
    expect(Date.now() - began).toBeLessThan(46_000);
  });

  it('waits for nothing on a phone that times its own starts', async () => {
    host.load = 200;
    const { device, keep, launches } = emulator();
    device.virtual = false;
    const kept = await keep();
    expect(launches()).toBe(3);
    expect(existsSync(String(kept.data.baselineFile))).toBe(true);
  });

  it('waits for nothing on a virtual Mac, whose load says nothing', async () => {
    vi.stubEnv('APPDYNO_HOST_VIRTUAL', '1');
    host.load = 200;
    const { keep, launches } = emulator();
    await keep();
    expect(launches()).toBe(3);
  });
});

describe('a run kept under a scenario', () => {
  it('says once that it has no baseline, and how it gets one', async () => {
    const launch: MeasureSource['launch'] = () =>
      Promise.resolve({
        value: { mode: 'cold', samples: [{ totalMs: 500, state: 'COLD' }], medianMs: 500 },
        raw: 'TotalTime',
        at: new Date().toISOString(),
      });
    const { call } = phone({ launch });
    const kept = await call('measure_performance', { metric: 'launch', scenario: 'home' });
    expect(kept.text.match(/no baseline|it has none/g)).toHaveLength(1);
    expect(kept.text).toContain('kept as home; the gate: INCONCLUSIVE: dev.app home: no baseline');
    // under no name of its own nothing is judged, and the call that measures a baseline is what is said
    const alone = await call('measure_performance', { metric: 'launch' });
    expect(alone.text).toMatch(
      /\nkept as one run of launch-cold, not as a baseline: it has none; /,
    );
  });
});
