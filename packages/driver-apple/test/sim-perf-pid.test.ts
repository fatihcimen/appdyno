import { run } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import { IosSimulatorPerf } from '../src/perf.js';
import type { Simctl } from '../src/simctl.js';

// the Mac's ps is told here: which process runs by an id, and since when
vi.mock(import('@appdyno/core'), async (actual) => ({ ...(await actual()), run: vi.fn() }));

describe("a simulator app's process, read each second", () => {
  it("is found once, and again only where the one found runs no more or its id is another's", async () => {
    let next = 41;
    const ps = new Map([[41, 'Ss   Thu Nov 19 10:00:00 2026']]);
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
    ps.set(57, 'Ss   Thu Nov 19 10:05:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(57);
    // its id given to a process begun later, or the app ended and waiting to be reaped
    ps.set(57, 'S    Thu Nov 19 11:00:00 2026');
    next = 63;
    ps.set(63, 'Ss   Thu Nov 19 11:01:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(63);
    ps.set(63, 'Z    Thu Nov 19 11:01:00 2026');
    next = 70;
    ps.set(70, 'Ss   Thu Nov 19 11:02:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(70);
    // or ending, as a terminate leaves it a moment before a launch
    ps.set(70, 'Es   Thu Nov 19 11:02:00 2026');
    next = 77;
    ps.set(77, 'Ss   Thu Nov 19 11:03:00 2026');
    expect(await perf.pid('com.apple.Preferences')).toBe(77);
    expect(pid).toHaveBeenCalledTimes(5);
  });
});
