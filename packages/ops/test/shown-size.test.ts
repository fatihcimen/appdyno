import { describe, expect, it } from 'vitest';
import { shownSize } from '../src/shown-size.js';

describe("a screen's size as the picture stands", () => {
  const own = { w: 1080, h: 2400 };

  it("is the device's own, turned to the shape of the window", () => {
    expect(shownSize(own, undefined)).toEqual(own);
    expect(shownSize(own, { w: 1080, h: 2274 })).toEqual(own);
    expect(shownSize(own, { w: 2274, h: 1080 })).toEqual({ w: 2400, h: 1080 });
    expect(shownSize(undefined, { w: 10, h: 20 })).toEqual({ w: 10, h: 20 });
  });

  it("is the window's where a display larger than the device's own came to show it, as an opened foldable's", () => {
    const closed = { w: 1248, h: 1972 };
    expect(shownSize(closed, { w: 1848, h: 2448 })).toEqual({ w: 1848, h: 2448 });
    expect(shownSize(closed, { w: 2448, h: 1848 })).toEqual({ w: 2448, h: 1848 });
  });
});
