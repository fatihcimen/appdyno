/**
 * One view's own pixels in a planes file: `at` its index in the views read, `x`,`y` where the picture's top left is on
 * the screen in tap units, `w`,`h` the picture's size in pixels, `scale` its pixels to a tap unit (less than the
 * screen's where it was made smaller to fit), and `offset` where its pixels start in the file.
 */
export type PlaneEntry = {
  at: number;
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  /** `solo`: drawn alone, with what it holds hidden; `cut`: cut from a picture of all that is drawn there. */
  how: 'solo' | 'cut';
  offset: number;
};

/** What a device answers a request for planes: the file, of this user's alone, and what is in it. */
export type ViewPlanes = { file: string; planes: PlaneEntry[] };

/** All the planes of one read hold at most this many bytes of pixels: past it the largest are made smaller. */
export const MAX_PLANE_BYTES = 128 << 20;

const MAGIC = 'ADVP';
const VERSION = 1;
const HEAD = 12;
const ENTRY = 32;
const HOWS = ['solo', 'cut'] as const;

/** A plane to write: its entry but for where it lands, and its pixels, premultiplied BGRA, `w`×`h`×4 bytes. */
export type Plane = Omit<PlaneEntry, 'offset'> & { pixels: Uint8Array };

/**
 * A planes file's bytes, little-endian: `ADVP`, the version and the count as 32-bit integers; then an entry of 32 bytes
 * for each plane (`at` int32, `x` and `y` float32, `w` and `h` uint32, `scale` float32, `how` uint32 with 0 solo and 1
 * cut, `offset` uint32 from the start of the file); then each plane's pixels, premultiplied BGRA, a row after another.
 */
export function planesFile(planes: Plane[]): Uint8Array {
  const table = HEAD + ENTRY * planes.length;
  const out = new Uint8Array(planes.reduce((n, p) => n + p.pixels.length, table));
  const data = new DataView(out.buffer);
  out.set(new TextEncoder().encode(MAGIC));
  data.setUint32(4, VERSION, true);
  data.setUint32(8, planes.length, true);
  let offset = table;
  planes.forEach((p, i) => {
    if (p.pixels.length !== p.w * p.h * 4)
      throw new Error(`a plane of ${p.w}x${p.h} with ${p.pixels.length} bytes of pixels`);
    const at = HEAD + ENTRY * i;
    data.setInt32(at, p.at, true);
    data.setFloat32(at + 4, p.x, true);
    data.setFloat32(at + 8, p.y, true);
    data.setUint32(at + 12, p.w, true);
    data.setUint32(at + 16, p.h, true);
    data.setFloat32(at + 20, p.scale, true);
    data.setUint32(at + 24, HOWS.indexOf(p.how), true);
    data.setUint32(at + 28, offset, true);
    out.set(p.pixels, offset);
    offset += p.pixels.length;
  });
  return out;
}

/** The entries of a planes file; undefined where the bytes are not one this version reads, or are cut short. */
export function readPlanes(file: Uint8Array): PlaneEntry[] | undefined {
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < HEAD || new TextDecoder().decode(file.subarray(0, 4)) !== MAGIC)
    return undefined;
  const count = data.getUint32(8, true);
  const table = HEAD + ENTRY * count;
  if (data.getUint32(4, true) !== VERSION || file.length < table) return undefined;
  const planes: PlaneEntry[] = [];
  for (let at = HEAD; at < table; at += ENTRY) {
    const how = HOWS[data.getUint32(at + 24, true)];
    const [w, h, offset] = [12, 16, 28].map((n) => data.getUint32(at + n, true)) as [
      number,
      number,
      number,
    ];
    if (!how || offset < table || offset + w * h * 4 > file.length) return undefined;
    planes.push({
      at: data.getInt32(at, true),
      x: data.getFloat32(at + 4, true),
      y: data.getFloat32(at + 8, true),
      w,
      h,
      scale: data.getFloat32(at + 20, true),
      how,
      offset,
    });
  }
  return planes;
}

/** One plane's pixels in its file, premultiplied BGRA: a view of the bytes, not a copy. */
export const planePixels = (file: Uint8Array, p: PlaneEntry) =>
  file.subarray(p.offset, p.offset + p.w * p.h * 4);
