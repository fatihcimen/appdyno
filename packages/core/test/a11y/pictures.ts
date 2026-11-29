import { crc32, deflateSync } from 'node:zlib';
import { encodePng, type Image } from '../../src/index.js';

/** Pictures as a device's come: 16 bits a sample, a colour chunk, an ICC profile, written here so none is vendored. */

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** One chunk as a PNG holds it: its length, type, data and CRC. */
export function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export const cicp = (...v: [number, number, number, number]) => chunk('cICP', Buffer.from(v));
export const srgb = () => chunk('sRGB', Buffer.from([0]));
export const iccp = (profile: Buffer) =>
  chunk('iCCP', Buffer.concat([Buffer.from('Display P3\0\0', 'latin1'), deflateSync(profile)]));

/** A PNG with `extra` chunks just after its header, where a colour chunk goes. */
export const tagged = (png: Buffer, extra: Buffer[]) =>
  Buffer.concat([png.subarray(0, 33), ...extra, png.subarray(33)]);

/** RGB of 16 bits a sample, `rgb` giving each pixel's (0 to 65535), every row unfiltered. */
export function png16(
  w: number,
  h: number,
  rgb: (x: number, y: number) => [number, number, number],
  extra: Buffer[] = [],
) {
  const stride = w * 6 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      rgb(x, y).forEach((v, k) => raw.writeUInt16BE(v, y * stride + 1 + x * 6 + k * 2));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 16;
  ihdr[9] = 2;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    ...extra,
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An 8-bit RGB picture of `rgb`'s pixels, as a PNG. */
export function png8(w: number, h: number, rgb: (x: number, y: number) => readonly number[]) {
  const img: Image = { width: w, height: h, channels: 3, data: new Uint8Array(w * h * 3) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data.set(rgb(x, y), (y * w + x) * 3);
  return encodePng(img);
}

const s15 = (v: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(Math.round(v * 65536));
  return b;
};
const tag = (type: string, body: Buffer) =>
  Buffer.concat([Buffer.from(type, 'latin1'), Buffer.alloc(4), body]);
/** A curve as an ICC v4 profile writes it: parametric type 3's five numbers, or a table. */
const curve = (c: number[] | { table: number[] }) => {
  if (!Array.isArray(c)) {
    const t = Buffer.alloc(4 + c.table.length * 2);
    t.writeUInt32BE(c.table.length, 0);
    c.table.forEach((v, i) => t.writeUInt16BE(Math.round(v * 65535), 4 + i * 2));
    return tag('curv', t);
  }
  return tag('para', Buffer.concat([Buffer.from([0, 3, 0, 0]), ...c.map(s15)]));
};

/**
 * A matrix/TRC profile: its colorants (red, green, blue, each XYZ adapted to D50) and one curve its channels share,
 * with `more` tags beside them, as a LUT profile's `A2B0`.
 */
export function icc(
  colorants: readonly (readonly number[])[],
  trc: number[] | { table: number[] },
  more: Record<string, Buffer> = {},
) {
  const bodies: [string, Buffer][] = [
    ...(['rXYZ', 'gXYZ', 'bXYZ'] as const).map((sig, k): [string, Buffer] => [
      sig,
      tag('XYZ ', Buffer.concat((colorants[k] ?? []).map(s15))),
    ]),
    ...Object.entries(more),
  ];
  const shared = curve(trc);
  const count = bodies.length + 3;
  let at = 128 + 4 + 12 * count;
  const table = Buffer.alloc(4 + 12 * count);
  table.writeUInt32BE(count, 0);
  const data: Buffer[] = [];
  bodies.forEach(([sig, body], k) => {
    table.write(sig, 4 + 12 * k, 'latin1');
    table.writeUInt32BE(at, 8 + 12 * k);
    table.writeUInt32BE(body.length, 12 + 12 * k);
    data.push(body);
    at += body.length;
  });
  ['rTRC', 'gTRC', 'bTRC'].forEach((sig, k) => {
    const e = 4 + 12 * (bodies.length + k);
    table.write(sig, e, 'latin1');
    table.writeUInt32BE(at, e + 4);
    table.writeUInt32BE(shared.length, e + 8);
  });
  const head = Buffer.alloc(128);
  const whole = Buffer.concat([head, table, ...data, shared]);
  whole.writeUInt32BE(whole.length, 0);
  whole.writeUInt32BE(0x04000000, 8);
  whole.write('mntrRGB XYZ ', 12, 'latin1');
  whole.write('acsp', 36, 'latin1');
  return whole;
}

/** The iPhone capture's profile (a11y-core §3.1): Display P3's D50 colorants, sRGB's curve as parametric type 3. */
export const P3_COLORANTS = [
  [0.51512, 0.2412, -0.00105],
  [0.29198, 0.69225, 0.04189],
  [0.1571, 0.06657, 0.78407],
] as const;
export const SRGB_PARA = [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045];
export const displayP3 = () => icc(P3_COLORANTS, SRGB_PARA);
