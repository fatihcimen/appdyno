import { AsyncLocalStorage } from 'node:async_hooks';
import type { DeviceQueue } from '@appdyno/core';

/** The queue a call that acts holds: what it calls in turn, a step's op, runs within it, not after it. */
export const holding = new AsyncLocalStorage<DeviceQueue>();

/**
 * `work` once the actions this client sent before it have ended, holding their turn meanwhile, or at once within a call
 * that holds it, as a step's: what a call that only waits takes for its start is the screen those actions left.
 */
export const afterActions = <T>(queue: DeviceQueue, work: () => Promise<T>): Promise<T> =>
  holding.getStore() === queue ? work() : queue.run(() => holding.run(queue, work));
