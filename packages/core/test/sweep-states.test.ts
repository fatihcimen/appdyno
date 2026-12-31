import { describe, expect, it } from 'vitest';
import { viewerSource } from '@appdyno/testing/viewer-sources.js';
import type { MirrorState } from '../src/mirror/state.js';
import { statusOrder } from '../src/mirror/viewer-orders.js';

/** The state each card of the sweep's pictures is of. `seen`: its picture stood in the window before. */
const STATES: Record<string, { state: MirrorState; seen?: boolean }> = {
  connecting: { state: { state: 'connecting' } },
  reconnecting: { state: { state: 'reconnecting', attempt: 2 } },
  locked: { state: { state: 'waiting', need: 'locked' } },
  asleep: { state: { state: 'waiting', need: 'asleep' } },
  'not trusted': { state: { state: 'waiting', need: 'not-trusted' } },
  paused: { state: { state: 'paused' } },
  'stopped after its tries': {
    state: { state: 'stopped', why: 'no picture after 10 tries: it is locked', need: 'locked' },
  },
  gone: { state: { state: 'waiting', need: 'not-connected' }, seen: true },
  'shut down': { state: { state: 'waiting', need: 'simulator-off' } },
};

describe("the sweep's pictures of a device's states", () => {
  it('tell the window what a session tells it, the need among it, by which a card has its mark and its button', () => {
    const rows = viewerSource('SelfTestSweepStates.m').matchAll(
      /@"state: ([^"]+)": status\(@"([^"]*)", @"([^"]*)", @"([^"]*)", (?:nil|@"([^"]*)")\)/g,
    );
    const shown = Object.fromEntries(
      [...rows].map(([, card = '', state, title, fix, need]) => [
        card,
        { op: 'status', state, title, fix, ...(need && { need }) },
      ]),
    );
    const told = Object.entries(STATES).map(([card, s]) => [card, statusOrder(s.state, s.seen)]);
    expect(shown).toEqual(Object.fromEntries(told));
  });
});
