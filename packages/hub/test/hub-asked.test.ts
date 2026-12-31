import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Asked } from '../src/hub-asked.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('leaves no timer behind an answer: a hub whose window was closed lived on until the last ran out', async () => {
  const asked = new Asked<string, number>();
  expect(await asked.of('adb', () => Promise.resolve(1))).toEqual({ said: 1, waiting: false });
  expect(vi.getTimerCount()).toBe(0);
  await expect(asked.of('adb', () => Promise.reject(new Error('no adb')))).rejects.toThrow(
    'no adb',
  );
  expect(vi.getTimerCount()).toBe(0);
});

it('goes on after 3 s without an answer, and has it for the listing after', async () => {
  const asked = new Asked<string, number>();
  let answer: (said: number) => void = () => undefined;
  const slow = asked.of('simctl', () => new Promise<number>((done) => (answer = done)));
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await slow).toEqual({ waiting: true });
  answer(2);
  const next = asked.of('simctl', () => Promise.reject(new Error('asked twice')));
  await vi.advanceTimersByTimeAsync(0);
  expect(await next).toEqual({ said: 2, waiting: false });
  expect(vi.getTimerCount()).toBe(0);
});
