import { describe, expect, it, vi } from 'vitest';
import { probeSetup } from './fake-probe.js';

/** Where the first suite's clock stopped: past this Mac's, as a test's waits run its fake clock on. */
let ranTo = 0;

describe('a suite of probe tests whose clock ran on', () => {
  probeSetup();

  it('stops a minute past this Mac', () => {
    vi.advanceTimersByTime(60_000);
    ranTo = Date.now();
  });
});

describe('the next suite of probe tests in the file', () => {
  probeSetup();

  // a capture is known by when it began, and what an action kept of the last suite's is still kept
  it('starts its clock after where the last suite stopped', () => {
    expect(ranTo).toBeGreaterThan(0);
    expect(Date.now()).toBeGreaterThan(ranTo);
  });
});
