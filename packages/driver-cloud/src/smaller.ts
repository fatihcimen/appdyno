import { decodePng, encodePng } from '@appdyno/core';

/**
 * A PNG with its longest side at most `maxPx`, each pixel the mean of those it stands for: the service sends the whole
 * screen, which costs who reads it several times what the other devices' pictures do. One that is small enough, or that
 * cannot be read, is as it came.
 */
export function fitted(png: Buffer, maxPx: number | undefined): Buffer {
  const from = maxPx === undefined ? null : decodePng(png);
  if (!from || !maxPx || Math.max(from.width, from.height) <= maxPx) return png;
  const { channels, data } = from;
  const scale = maxPx / Math.max(from.width, from.height);
  const width = Math.max(1, Math.round(from.width * scale));
  const height = Math.max(1, Math.round(from.height * scale));
  /** The pixels of the large picture, along one side, that pixel `i` of the small one stands for. */
  const span = (i: number, small: number, large: number) =>
    [Math.floor((i * large) / small), Math.ceil(((i + 1) * large) / small)] as const;
  const small = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) {
    const [top, bottom] = span(y, height, from.height);
    for (let x = 0; x < width; x++) {
      const [left, right] = span(x, width, from.width);
      const n = (bottom - top) * (right - left);
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let v = top; v < bottom; v++)
          for (let u = left; u < right; u++) sum += data[(v * from.width + u) * channels + c] ?? 0;
        small[(y * width + x) * channels + c] = Math.round(sum / n);
      }
    }
  }
  return encodePng({ width, height, channels, data: small });
}
