import { describe, expect, it } from 'vitest';
import { cropImage, drawText, glyphInk, strokeRect, textSize } from '../src/png-marks.js';
import { decodePng, encodePng, type Image } from '../src/png.js';

const blank = (width: number, height: number, channels: 3 | 4 = 4): Image => ({
  width,
  height,
  channels,
  data: new Uint8Array(width * height * channels).fill(128),
});
const red = (img: Image, x: number, y: number) => img.data[(y * img.width + x) * img.channels];

/** What a ref drawn at `scale` reads as, each glyph's pixels matched against every glyph's. */
function readBack(img: Image, x: number, y: number, scale: number, length: number) {
  const chars = '@-0123456789abcdefghijklmnopqrstuvwxyz';
  let text = '';
  for (let i = 0; i < length; i++) {
    const inked = (col: number, row: number) =>
      red(img, x + (1 + i * 6 + col) * scale, y + (1 + row) * scale) === 255 ? 1 : 0;
    text +=
      Array.from(chars).find((c) =>
        Array.from({ length: 35 }, (_, n) => n).every(
          (n) => glyphInk(c, n % 5, Math.floor(n / 5)) === inked(n % 5, Math.floor(n / 5)),
        ),
      ) ?? '?';
  }
  return text;
}

describe('marks drawn on a picture', () => {
  it('writes each character of a ref so that it reads back as itself, at any scale', () => {
    for (const scale of [1, 2, 3]) {
      const img = blank(200, 40);
      const ref = '@k3f9-2';
      drawText(img, ref, 4, 4, scale, [255, 255, 255], [0, 0, 0]);
      expect(readBack(img, 4, 4, scale, ref.length)).toBe(ref);
      // its ground covers its whole size, and nothing past it
      const { w, h } = textSize(ref, scale);
      expect(red(img, 4, 4)).toBe(0);
      expect(red(img, 4 + w - 1, 4 + h - 1)).toBe(0);
      expect(red(img, 4 + w, 4)).toBe(128);
    }
    // every glyph is told apart from every other
    const chars = '@-0123456789abcdefghijklmnopqrstuvwxyz';
    const shapes = new Set(
      Array.from(chars).map((c) =>
        Array.from({ length: 35 }, (_, n) => glyphInk(c, n % 5, Math.floor(n / 5))).join(''),
      ),
    );
    expect(shapes.size).toBe(chars.length);
  });

  it('outlines a rect inside its edge, and cuts a picture to a rect as RGB', () => {
    const img = blank(20, 20);
    strokeRect(img, { x: 5, y: 5, w: 10, h: 10 }, 2, [255, 0, 0]);
    expect([red(img, 5, 5), red(img, 14, 14), red(img, 7, 7), red(img, 15, 15)]).toEqual([
      255, 255, 128, 128,
    ]);
    const cut = cropImage(img, { x: 4.5, y: 4.5, w: 3, h: 30 });
    expect([cut.width, cut.height, cut.channels]).toEqual([4, 16, 3]);
    expect(red(cut, 1, 1)).toBe(255);
    // as a PNG, and back
    const back = decodePng(encodePng(cut));
    expect(back && [back.width, back.height, red(back, 1, 1)]).toEqual([4, 16, 255]);
  });
});
