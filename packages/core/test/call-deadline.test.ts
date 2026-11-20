import { expect, it } from 'vitest';
import { callDeadline, inCall, waitsWhole } from '../src/index.js';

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
