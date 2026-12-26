import { must, run } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { IosSimulatorPerf } from '../src/perf.js';
import type { Simctl } from '../src/simctl.js';

// the Mac's ps is told here: which process runs by an id, and since when
vi.mock(import('@appdyno/core'), async (actual) => ({ ...(await actual()), run: vi.fn() }));

describe("a simulator app's process, read each second", () => {
  it("is found once, and again only where the one found runs no more or its id is another's", async () => {
    let next = 41;
    const ps = new Map([[41, 'Ss   0:01.50 Thu Nov 19 10:00:00 2026']]);
    const pid = vi.fn(() => Promise.resolve(next));
    vi.mocked(run).mockImplementation(((_: string, args: string[]) => {
      const said = ps.get(Number(args.at(-1)));
      return said
        ? Promise.resolve({ stdout: `${said}\n`, stderr: '' })
        : Promise.reject(new Error('exit 1'));
    }) as never);
    const perf = new IosSimulatorPerf(
      '00000000-0000-0000-0000-000000000000',
      { pid } as unknown as Simctl,
      () => Promise.resolve(true),
      () => Promise.reject(new Error('none here')),
    );
    expect(await perf.pid('com.apple.Preferences')).toBe(41);
    expect(await perf.pid('com.apple.Preferences')).toBe(41);
    expect(pid).toHaveBeenCalledOnce();
    // relaunched: the one found is gone
    ps.delete(41);
    next = 57;
    ps.set(57, 'Ss   0:01.50 Thu Nov 19 10:05:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(57);
    // its id given to a process begun later, or the app ended and waiting to be reaped
    ps.set(57, 'S    0:01.50 Thu Nov 19 11:00:00 2026');
    next = 63;
    ps.set(63, 'Ss   0:01.50 Thu Nov 19 11:01:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(63);
    ps.set(63, 'Z    0:01.50 Thu Nov 19 11:01:00 2026');
    next = 70;
    ps.set(70, 'Ss   0:01.50 Thu Nov 19 11:02:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(70);
    // or ending, as a terminate leaves it a moment before a launch
    ps.set(70, 'Es   0:01.50 Thu Nov 19 11:02:00 2026');
    next = 77;
    ps.set(77, 'Ss   0:01.50 Thu Nov 19 11:03:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(77);
    expect(pid).toHaveBeenCalledTimes(5);
  });

  it('is proved to run and read for its time so far in one start of ps, and once more as the window ends', async () => {
    const times = ['0:01.50', '0:01.75'] as const;
    const asked: string[] = [];
    vi.mocked(run).mockReset();
    vi.mocked(run).mockImplementation(((_: string, args: string[]) => {
      asked.push(must(args[1], 'its columns'));
      const time = asked.length % 2 ? times[0] : times[1];
      return Promise.resolve({
        stdout: args[1] === 'time=' ? `${time}\n` : `Ss   ${time} Thu Nov 19 10:00:00 2026\n`,
        stderr: '',
      });
    }) as never);
    const perf = new IosSimulatorPerf(
      '00000000-0000-0000-0000-000000000000',
      { pid: () => Promise.resolve(41) } as unknown as Simctl,
      () => Promise.resolve(true),
      () => Promise.reject(new Error('none here')),
    );
    // the first finds it, the second is each second's after it: 3 starts of ps a second before
    for (const _ of [1, 2]) {
      asked.length = 0;
      const { value } = await perf.cpu('com.apple.Preferences', 500);
      expect(value.cpuMs).toBe(250);
      expect(value.percent).toBeGreaterThan(30);
      expect(value.percent).toBeLessThanOrEqual(50);
      expect(asked).toEqual(['stat=,time=,lstart=', 'time=']);
    }
  });
});
