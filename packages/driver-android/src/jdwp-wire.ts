/** ART's ids are all eight bytes long: IDSizes is asked, and a VM that says otherwise is refused. */
export const ID = 8;

/** Tags of JDWP's values. */
export const TAG = { object: 76, string: 115, void: 86, int: 73, long: 74, boolean: 90 } as const;

/** What a value of each primitive tag takes on the wire: byte, char, double, float, int, long, short, boolean. */
const WIDTH: Partial<Record<number, number>> = {
  66: 1,
  67: 2,
  68: 8,
  70: 4,
  73: 4,
  74: 8,
  83: 2,
  90: 1,
};

/** A value as read: an object's id, a number, a long as a number, nothing for void. */
export type Value = bigint | number | undefined;

/** A packet's data, read in order. */
export class Reader {
  private at = 0;
  constructor(private readonly b: Buffer) {}

  u8() {
    return this.b.readUInt8(this.at++);
  }
  i32() {
    const v = this.b.readInt32BE(this.at);
    this.at += 4;
    return v;
  }
  id() {
    const v = this.b.readBigUInt64BE(this.at);
    this.at += ID;
    return v;
  }
  str() {
    const n = this.b.readUInt32BE(this.at);
    const s = this.b.toString('utf8', this.at + 4, this.at + 4 + n);
    this.at += 4 + n;
    return s;
  }
  /** A tagged value. */
  value(): Value {
    return this.of(this.u8());
  }
  /** A value of a tag already read, as an array of primitives holds them: an object's id where it is no primitive. */
  of(tag: number): Value {
    if (tag === TAG.void) return undefined;
    const width = WIDTH[tag];
    if (width === undefined) return this.id();
    const at = this.at;
    this.at += width;
    switch (tag) {
      case 66:
        return this.b.readInt8(at);
      case 67:
        return this.b.readUInt16BE(at);
      case 68:
        return this.b.readDoubleBE(at);
      case 70:
        return this.b.readFloatBE(at);
      case 74:
        return Number(this.b.readBigInt64BE(at));
      case 83:
        return this.b.readInt16BE(at);
      case 90:
        return this.b.readUInt8(at);
      default:
        return this.b.readInt32BE(at);
    }
  }
  /** An array's region: each value tagged where it holds objects, bare where it holds primitives. */
  region(): Value[] {
    const tag = this.u8();
    const n = this.i32();
    const bare = WIDTH[tag] !== undefined;
    return Array.from({ length: n }, () => (bare ? this.of(tag) : this.value()));
  }
}

/** A packet's data, written in order. */
export class Writer {
  private readonly parts: Buffer[] = [];

  u8(v: number) {
    this.parts.push(Buffer.from([v]));
    return this;
  }
  i32(v: number) {
    const b = Buffer.alloc(4);
    b.writeInt32BE(v);
    this.parts.push(b);
    return this;
  }
  id(v: bigint) {
    const b = Buffer.alloc(ID);
    b.writeBigUInt64BE(v);
    this.parts.push(b);
    return this;
  }
  u64(v: bigint) {
    return this.id(v);
  }
  str(s: string) {
    const b = Buffer.from(s, 'utf8');
    return this.i32(b.length).bytes(b);
  }
  bytes(b: Buffer) {
    this.parts.push(b);
    return this;
  }
  /** Ids, their count first. */
  ids(list: bigint[]) {
    this.i32(list.length);
    for (const v of list) this.id(v);
    return this;
  }
  /** A call's arguments, each an object by its id (0n is null); then its options, none. */
  args(list: bigint[]) {
    this.i32(list.length);
    for (const a of list) this.u8(TAG.object).id(a);
    return this.i32(0);
  }
  done() {
    return Buffer.concat(this.parts);
  }
}
