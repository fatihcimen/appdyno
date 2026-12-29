import { describe, expect, it, vi } from 'vitest';
import type { ShownDisplay } from '../services.js';
import { Stand } from '../stand.js';

const OWN = { w: 466, h: 678, density: 3 };
// its native size is another, 1878 x 2670: an app is laid out in its bounds
const INNER: ShownDisplay = {
  displayId: 2,
  bounds: [
    [0, 0],
    [2007, 2853],
  ],
  pointScale: 3,
};

describe('how a phone driven with nothing installed stands', () => {
  it('is its own screen, upright, until it says otherwise', () => {
    const stand = new Stand(OWN, vi.fn());
    stand.now(undefined, undefined);
    expect(stand).toMatchObject({ screen: OWN, turns: 0, display: 1 });
  });

  it('is as wide as the app in front where the phone is turned, and a finger is turned back', () => {
    const stand = new Stand(OWN, vi.fn());
    stand.now(undefined, 3);
    expect(stand).toMatchObject({ screen: { w: 678, h: 466, density: 3 }, turns: 1, display: 1 });
    stand.now(undefined, 1);
    expect(stand).toMatchObject({ screen: OWN, turns: 0 });
  });

  it("is the inner display's on an iPhone Duo held open, and the cover's again once it is closed", () => {
    const stand = new Stand(OWN, vi.fn());
    stand.now(INNER, 4);
    expect(stand).toMatchObject({ screen: { w: 951, h: 669, density: 3 }, turns: 3, display: 2 });
    stand.now(
      {
        displayId: 1,
        bounds: [
          [0, 0],
          [1398, 2034],
        ],
        pointScale: 3,
      },
      1,
    );
    expect(stand).toMatchObject({ screen: OWN, turns: 0, display: 1 });
  });

  it('says that a finger now goes elsewhere, and only then', () => {
    const moved = vi.fn();
    const stand = new Stand(OWN, moved);
    stand.now(undefined, 1);
    expect(moved).not.toHaveBeenCalled();
    stand.now(INNER, 4);
    stand.now(INNER, 4);
    expect(moved).toHaveBeenCalledTimes(1);
    // no word of its turn: as it last said
    stand.now(INNER, undefined);
    stand.now(INNER, 0);
    stand.now(INNER, Number.NaN);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(stand.turns).toBe(3);
  });
});
