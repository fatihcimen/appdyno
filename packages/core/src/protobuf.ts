/**
 * A protobuf message read with no schema, by its wire format alone: each field by its number, and its value by its
 * wire type. What a field means is the schema's to say, so a value is what its bytes most likely are, and the printed
 * form says no more than that: `1:"abc" 2{1:5} 3:<0a1b>`.
 */

/** A field's value: a varint or a fixed integer, a fixed one that reads as a float, a text, bytes, or a message. */
export type ProtoValue = bigint | number | string | Uint8Array | ProtoField[];
export type ProtoField = { n: number; value: ProtoValue };

/** A message within a message is followed to here: deeper is its bytes. */
const MAX_DEPTH = 16;
/** Bytes that are neither a text nor a message are shown to here, in hex. */
const HEX_BYTES = 24;
/** A text has none of these: bytes that hold one are a message, or bytes. */
// eslint-disable-next-line no-control-regex
const NOT_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
/** A tab or the end of a line, which a text may hold, and which a message's first field begins with as well. */
const SPACING = /[\t\n\r]/;

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** Bytes as the text they are, where they are one: whole UTF-8 with no control character in it. */
function textOf(bytes: Uint8Array) {
  try {
    const text = utf8.decode(bytes);
    return NOT_TEXT.test(text) ? undefined : text;
  } catch {
    return undefined;
  }
}

/** A fixed number as a float where that reads as one a person would write, else as the integer its bytes are. */
const likely = <T extends number | bigint>(float: number, whole: T) =>
  Number.isFinite(float) && (float === 0 || (Math.abs(float) >= 1e-6 && Math.abs(float) <= 1e15))
    ? float
    : whole;

/**
 * A length-delimited field's bytes as what they most likely are. A text first, where every byte is of a printable
 * character: a message made of those alone is rare, and a short name read as a message is a wrong answer seen often.
 * Then a message, where the bytes are one whole and it has a field: a message whose first field is a long text begins
 * with the byte that ends a line, so a text with a tab or a line's end in it comes only after that. Else the bytes.
 */
function delimited(bytes: Uint8Array, depth: number): ProtoValue {
  const text = textOf(bytes);
  if (text !== undefined && !SPACING.test(text)) return text;
  const inner = depth < MAX_DEPTH ? read(bytes, depth + 1) : undefined;
  if (inner?.whole && inner.fields.length > 0) return inner.fields;
  return text ?? bytes;
}

/** The fields of a message as far as its bytes read as one, and whether they did to their end. */
function read(bytes: Uint8Array, depth: number): { fields: ProtoField[]; whole: boolean } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fields: ProtoField[] = [];
  let at = 0;
  /** A varint from `at`, of ten bytes at most; none where the bytes end inside it. */
  const varint = () => {
    let value = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = bytes[at];
      if (byte === undefined) return undefined;
      at++;
      value |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) return BigInt.asUintN(64, value);
    }
    return undefined;
  };
  while (at < bytes.length) {
    const tag = varint();
    // a field's number is 1 to 2^29 - 1
    if (tag === undefined || tag > 0xffff_ffffn || tag >> 3n === 0n)
      return { fields, whole: false };
    const type = Number(tag & 7n);
    let value: ProtoValue | undefined;
    if (type === 0) value = varint();
    else if (type === 1 && at + 8 <= bytes.length) {
      value = likely(view.getFloat64(at, true), view.getBigUint64(at, true));
      at += 8;
    } else if (type === 5 && at + 4 <= bytes.length) {
      value = likely(Number(view.getFloat32(at, true).toPrecision(7)), view.getUint32(at, true));
      at += 4;
    } else if (type === 2) {
      const size = varint();
      if (size !== undefined && size <= BigInt(bytes.length - at)) {
        value = delimited(bytes.subarray(at, at + Number(size)), depth);
        at += Number(size);
      }
    }
    // a group, a wire type there is none of, or a value the bytes end inside
    if (value === undefined) return { fields, whole: false };
    fields.push({ n: Number(tag >> 3n), value });
  }
  return { fields, whole: true };
}

const hex = (bytes: Uint8Array) =>
  `<${Array.from(bytes.subarray(0, HEX_BYTES), (b) => b.toString(16).padStart(2, '0')).join('')}${bytes.length > HEX_BYTES ? `… ${bytes.length} B` : ''}>`;

/** Fields in the compact form: each as `number:value`, a text quoted, bytes in hex, a message in braces. */
export const protoPrint = (fields: ProtoField[]): string =>
  fields
    .map(({ n, value }) =>
      Array.isArray(value)
        ? `${n}{${protoPrint(value)}}`
        : `${n}:${typeof value === 'string' ? JSON.stringify(value) : value instanceof Uint8Array ? hex(value) : String(value)}`,
    )
    .join(' ');

/**
 * The fields of bytes that are one protobuf message; none where they are not. `cut`: the bytes are the first of a
 * longer message, as a body kept to a cap is, and the fields that came whole are given.
 */
export function protoFields(bytes: Uint8Array, cut = false): ProtoField[] | undefined {
  const { fields, whole } = read(bytes, 0);
  return whole || (cut && fields.length > 0) ? fields : undefined;
}

/** A message in the compact form, `{}` for one with no field, and `…` after one that was cut; none where it is none. */
export function protoText(bytes: Uint8Array, cut = false): string | undefined {
  const fields = protoFields(bytes, cut);
  if (!fields) return undefined;
  const text = fields.length > 0 ? protoPrint(fields) : '{}';
  return cut && !read(bytes, 0).whole ? `${text} …` : text;
}
