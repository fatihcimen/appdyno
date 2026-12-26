import { describe, expect, it } from 'vitest';
import {
  cutDown,
  hexOf,
  linear,
  luminance,
  must,
  P3_TO_SRGB,
  pictureOf,
  profileOf,
  ratioOf,
  readIcc,
  toSrgb,
  type Rgb,
} from '../../src/index.js';
import { chunk, displayP3, icc, P3_COLORANTS, png8, SRGB_PARA, tagged } from './pictures.js';

const SRGB_D50 = [
  [0.436066, 0.222488, 0.013916],
  [0.385147, 0.716873, 0.097076],
  [0.143066, 0.060608, 0.714096],
];
const srgbTable = { table: Array.from({ length: 1024 }, (_, k) => linear(k / 1023)) };
const grey = (v: number): Rgb => [linear(v / 255), linear(v / 255), linear(v / 255)];

describe('an ICC profile', () => {
  it("reads the iPhone capture's: Display P3's colorants, sRGB's curve as parametric type 3", () => {
    const m = must(readIcc(displayP3()), 'a matrix profile');
    m.colorants.forEach((xyz, k) =>
      xyz.forEach((v, j) => expect(v).toBeCloseTo(must(P3_COLORANTS[k]?.[j], 'a number'), 4)),
    );
    for (const c of m.curves) {
      expect('para' in c && c.para.length).toBe(5);
      if ('para' in c) c.para.forEach((v, k) => expect(v).toBeCloseTo(SRGB_PARA[k] ?? NaN, 4));
    }
    expect(profileOf({ icc: displayP3() })).toBe('Display P3');
  });

  it("knows sRGB's colorants with a table for its curve, as the system's sRGB profile has", () => {
    expect(profileOf({ icc: icc(SRGB_D50, srgbTable) })).toBe('sRGB');
  });

  it('reads no other: a LUT, another curve, other colorants, a profile that is not one', () => {
    const lut = icc(P3_COLORANTS, SRGB_PARA, { A2B0: Buffer.alloc(32) });
    expect(readIcc(lut)).toBeUndefined();
    expect(profileOf({ icc: lut })).toBe('unknown');
    // gamma 2.2 as type 3, which sRGB's is not
    expect(profileOf({ icc: icc(P3_COLORANTS, [2.2, 1, 0, 0, 0]) })).toBe('unknown');
    const wider = SRGB_D50.map(([x = 0, y = 0, z = 0]) => [x + 0.01, y, z]);
    expect(profileOf({ icc: icc(wider, srgbTable) })).toBe('unknown');
    expect(profileOf({ icc: Buffer.alloc(0) })).toBe('unknown');
  });
});

describe("a picture's profile", () => {
  it('is cICP first, then iCCP, then the sRGB chunk, and untagged with none', () => {
    expect(profileOf({ cicp: [1, 13, 0, 1] })).toBe('sRGB');
    expect(profileOf({ cicp: [12, 13, 0, 1], icc: icc(SRGB_D50, srgbTable) })).toBe('Display P3');
    // PQ's transfer: no ratio of WCAG's is read from it
    expect(profileOf({ cicp: [9, 16, 0, 1] })).toBe('unknown');
    expect(profileOf({ cicp: [1, 13, 0, 0] })).toBe('unknown');
    expect(profileOf({ srgb: true })).toBe('sRGB');
    expect(profileOf(undefined)).toBe('untagged');
  });

  it("is unknown untagged where gAMA or cHRM says other than sRGB's, and untagged where they say sRGB's", () => {
    const srgbChrm = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
    expect(profileOf({ gama: 45455, chrm: srgbChrm })).toBe('untagged');
    // a gamma of 1.8 (review 14: read as sRGB before)
    expect(profileOf({ gama: 55556 })).toBe('unknown');
    // Display P3's primaries
    const p3 = [31270, 32900, 68000, 32000, 26500, 69000, 15000, 6000];
    expect(profileOf({ chrm: p3 })).toBe('unknown');
    // an sRGB chunk or a profile says more than either
    expect(profileOf({ srgb: true, gama: 55556 })).toBe('sRGB');
    const words = (v: number[]) => {
      const b = Buffer.alloc(4 * v.length);
      v.forEach((n, k) => b.writeUInt32BE(n, 4 * k));
      return b;
    };
    const white = png8(8, 8, () => [255, 255, 255]);
    const of = (extra: Buffer[]) => must(pictureOf(tagged(white, extra)), 'a picture').profile;
    expect(of([chunk('gAMA', words([55556]))])).toBe('unknown');
    expect(of([chunk('cHRM', words(p3))])).toBe('unknown');
    expect(of([chunk('gAMA', words([45455])), chunk('cHRM', words(srgbChrm))])).toBe('untagged');
  });
});

describe('a colour as WCAG reads it', () => {
  it("is linear by WCAG 2.2's 0.04045, which a 16-bit sample between 0.0392 and 0.0405 meets", () => {
    for (const c of [0.0393, 0.04, 0.0404]) expect(linear(c)).toBe(c / 12.92);
    expect(linear(0.0405)).toBe(((0.0405 + 0.055) / 1.055) ** 2.4);
  });

  it("has an sRGB colour's luminance exactly by WCAG's formula, no matrix on the way", () => {
    const c: Rgb = [linear(0x6d / 255), linear(0x12 / 255), linear(0xef / 255)];
    expect(luminance(toSrgb('sRGB', c))).toBe(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
    expect(toSrgb('untagged', c)).toBe(c);
  });

  it("takes Display P3 to sRGB by the primaries' matrix, white to white, never clipped", () => {
    const spec = [
      [1.22494, -0.22494, 0],
      [-0.042057, 1.042057, 0],
      [-0.019638, -0.078636, 1.098274],
    ];
    P3_TO_SRGB.forEach((row, r) => {
      expect(row.reduce<number>((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      row.forEach((v, c) => expect(v).toBeCloseTo(spec[r]?.[c] ?? NaN, 5));
    });
    const red = toSrgb('Display P3', [1, 0, 0]);
    expect(red[0]).toBeGreaterThan(1);
    expect(red[1]).toBeLessThan(0);
  });

  it('gives the ratio whole, and a hex a person reads', () => {
    expect(ratioOf(luminance(grey(0x6d)), luminance(grey(0xef)))).toBeCloseTo(4.499948, 6);
    expect(ratioOf(1, 0)).toBe(21);
    expect(hexOf(grey(0x76))).toBe('#767676');
    expect(hexOf([1.2, -0.1, 0.5])).toMatch(/^#FF00[0-9A-F]{2}$/);
  });

  it('is said cut toward failing: never up across 3, 4.5 or 7', () => {
    for (const need of [3, 4.5, 7])
      for (const under of [1e-5, 1e-9, 1e-12]) expect(cutDown(need - under, 4)).toBeLessThan(need);
    expect(cutDown(4.49995, 4)).toBe(4.4999);
    expect(cutDown(4.5, 4)).toBe(4.5);
  });
});
