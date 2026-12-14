import { expect, it, vi } from 'vitest';
import {
  beyondCancel,
  callDeadline,
  callSignal,
  doneInTime,
  inCall,
  pause,
  stoppable,
  waitsWhole,
} from '../src/index.js';

it("ends a wait in a client's call by its time, and one with none, one begun past it or one asked whole, never", async () => {
  expect(callDeadline()).toBe(Infinity);
  const at = Date.now() + 45_000;
  await inCall({ deadline: at }, async () => {
    expect(callDeadline()).toBe(at);
    expect(await waitsWhole(() => Promise.resolve(callDeadline()))).toBe(Infinity);
  });
  // a client still waiting past its time waits for more than that
  expect(await inCall({ deadline: Date.now() - 1 }, () => Promise.resolve(callDeadline()))).toBe(
    Infinity,
  );
});

it("says whether work is done in a client's call's time, which it waits no longer than, and waits whole with none", async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  try {
    const after = (ms: number, fails = false) =>
      new Promise<void>((resolve, reject) =>
        setTimeout(() => (fails ? reject(new Error('no')) : resolve()), ms),
      );
    const inTime = (work: Promise<void>) =>
      inCall({ deadline: Date.now() + 45_000 }, () => doneInTime(work));
    const late = inTime(after(60_000));
    const soon = inTime(after(10_000));
    const failed = inTime(after(5_000, true));
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await Promise.all([late, soon, failed])).toEqual([false, true, true]);
    // nothing cuts it short: it is waited for whole
    const whole = doneInTime(after(60_000));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await whole).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("puts back past a client's cancel, and ends a put-back that takes longer than its time", async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  try {
    const stop = new AbortController();
    stop.abort();
    // a call already stopped: its own waits end at once, a put-back's run on
    const both = stoppable(stop.signal, async () => {
      const own = await pause(10).then(
        () => 'waited',
        (e: unknown) => (e as Error).message,
      );
      const back = await beyondCancel(5_000, async () => {
        await pause(1_000);
        return callSignal()?.aborted ? 'stopped' : 'put back';
      });
      return [own, back];
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await both).toEqual(['the wait: cancelled by the client', 'put back']);
    // one that would take a minute ends at its time, its own waits with it
    let ended = false;
    const long = beyondCancel(5_000, () =>
      pause(60_000).catch((e: unknown) => {
        ended = true;
        throw e;
      }),
    );
    const said = long.catch((e: unknown) => (e as Error).message);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await said).toBe('not done within 5 s');
    expect(ended).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
