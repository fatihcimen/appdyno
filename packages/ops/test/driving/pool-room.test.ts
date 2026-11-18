import { availableParallelism } from 'node:os';
import { expect, it } from 'vitest';
import { checkRoom, freeMb, mostUp, NEEDS_MB } from '../../src/pool-room.js';

it("reads this Mac's free memory, and takes one device up for each two cores", () => {
  expect(freeMb()).toBeGreaterThan(0);
  expect(mostUp()).toBe(Math.max(1, Math.floor(availableParallelism() / 2)));
});

it('refuses past the cores or the free memory, with the numbers and how to go past them', () => {
  const most = mostUp();
  expect(() => checkRoom({}, most, '--force')).not.toThrow();
  expect(() => checkRoom({}, most + 1, '--force')).toThrow(
    expect.objectContaining({
      code: 'INVALID_ARGUMENT',
      message: `${String(most + 1)} devices up would pass ${String(most)}, one for each two of this Mac's ${String(availableParallelism())} cores`,
      hint: '--force goes past it',
    }),
  );
  // more than any Mac has free
  const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;
  const need = gb(NEEDS_MB.ios + 9_999 * NEEDS_MB.android);
  let said = '';
  try {
    checkRoom({ ios: 1, android: 9_999 }, 0, 'appdyno pool up --force');
  } catch (e) {
    said = (e as Error).message;
  }
  expect(said).toMatch(
    new RegExp(
      `^10000 more need about ${need} of free memory and this Mac has \\d+\\.\\d GB \\(${gb(NEEDS_MB.ios)} a simulator, ${gb(NEEDS_MB.android)} an emulator\\); 10000 devices up would pass ${String(most)},`,
    ),
  );
});
