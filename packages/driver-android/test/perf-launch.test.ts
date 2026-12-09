import { describe, expect, it, vi } from 'vitest';
import { stoppable, type CompileMode } from '@appdyno/core';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { launch } from '../src/perf/launch.js';
import type { PerfDevice } from '../src/perf/shared.js';

describe('a launch in a compile state', () => {
  it('sends the device no compile filter but those a launch asks for, as a kept run may name any', async () => {
    const asked: string[] = [];
    const d = {
      readyToMeasure: () => Promise.resolve(),
      shell: (command: string) => {
        asked.push(command);
        return Promise.resolve('');
      },
    } as unknown as PerfDevice;
    await expect(
      launch(d, 'com.example.app', { compile: 'speed; reboot #' as CompileMode }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(asked).toEqual([]);
  });
});

describe('a hot launch', () => {
  it('starts the app only once the system has stopped it, as a start of one still paused is timed as none', async () => {
    vi.useFakeTimers();
    try {
      let reads = 0;
      let stopped = false;
      const d = {
        readyToMeasure: () => Promise.resolve(),
        ensureAwake: () => Promise.resolve({ woke: false, unlocked: false, locked: false }),
        shell: (command: string) => {
          if (command.includes('resolve-activity')) return Promise.resolve('dev.app/.Main\n');
          if (command.includes('KEYCODE_HOME')) {
            reads = 0;
            stopped = false;
          }
          // two reads after home it is still on its way out
          if (command.includes('dumpsys activity -p dev.app activities')) {
            stopped = ++reads > 2;
            return Promise.resolve(
              `* Hist  #0\n  state=${stopped ? 'STOPPED' : 'PAUSED'} delayedResume=false`,
            );
          }
          if (/am start -W .*-n 'dev\.app\/\.Main'$/.test(command))
            return Promise.resolve(
              stopped ? 'LaunchState: HOT\nTotalTime: 40\n' : 'LaunchState: UNKNOWN (0)\n',
            );
          return Promise.resolve('');
        },
      } as unknown as PerfDevice;
      const measured = launch(d, 'dev.app', { mode: 'hot', repeats: 2 });
      await vi.runAllTimersAsync();
      const { value } = await measured;
      expect(value.samples.map((s) => s.state)).toEqual(['HOT', 'HOT']);
      expect(value.medianMs).toBe(40);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a launch the system times with no state', () => {
  it('counts in the median, as the answer counts it: only a start timed as another state is left out', async () => {
    vi.useFakeTimers();
    try {
      // the third start found the app still running
      const said = [
        'TotalTime: 300\n',
        'TotalTime: 500\n',
        'TotalTime: 700\n',
        'LaunchState: HOT\nTotalTime: 20\n',
      ];
      const d = {
        readyToMeasure: () => Promise.resolve(),
        ensureAwake: () => Promise.resolve({ woke: false, unlocked: false, locked: false }),
        shell: (command: string) => {
          if (command.includes('resolve-activity')) return Promise.resolve('dev.app/.Main\n');
          if (command.includes('am start -W')) return Promise.resolve(said.shift() ?? '');
          return Promise.resolve('');
        },
      } as unknown as PerfDevice;
      const measured = launch(d, 'dev.app', { mode: 'cold', repeats: 3 });
      await vi.runAllTimersAsync();
      const { value } = await measured;
      expect(value.samples.map((s) => s.state)).toEqual([undefined, undefined, 'HOT']);
      expect(value.medianMs).toBe(600);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('launches cancelled', () => {
  it(
    'end between two at the latest, where the shell of a launch under way takes no cancel',
    fakeTimed(async () => {
      const stop = new AbortController();
      let launched = 0;
      const d = {
        readyToMeasure: () => Promise.resolve(),
        ensureAwake: () => Promise.resolve({ woke: false, unlocked: false, locked: false }),
        shell: (command: string) => {
          if (command.includes('resolve-activity')) return Promise.resolve('dev.app/.Main\n');
          if (!command.includes('am start -W')) return Promise.resolve('');
          // the cancel comes as the second launch runs, which goes on to its end
          if (++launched === 2) stop.abort();
          return Promise.resolve('LaunchState: COLD\nTotalTime: 400\n');
        },
      } as unknown as PerfDevice;
      await expect(
        stoppable(stop.signal, () => launch(d, 'dev.app', { repeats: 5 })),
      ).rejects.toMatchObject({ code: 'CANCELLED' });
      expect(launched).toBe(2);
    }),
  );
});
