import type { Image, PixelRect } from '../png.js';
import { drawText, strokeRect, textSize } from '../png-marks.js';
import type { DesignBox, DesignComparison, DesignDifference } from './compare.js';

type Rgb = [number, number, number];
/** Where the screen has it, and where the design does: two hues apart for every sight, and each numbered. */
const SCREEN: Rgb = [214, 40, 40];
const DESIGN: Rgb = [30, 110, 230];
const WHITE: Rgb = [255, 255, 255];

/** A copy of a picture as RGB, to draw on. */
const rgbOf = (img: Image): Image => {
  const data = new Uint8Array(img.width * img.height * 3);
  for (let i = 0, n = img.width * img.height; i < n; i++)
    data.set(img.data.subarray(i * img.channels, i * img.channels + 3), i * 3);
  return { width: img.width, height: img.height, channels: 3, data };
};

const inPixels = (b: DesignBox, px: number): PixelRect => ({
  x: b.x * px,
  y: b.y * px,
  w: b.w * px,
  h: b.h * px,
});

/**
 * The screen's picture with each difference outlined where the screen has it and where the design has it, numbered in
 * the order listed: `px`, the picture's pixels to a unit of the screen.
 */
export function overlayPicture(
  screen: Image,
  differences: readonly DesignDifference[],
  px: number,
) {
  const out = rgbOf(screen);
  const line = Math.max(2, Math.round(px));
  const scale = Math.max(1, Math.round(px));
  differences.forEach((d, i) => {
    const marks: [DesignBox | undefined, Rgb][] = [
      [d.boxes?.design, DESIGN],
      [d.boxes?.screen, SCREEN],
    ];
    for (const [box, rgb] of marks) {
      if (!box) continue;
      const r = inPixels(box, px);
      strokeRect(out, r, line, rgb);
      const label = String(i + 1);
      drawText(out, label, r.x, Math.max(0, r.y - textSize(label, scale).h), scale, WHITE, rgb);
    }
  });
  return out;
}

/**
 * The frame's picture laid half over the screen's as the comparison put the frame on the screen, scaled and moved:
 * `px`, the screen picture's pixels to a unit of the screen; the frame's own picture is read at its own scale, its
 * width over the frame's.
 */
export function onionPicture(
  screen: Image,
  frame: { picture: Image; width: number },
  c: Pick<DesignComparison, 'scale' | 'moved'>,
  px: number,
) {
  const out = rgbOf(screen);
  const { picture } = frame;
  const per = picture.width / frame.width;
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const fx = Math.floor(((x / px - c.moved.x) / c.scale) * per);
      const fy = Math.floor(((y / px - c.moved.y) / c.scale) * per);
      if (fx < 0 || fy < 0 || fx >= picture.width || fy >= picture.height) continue;
      const from = (fy * picture.width + fx) * picture.channels;
      // half where the frame is opaque, and none where it draws nothing
      const w = (picture.channels === 4 ? (picture.data[from + 3] ?? 0) / 255 : 1) / 2;
      const at = (y * out.width + x) * 3;
      for (let k = 0; k < 3; k++)
        out.data[at + k] = Math.round(
          (out.data[at + k] ?? 0) * (1 - w) + (picture.data[from + k] ?? 0) * w,
        );
    }
  return out;
}
