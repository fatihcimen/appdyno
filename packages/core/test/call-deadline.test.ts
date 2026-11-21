import { expect, it, vi } from 'vitest';
import { callDeadline, doneInTime, inCall, waitsWhole } from '../src/index.js';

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
