import { describe, expect, it } from 'vitest';
import { onionPicture, overlayPicture, type DesignDifference } from '../src/design/index.js';
import type { Image } from '../src/png.js';

/** A picture of one colour. */
const plain = (width: number, height: number, rgba: number[]): Image => ({
  width,
  height,
  channels: rgba.length === 4 ? 4 : 3,
  data: Uint8Array.from(
    { length: width * height * rgba.length },
    (_, i) => rgba[i % rgba.length] ?? 0,
  ),
});
const pixel = (img: Image, x: number, y: number) => [
  ...img.data.subarray((y * img.width + x) * img.channels, (y * img.width + x) * img.channels + 3),
];

describe("a comparison's pictures", () => {
  it('outlines a difference where the design has it in blue and where the screen has it in red, numbered, and nothing else', () => {
    const moved: DesignDifference = {
      kind: 'differs',
      label: 'Sign in',
      says: ['10 pt lower'],
      confidence: 'certain',
      boxes: { design: { x: 20, y: 40, w: 60, h: 20 }, screen: { x: 20, y: 50, w: 60, h: 20 } },
    };
    const screen = plain(200, 200, [0, 0, 0]);
    // two pixels a unit
    const out = overlayPicture(screen, [moved], 2);
    expect(pixel(out, 100, 80)).toEqual([30, 110, 230]);
    expect(pixel(out, 100, 139)).toEqual([214, 40, 40]);
    // the label's ground above the screen's box; inside both boxes, and the rest, as they were
    expect(pixel(out, 41, 83)).toEqual([214, 40, 40]);
    expect(pixel(out, 100, 110)).toEqual([0, 0, 0]);
    expect(pixel(out, 10, 10)).toEqual([0, 0, 0]);
    expect(out.data.some((v, i) => i % 3 === 0 && v === 255)).toBe(true);
    // the screen's picture itself is left as it was
    expect(screen.data.every((v) => v === 0)).toBe(true);
  });

  it("lays the frame's picture half over the screen's, scaled and moved as the comparison put it", () => {
    const screen = plain(8, 8, [0, 0, 0]);
    // a frame 4 units wide drawn at 2 pixels a unit, white; the screen 1 pixel a unit, the frame moved 2 down
    const onion = onionPicture(
      screen,
      { picture: plain(8, 8, [255, 255, 255]), width: 4 },
      { scale: 1, moved: { x: 0, y: 2, by: 1 } },
      1,
    );
    expect(pixel(onion, 0, 0)).toEqual([0, 0, 0]);
    expect(pixel(onion, 3, 2)).toEqual([128, 128, 128]);
    expect(pixel(onion, 3, 5)).toEqual([128, 128, 128]);
    expect(pixel(onion, 5, 3)).toEqual([0, 0, 0]);
    // where the frame draws nothing, the screen shows as it is
    const clear = onionPicture(
      screen,
      { picture: plain(8, 8, [255, 255, 255, 0]), width: 4 },
      { scale: 1, moved: { x: 0, y: 0, by: 0 } },
      1,
    );
    expect(pixel(clear, 1, 1)).toEqual([0, 0, 0]);
  });
});
