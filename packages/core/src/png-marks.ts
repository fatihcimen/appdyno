import { paintRects, type Image, type PixelRect } from './png.js';

/**
 * A 5 by 7 font of what a ref is written in, `@`, `-`, digits and small letters: each glyph its rows top down, a row's
 * five pixels a digit of base 32, its high bit the left pixel.
 */
const GLYPHS: Readonly<Record<string, string>> = {
  '0': 'ehjlphe',
  '1': '4c4444e',
  '2': 'eh1248v',
  '3': 'v2421he',
  '4': '26aiv22',
  '5': 'vgu11he',
  '6': '68guhhe',
  '7': 'v124888',
  '8': 'ehhehhe',
  '9': 'ehhf12c',
  a: '00e1fhf',
  b: 'ggmphhu',
  c: '00egghe',
  d: '11djhhf',
  e: '00ehvge',
  f: '698s888',
  g: '0fhhf1e',
  h: 'ggmphhh',
  i: '4044444',
  j: '20622ic',
  k: 'ggikoki',
  l: 'c44444e',
  m: '00qllhh',
  n: '00mphhh',
  o: '00ehhhe',
  p: '00uhugg',
  q: '00fhf11',
  r: '00mpggg',
  s: '00ege1u',
  t: '88s8896',
  u: '00hhhjd',
  v: '00hhha4',
  w: '00hhlla',
  x: '00ha4ah',
  y: '00hhf1e',
  z: '00v248v',
  '-': '000v000',
  '@': 'eh1dlle',
};

/** A glyph's pixels across and down, and the gap after it and round the words, in the font's own pixels. */
const GLYPH_W = 5;
const GLYPH_H = 7;
const PAD = 1;

/** Whether a glyph's pixel at column `x`, row `y` is ink; a character it has no glyph for is blank. */
export const glyphInk = (char: string, x: number, y: number) =>
  (parseInt(GLYPHS[char]?.[y] ?? '0', 32) >> (GLYPH_W - 1 - x)) & 1;

/** The size of `text` drawn at `scale` with its ground round it, in pixels. */
export const textSize = (text: string, scale: number) => ({
  w: (text.length * (GLYPH_W + PAD) + PAD) * scale,
  h: (GLYPH_H + 2 * PAD) * scale,
});

type Rgb = [number, number, number];

/** `text` on a ground of its own, its top left at `x`,`y`, each of the font's pixels `scale` pixels square; in place. */
export function drawText(
  img: Image,
  text: string,
  x: number,
  y: number,
  scale: number,
  ink: Rgb,
  ground: Rgb,
) {
  const { w, h } = textSize(text, scale);
  paintRects(img, [{ x, y, w, h }], ground);
  const dots: PixelRect[] = [];
  // a ref is ASCII alone: a character a code unit
  for (let i = 0; i < text.length; i++)
    for (let row = 0; row < GLYPH_H; row++)
      for (let col = 0; col < GLYPH_W; col++)
        if (glyphInk(text.charAt(i), col, row))
          dots.push({
            x: x + (PAD + i * (GLYPH_W + PAD) + col) * scale,
            y: y + (PAD + row) * scale,
            w: scale,
            h: scale,
          });
  paintRects(img, dots, ink);
}

/** A rect's outline `width` pixels thick, inside it; in place. */
export function strokeRect(img: Image, r: PixelRect, width: number, rgb: Rgb) {
  paintRects(
    img,
    [
      { x: r.x, y: r.y, w: r.w, h: width },
      { x: r.x, y: r.y + r.h - width, w: r.w, h: width },
      { x: r.x, y: r.y, w: width, h: r.h },
      { x: r.x + r.w - width, y: r.y, w: width, h: r.h },
    ],
    rgb,
  );
}

/** The part of the image a rect covers, cut to the image, as RGB: an alpha a screen never uses costs a quarter of the bytes. */
export function cropImage(img: Image, r: PixelRect): Image {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const width = Math.max(0, Math.min(img.width, Math.ceil(r.x + r.w)) - x0);
  const height = Math.max(0, Math.min(img.height, Math.ceil(r.y + r.h)) - y0);
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = ((y0 + y) * img.width + x0 + x) * img.channels;
      data.set(img.data.subarray(from, from + 3), (y * width + x) * 3);
    }
  return { width, height, channels: 3, data };
}
