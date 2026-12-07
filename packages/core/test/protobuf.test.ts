import { describe, expect, it } from 'vitest';
import { protoFields, protoText } from '../src/protobuf.js';

const bytes = (...parts: (number | number[])[]) => Uint8Array.from(parts.flat());
const ascii = (text: string) => [...Buffer.from(text, 'latin1')];

/** Field 1 the text `abc`, field 2 a message whose field 1 is 5. */
const SMALL = [0x0a, 0x03, ...ascii('abc'), 0x12, 0x02, 0x08, 0x05];

describe('a protobuf message read with no schema', () => {
  it('gives each field by its number, a text, a message within it, and prints them compactly', () => {
    expect(protoFields(bytes(SMALL))).toEqual([
      { n: 1, value: 'abc' },
      { n: 2, value: [{ n: 1, value: 5n }] },
    ]);
    expect(protoText(bytes(SMALL))).toBe('1:"abc" 2{1:5}');
    // a field given twice is there twice, as a repeated one is sent
    expect(protoText(bytes(0x08, 0x01, 0x08, 0x02))).toBe('1:1 1:2');
    expect(protoText(bytes())).toBe('{}');
  });

  it('reads a varint to its 64 bits, of as many bytes as it takes', () => {
    expect(protoText(bytes(0x18, 0xac, 0x02))).toBe('3:300');
    const most = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01];
    expect(protoText(bytes(0x20, most))).toBe('4:18446744073709551615');
    // a field's number past one byte: 1000 is the tag 8000, c0 3e
    expect(protoText(bytes(0xc0, 0x3e, 0x01))).toBe('1000:1');
    // an eleventh byte is no varint
    expect(
      protoText(
        bytes(
          0x08,
          Array.from({ length: 11 }, () => 0xff),
        ),
      ),
    ).toBeUndefined();
  });

  it('reads a fixed number as the float it looks like, else as the integer its bytes are', () => {
    expect(protoText(bytes(0x29, 0, 0, 0, 0, 0, 0, 0xf8, 0x3f))).toBe('5:1.5');
    expect(protoText(bytes(0x29, 7, 0, 0, 0, 0, 0, 0, 0))).toBe('5:7');
    expect(protoText(bytes(0x29, 0, 0, 0, 0, 0, 0, 0, 0))).toBe('5:0');
    expect(protoText(bytes(0x35, 0, 0, 0x20, 0x40))).toBe('6:2.5');
    expect(protoText(bytes(0x35, 1, 0, 0, 0))).toBe('6:1');
    // 0.1 as a float is not 0.1 past its seventh digit, and is printed as it was written
    expect(protoText(bytes(0x35, 0xcd, 0xcc, 0xcc, 0x3d))).toBe('6:0.1');
  });

  it('takes bytes for a text where they are one, for a message where they are one, else for bytes', () => {
    // two letters also read as field 13 with the value 105: a text comes first
    expect(protoText(bytes(0x0a, 0x02, ascii('hi')))).toBe('1:"hi"');
    expect(protoText(bytes(0x0a, 0x00))).toBe('1:""');
    expect(protoText(bytes(0x0a, 0x04, 0xc3, 0xa7, ascii('ay')))).toBe('1:"çay"');
    expect(protoText(bytes(0x0a, 0x03, ascii('a\nb')))).toBe('1:"a\\nb"');
    expect(protoText(bytes(0x3a, 0x03, 0x00, 0xff, 0x01))).toBe('7:<00ff01>');
    expect(
      protoText(
        bytes(
          0x3a,
          30,
          Array.from({ length: 30 }, () => 0xff),
        ),
      ),
    ).toBe(`7:<${'ff'.repeat(24)}… 30 B>`);
    // a message whose first field is a text of 32 letters begins with the byte that ends a line and a space: all
    // printable, and a message all the same
    const inner = [0x0a, 32, ...ascii('x'.repeat(32))];
    expect(protoText(bytes(0x12, inner.length, inner))).toBe(`2{1:"${'x'.repeat(32)}"}`);
  });

  it('follows a message within a message to a depth, and gives what is deeper as its bytes', () => {
    let nested = [0x08, 0x01];
    for (let i = 0; i < 20; i++) nested = [0x0a, nested.length, ...nested];
    expect(protoText(bytes(nested))).toBe(
      `${'1{'.repeat(16)}1:<0a060a040a020801>${'}'.repeat(16)}`,
    );
  });

  it('says of bytes that are no message that they are none, and never throws', () => {
    // a wire type there is none of, a group, the field 0, a text whose length runs past the end
    for (const not of [[0x0f], [0x0b, 0x0c], [0x00, 0x01], [0x0a, 0x05, 0x61, 0x62], [0x08]])
      expect(protoText(bytes(not)), String(not)).toBeUndefined();
    expect(protoFields(bytes(0xff, 0xff, 0xff))).toBeUndefined();
    for (let i = 0; i < 200; i++) {
      const noise = Array.from({ length: i % 40 }, (_, at) => (i * 73 + at * 19 + 7) % 251);
      expect(() => protoText(bytes(noise), i % 2 === 0)).not.toThrow();
    }
  });

  it('gives the fields that came whole of a message that was cut, and marks it', () => {
    const cut = bytes(0x08, 0x01, 0x0a, 0x05, 0x61);
    expect(protoText(cut)).toBeUndefined();
    expect(protoText(cut, true)).toBe('1:1 …');
    expect(protoFields(cut, true)).toEqual([{ n: 1, value: 1n }]);
    // one that came whole is not marked, and one with no whole field is none
    expect(protoText(bytes(SMALL), true)).toBe('1:"abc" 2{1:5}');
    expect(protoText(bytes(0x0a, 0x05, 0x61), true)).toBeUndefined();
  });
});
