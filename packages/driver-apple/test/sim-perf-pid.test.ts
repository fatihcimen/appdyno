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

  it('costs a live graph one start of ps a second, whatever it reads of the app in it', async () => {
    const asked: string[] = [];
    let cpu = 150;
    let began = '10:00:00';
    vi.mocked(run).mockReset();
    vi.mocked(run).mockImplementation(((tool: string, args: string[]) => {
      if (tool === 'footprint')
        return Promise.resolve({
          stdout: 'Sample [41]: 64-bit    Footprint: 63 MB (16384 bytes per page)\n',
          stderr: '',
        });
      asked.push(must(args[1], 'its columns'));
      const time = `0:${(cpu / 100).toFixed(2).padStart(5, '0')}`;
      return Promise.resolve({
        stdout: args[1] === 'time=' ? `${time}\n` : `Ss   ${time} Thu Nov 19 ${began} 2026\n`,
        stderr: '',
      });
    }) as never);
    const perf = new IosSimulatorPerf(
      '00000000-0000-0000-0000-000000000000',
      { pid: () => Promise.resolve(41) } as unknown as Simctl,
      () => Promise.resolve(true),
      () => Promise.reject(new Error('none here')),
    );
    const second = async () => {
      asked.length = 0;
      const [read] = await Promise.all([
        perf.cpu('dev.app', 100, { sinceLast: true }),
        perf.memory('dev.app'),
      ]);
      return read.value;
    };
    // the first has nothing before it, and takes its window
    await second();
    expect(asked).toEqual(['stat=,time=,lstart=', 'time=']);
    await new Promise((r) => setTimeout(r, 200));
    cpu += 10;
    const next = await second();
    expect(asked).toEqual(['stat=,time=,lstart=']);
    expect(next.cpuMs).toBe(100);
    expect(next.windowMs).toBeGreaterThanOrEqual(190);
    // of the time as measured, where the window told is rounded to the millisecond
    expect(Math.abs(next.percent - (100 / next.windowMs) * 100)).toBeLessThanOrEqual(1);
    // started again under the same id: nothing it used before counts, and it takes a window of its own
    began = '10:05:00';
    cpu = 5;
    expect((await second()).cpuMs).toBe(0);
    expect(asked.at(-1)).toBe('time=');
    // a measure counts its own window, whatever a graph read before it
    asked.length = 0;
    expect((await perf.cpu('dev.app', 100)).value.windowMs).toBeLessThan(190);
    expect(asked).toEqual(['stat=,time=,lstart=', 'time=']);
  });

  it("names the processes the system runs for it beside its own memory, as a web view's, where they are asked for", async () => {
    vi.mocked(run).mockReset();
    vi.mocked(run).mockImplementation(((tool: string) =>
      Promise.resolve({
        stdout:
          tool === 'footprint'
            ? 'Sample [41]: 64-bit    Footprint: 63 MB (16384 bytes per page)\n'
            : 'Ss   0:01.50 Thu Nov 19 10:00:00 2026\n',
        stderr: '',
      })) as never);
    // `launchctl print pid/41` with a page open, cut down
    const domain = `pid/41 = {
	type = pid
	active count = 7
	bringup time = 31 ms

	services = {
		       0      - 	com.apple.WebKit.WebContent
		   88540      - 	com.apple.WebKit.Networking.429D1FB4-5A7B-47C0-A61A-D8989F99DC89
		       0      - 	com.apple.WebKit.GPU
		   88508      - 	com.apple.WebKit.WebContent.F285F8C8-ABE5-4806-B243-122FC4798BD1
		   88507      - 	com.apple.WebKit.GPU.AA880263-99DA-49C3-A515-65353D748024
	}

	service stubs = {
		com.apple.springboard.SBRendererService
	}

	endpoints = {
		       0    M   D   com.apple.WebKit.Networking
	}
}
`;
    const exec = vi.fn(() => Promise.resolve(domain));
    const udid = '00000000-0000-0000-0000-000000000000';
    const perf = new IosSimulatorPerf(
      udid,
      { pid: () => Promise.resolve(41), exec } as unknown as Simctl,
      () => Promise.resolve(true),
      () => Promise.reject(new Error('none here')),
    );
    const others = async (asked?: { others: boolean }) =>
      (await perf.memory('com.apple.Preferences', asked)).value.others;
    // read every few seconds by a live graph, which has no use for them
    expect(await others()).toBeUndefined();
    expect(exec).not.toHaveBeenCalled();
    expect(await others({ others: true })).toEqual([
      'com.apple.WebKit.GPU',
      'com.apple.WebKit.Networking',
      'com.apple.WebKit.WebContent',
    ]);
    expect(exec).toHaveBeenCalledWith(['spawn', udid, 'launchctl', 'print', 'pid/41']);
    // none at work, or a simulator that does not say: the memory is told all the same
    exec.mockResolvedValue('pid/41 = {\n\tservices = {\n\t\t 0 - \tcom.apple.WebKit.GPU\n\t}\n}\n');
    expect(await others({ others: true })).toBeUndefined();
    exec.mockRejectedValue(new Error('Bad request.'));
    expect((await perf.memory('com.apple.Preferences', { others: true })).value.kb).toBe(64512);
  });
});
