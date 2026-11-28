import { describe, expect, it } from 'vitest';
import { must, planePixels, planesFile, readPlanes, type Plane } from '../src/index.js';

const pixels = (w: number, h: number, of: number) => new Uint8Array(w * h * 4).fill(of);

describe('a file of the planes of the views', () => {
  const planes: Plane[] = [
    { at: 3, x: 16, y: 100.5, w: 4, h: 2, scale: 2, how: 'solo', pixels: pixels(4, 2, 7) },
    // made smaller to fit, and one cut from a picture of the whole window
    { at: 9, x: 0, y: 0, w: 3, h: 3, scale: 0.75, how: 'solo', pixels: pixels(3, 3, 8) },
    { at: 12, x: 40, y: 320, w: 1, h: 1, scale: 3, how: 'cut', pixels: pixels(1, 1, 9) },
  ];

  it('reads back each entry and its pixels as they were written', () => {
    const file = planesFile(planes);
    const entries = readPlanes(file);
    expect(entries).toEqual([
      { at: 3, x: 16, y: 100.5, w: 4, h: 2, scale: 2, how: 'solo', offset: 108 },
      { at: 9, x: 0, y: 0, w: 3, h: 3, scale: 0.75, how: 'solo', offset: 140 },
      { at: 12, x: 40, y: 320, w: 1, h: 1, scale: 3, how: 'cut', offset: 176 },
    ]);
    expect(file.length).toBe(180);
    expect(entries?.map((e) => [...new Set(planePixels(file, e))])).toEqual([[7], [8], [9]]);
    expect(readPlanes(planesFile([]))).toEqual([]);
  });

  it('reads none from bytes that are not such a file, another version of it, or one cut short', () => {
    const file = planesFile(planes);
    expect(readPlanes(new Uint8Array(4))).toBeUndefined();
    expect(readPlanes(new TextEncoder().encode('not a planes file at all'))).toBeUndefined();
    expect(readPlanes(file.subarray(0, file.length - 1))).toBeUndefined();
    expect(readPlanes(file.subarray(0, 50))).toBeUndefined();
    const later = file.slice();
    later[4] = 2;
    expect(readPlanes(later)).toBeUndefined();
    // a part of a larger buffer reads as the file it is
    const inside = new Uint8Array(file.length + 8);
    inside.set(file, 8);
    expect(readPlanes(inside.subarray(8))).toHaveLength(3);
  });

  it('refuses to write pixels that are not the size the plane says', () => {
    expect(() => planesFile([{ ...must(planes[0], 'a plane'), pixels: pixels(4, 1, 0) }])).toThrow(
      /4x2 with 16 bytes/,
    );
  });
});
