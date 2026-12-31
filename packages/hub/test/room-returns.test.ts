import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoomReturns } from '../src/room-returns.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** The devices that stand in the room, and each that was opened anew. */
function returns(...standing: string[]) {
  const here = new Set(standing);
  const opened: string[] = [];
  const r = new RoomReturns(
    (serial) => here.has(serial),
    (serial) => void opened.push(serial),
  );
  return { r, here, opened };
}

const minutes = (n: number) => vi.advanceTimersByTime(n * 60_000);

it('opens anew a device whose mirror gave up, after a while, and later each time it gives up again', () => {
  const { r, opened } = returns('S');
  r.gaveUp('S');
  vi.advanceTimersByTime(29_000);
  expect(opened).toEqual([]);
  vi.advanceTimersByTime(1_000);
  expect(opened).toEqual(['S']);
  r.gaveUp('S');
  vi.advanceTimersByTime(59_000);
  expect(opened).toEqual(['S']);
  vi.advanceTimersByTime(1_000);
  expect(opened).toEqual(['S', 'S']);
  // it goes on for as long as the device stands there, and no more often than each five minutes
  for (let k = 0; k < 6; k++) {
    r.gaveUp('S');
    minutes(5);
  }
  expect(opened).toHaveLength(8);
});

it('begins its waits again once the picture stood for a while', () => {
  const { r, opened } = returns('S');
  for (let k = 0; k < 3; k++) {
    r.gaveUp('S');
    minutes(5);
  }
  r.live('S');
  minutes(1);
  r.gaveUp('S');
  vi.advanceTimersByTime(30_000);
  expect(opened).toHaveLength(4);
});

it('opens it at once as it is ready in the list again after it was not', () => {
  const { r, opened } = returns('S');
  r.listed(['S']);
  r.gaveUp('S');
  // listed all along: that is no return
  r.listed(['S']);
  expect(opened).toEqual([]);
  r.listed([]);
  r.listed(['S']);
  expect(opened).toEqual(['S']);
  // and its wait is over with it
  minutes(10);
  expect(opened).toEqual(['S']);
});

it('opens it at once as a person comes back to its window, and one that did not give up not at all', () => {
  const { r, opened } = returns('S', 'T');
  r.gaveUp('S');
  r.looked('T');
  r.looked('S');
  r.looked('S');
  expect(opened).toEqual(['S']);
});

it('leaves a device that no longer stands in the room, and all of them once the room ends', () => {
  const { r, here, opened } = returns('S', 'T');
  r.gaveUp('S');
  here.delete('S');
  r.gaveUp('T');
  r.end();
  minutes(10);
  r.listed([]);
  r.listed(['S', 'T']);
  expect(opened).toEqual([]);
});
