import type { Observed } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { judgeTextContrast, must, pictureOf, readContrast } from '../../src/index.js';
import { png8 } from './pictures.js';

/** The reader's cases a review found wrong, each drawn as the review's port draws it (lane B, round 2). */

type Seen = Extract<Observed, { kind: 'contrast' }>;
type Box = { x: number; y: number; w: number; h: number };
const grey = (v: number) => [v, v, v];
const read = (w: number, h: number, rgb: (x: number, y: number) => number[], region: Box) =>
  readContrast(must(pictureOf(png8(w, h, rgb)), 'a picture'), region, { x: 0, y: 0, w, h });
const seen = (m: ReturnType<typeof read>): Seen => {
  if (typeof m === 'string') throw new Error(`no contrast read: ${m}`);
  return m;
};
const outcome = (m: Seen) => {
  const j = judgeTextContrast(m, 16);
  return j === 'passed' ? 'passed' : `${j.outcome} ${j.confidence}`;
};
/** A text's region in a frame 600 by 60: 16 in from its sides, its middle half. */
const LINE = { x: 16, y: 15, w: 568, h: 30 };
/** Strokes of the text every `every` columns, 3 wide, over `back` in a frame 600 by 60. */
const line = (fg: number[], back: (x: number, y: number) => number[], every = 12) =>
  read(
    600,
    60,
    (x, y) => (y >= 15 && y < 45 && x >= 20 && x < 580 && x % every < 3 ? fg : back(x, y)),
    LINE,
  );
/** A photo's 6 px blocks, each a grey from 40 to 200 by a hash of its place. */
const photo = (x: number, y: number) =>
  grey(40 + ((((Math.floor(x / 6) * 73 + Math.floor(y / 6) * 151) * 2654435761) % 2 ** 32) % 161));

describe('what the reader cannot read is said, never a pass (review 1)', () => {
  it('#EEEEEE on white is within the guard: unread, where it gave nothing', () => {
    const faint = read(
      200,
      40,
      (x, y) => (y >= 10 && y < 30 && x % 12 < 3 ? grey(0xee) : grey(255)),
      {
        x: 0,
        y: 10,
        w: 200,
        h: 20,
      },
    );
    expect(faint).toBe('unread');
  });
});

describe("a text that is the region's commonest colour (review 2 to 4)", () => {
  it('white over a photo is a range from 1.8389 to 13.009, where it read 13.198 and passed', () => {
    const m = seen(line(grey(255), photo));
    expect(m.fg).toBe('#FFFFFF');
    const [lo, hi] = must(m.bgRange, 'a range');
    expect(lo).toBeCloseTo(1.8389, 3);
    expect(hi).toBeCloseTo(13.009, 3);
    expect(outcome(m)).toBe('cantTell needs-human');
  });

  it('#767676 over #000 to #2C2C2C is a range to 4.5425 and a person’s, where it read 4.5406 and passed', () => {
    const m = seen(line(grey(0x76), (x) => grey(Math.round((0x2c * x) / 599))));
    expect(m).toMatchObject({ fg: '#767676', bg: '#030303' });
    const [lo, hi] = must(m.bgRange, 'a range');
    expect(lo).toBeCloseTo(3.2029, 3);
    expect(hi).toBeCloseTo(4.5425, 3);
    expect(outcome(m)).toBe('cantTell needs-human');
  });

  it('a range with no ring colour of 10 % spreads to 1.8389 and 13.009, where it was 5.9562 to 6.7924', () => {
    const [lo, hi] = must(seen(line(grey(255), photo, 96)).bgRange, 'a range');
    expect(lo).toBeLessThan(2);
    expect(hi).toBeGreaterThan(13);
  });

  it('a dark gradient is no plain background by an absolute 0.02: #848484 is a range to 5.5943, not 4.5912', () => {
    const m = seen(line(grey(0x84), (_, y) => grey(Math.round((0x30 * y) / 59)), 48));
    const [lo, hi] = must(m.bgRange, 'a range');
    expect(lo).toBeCloseTo(3.5797, 3);
    expect(hi).toBeCloseTo(5.5943, 3);
    expect(outcome(m)).toBe('cantTell needs-human');
  });
});

describe('a second ink (review 5 and 10)', () => {
  it('white text beside a black icon on #BDBDBD is 1.8788 for a person, where it read 11.1776 and passed', () => {
    const m = seen(
      read(
        400,
        60,
        (x, y) =>
          y >= 15 && y < 45 && x >= 30 && x < 60
            ? grey(0)
            : y >= 15 && y < 45 && x >= 80 && x % 12 < 3
              ? grey(255)
              : grey(0xbd),
        { x: 16, y: 15, w: 368, h: 30 },
      ),
    );
    expect(m.ratio).toBeCloseTo(1.8788, 3);
    expect(m.other).toMatchObject({ fg: '#000000', ratio: expect.closeTo(11.1776, 3) as number });
    expect(outcome(m)).toBe('cantTell needs-human');
  });

  it('a text 20 % #000 and 80 % #999 is 2.849 for a person, where it read 21', () => {
    const m = seen(
      read(
        600,
        40,
        (x, y) => (y >= 10 && y < 30 && x % 12 < 3 ? grey(x < 120 ? 0 : 0x99) : grey(255)),
        { x: 0, y: 10, w: 600, h: 20 },
      ),
    );
    expect(m).toMatchObject({ fg: '#999999', other: { fg: '#000000' } });
    expect(m.other?.ratio).toBeCloseTo(21, 9);
    expect(m.ratio).toBeCloseTo(2.849, 3);
    expect(outcome(m)).toBe('cantTell needs-human');
  });

  it('a caret or an emoji beside black text is a person’s, where it failed at 4.017 and 1.5004', () => {
    const field = (x: number, y: number) =>
      y >= 12 && y < 36 && x >= 70 && x < 72
        ? [0, 0x7a, 0xff]
        : y >= 12 && y < 36 && x >= 20 && x < 60 && x % 12 < 3
          ? grey(0)
          : grey(255);
    const caret = seen(read(300, 48, field, { x: 18, y: 12, w: 264, h: 24 }));
    expect(caret.ratio).toBeCloseTo(4.017, 3);
    expect(caret.other?.ratio).toBeCloseTo(21, 9);
    expect(outcome(caret)).toBe('cantTell needs-human');
    const face = (x: number, y: number) =>
      (x - 255) ** 2 + (y - 20) ** 2 <= 4 ? [0x66, 0x45, 0] : [0xff, 0xcc, 0x4d];
    const emoji = seen(
      read(
        300,
        40,
        (x, y) =>
          y >= 10 && y < 30 && x >= 240 && x < 270
            ? face(x, y)
            : y >= 10 && y < 30 && x < 240 && x % 12 < 3
              ? grey(0)
              : grey(255),
        { x: 0, y: 10, w: 300, h: 20 },
      ),
    );
    expect(emoji.ratio).toBeCloseTo(1.5004, 3);
    expect(outcome(emoji)).toBe('cantTell needs-human');
  });
});
