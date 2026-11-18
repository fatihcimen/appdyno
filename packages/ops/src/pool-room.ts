import { execFileSync } from 'node:child_process';
import { availableParallelism, freemem } from 'node:os';
import { onMac } from '@appdyno/core';
import type { Platform } from '@appdyno/protocol';
import { ToolError } from './tool.js';

/**
 * Free memory a booted device takes, in MB: an iPhone 17 simulator on iOS 27.2 took 3.4 to 5.9 GB of this Mac's free and
 * inactive memory across its boot or its shutdown, 3.8 the middle of five, and a read-only instance of an API 36
 * emulator 2.9 GB, on a Mac other work loaded.
 */
export const NEEDS_MB: Record<Platform, number> = { ios: 4096, android: 3072 };

/**
 * This Mac's free memory in MB: on macOS `vm_stat`'s free and inactive pages, which it hands out at once (`freemem` there
 * counts free pages alone); elsewhere what the system calls available.
 */
export function freeMb(): number {
  if (onMac()) {
    const out = execFileSync('vm_stat', { encoding: 'utf8' });
    const pages = (what: string) =>
      Number(new RegExp(`Pages ${what}:\\s+(\\d+)`).exec(out)?.[1] ?? 0);
    const page = Number(/page size of (\d+)/.exec(out)?.[1] ?? 4096);
    return Math.round(((pages('free') + pages('inactive')) * page) / 2 ** 20);
  }
  return Math.round(freemem() / 2 ** 20);
}

/** The most devices up at once for lanes: one for each two cores. */
export const mostUp = () => Math.max(1, Math.floor(availableParallelism() / 2));

const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;

/**
 * Whether this Mac has room for `adding` more devices booted beside the `up` ones it runs for lanes: refused past its
 * free memory or its cores, with the numbers, saying how `force` goes past it. A swapping Mac fails tests for no reason
 * of theirs.
 */
export function checkRoom(adding: Partial<Record<Platform, number>>, up: number, force: string) {
  const ios = adding.ios ?? 0;
  const android = adding.android ?? 0;
  const need = ios * NEEDS_MB.ios + android * NEEDS_MB.android;
  const free = need > 0 ? freeMb() : 0;
  const most = mostUp();
  const past = [
    ...(need > free
      ? [
          `${String(ios + android)} more need about ${gb(need)} of free memory and this Mac has ${gb(free)} (${gb(NEEDS_MB.ios)} a simulator, ${gb(NEEDS_MB.android)} an emulator)`,
        ]
      : []),
    ...(up + ios + android > most
      ? [
          `${String(up + ios + android)} devices up would pass ${String(most)}, one for each two of this Mac's ${String(availableParallelism())} cores`,
        ]
      : []),
  ];
  if (past.length > 0)
    throw new ToolError(past.join('; '), 'INVALID_ARGUMENT', `${force} goes past it`);
}
