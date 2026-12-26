import { decodePng, encodePng, type Image } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { fitted } from '../src/smaller.js';

/** A picture whose left half is black and right half white. */
const halves = (width: number, height: number, channels: 3 | 4 = 4): Image => ({
  width,
  height,
  channels,
  data: Uint8Array.from({ length: width * height * channels }, (_, i) =>
    Math.floor(i / channels) % width < width / 2 ? 0 : 255,
  ),
});

describe("a phone's picture, made as small as it was asked for", () => {
  it('has its longest side at most that long, its shape kept, each pixel the mean of those it stands for', () => {
    for (const channels of [3, 4] as const) {
      const small = decodePng(fitted(encodePng(halves(300, 600, channels)), 200));
      expect(small).toMatchObject({ width: 100, height: 200, channels });
      const row = [...(small?.data ?? [])].filter((_, i) => i % channels === 0).slice(0, 100);
      expect(row.slice(0, 50).every((v) => v === 0)).toBe(true);
      expect(row.slice(50).every((v) => v === 255)).toBe(true);
    }
    // between two pixels of the smaller one, half of each
    expect(decodePng(fitted(encodePng(halves(300, 300)), 101))?.data[50 * 4]).toBeCloseTo(127, -1);
  });

  it('is as it came where it is small enough, no size was asked for, or it cannot be read', () => {
    const png = encodePng(halves(30, 60));
    expect(fitted(png, 60)).toBe(png);
    expect(fitted(png, undefined)).toBe(png);
    const other = Buffer.from('no picture');
    expect(fitted(other, 10)).toBe(other);
  });
});
