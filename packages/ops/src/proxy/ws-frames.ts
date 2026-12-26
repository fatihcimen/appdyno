import { BODY_CAP } from '@appdyno/core';

/** One whole message of a WebSocket: text or binary, its size, and its first bytes to the cap. */
export type SocketMessage = { type: 'text' | 'binary'; bytes: number; payload: Buffer };

const CONTINUATION = 0;
const TEXT = 1;
const BINARY = 2;
const CLOSE = 8;
const PONG = 10;
/** The longest a frame's head is: two bytes, a length of eight, a mask of four. */
const MAX_HEAD = 14;

/** A frame's head: what it is, whether it ends its message, its mask, how much it carries, and its own size. */
type Head = {
  fin: boolean;
  opcode: number;
  mask: Buffer | undefined;
  length: number;
  size: number;
};

/** A frame's head from the bytes it starts with, or undefined where they are too few. */
function headOf(b: Buffer): Head | undefined {
  if (b.length < 2) return undefined;
  const first = b.readUInt8(0);
  const second = b.readUInt8(1);
  const short = second & 0x7f;
  const extra = short === 126 ? 2 : short === 127 ? 8 : 0;
  const masked = (second & 0x80) !== 0;
  const size = 2 + extra + (masked ? 4 : 0);
  if (b.length < size) return undefined;
  const length =
    short === 126 ? b.readUInt16BE(2) : short === 127 ? Number(b.readBigUInt64BE(2)) : short;
  const mask = masked ? b.subarray(2 + extra, size) : undefined;
  return { fin: (first & 0x80) !== 0, opcode: first & 0x0f, mask, length, size };
}

/**
 * One way of a WebSocket's bytes, read as they pass on unchanged, in chunks that split frames anywhere: each message is
 * said once whole, however many frames it came in and whatever control frames came between them, with its first 64 kB
 * unmasked, and never more held. Bytes that are no WebSocket's end the reading, never the connection: from there on
 * they pass unread, said once as a binary message with none of it, so that what is kept is not taken for all that
 * passed; and nothing here throws.
 */
export class FrameReader {
  /** A head that came in parts: 14 bytes at most. */
  private start = Buffer.alloc(0);
  private head: Head | undefined;
  /** How much of the frame's payload has passed. */
  private at = 0;
  private message:
    { type: SocketMessage['type']; bytes: number; kept: Buffer[]; size: number } | undefined;
  private closing = Buffer.alloc(0);
  private lost = false;
  /** The code a close frame gave, where one came. */
  closed: number | undefined;

  constructor(private readonly said: (m: SocketMessage) => void) {}

  push(chunk: Buffer) {
    if (this.lost) return;
    let unread = chunk.length;
    try {
      unread = this.read(chunk);
    } catch {
      this.lost = true;
    }
    if (this.lost) this.said({ type: 'binary', bytes: unread, payload: Buffer.alloc(0) });
  }

  /** Reads all of it, or to the frame that is none: how much of it was left there. */
  private read(chunk: Buffer) {
    let rest = chunk;
    while (rest.length > 0) {
      if (!this.head) {
        const held = this.start.length;
        const joined = Buffer.concat([this.start, rest.subarray(0, MAX_HEAD - held)]);
        const head = headOf(joined);
        const left = rest.length;
        rest = rest.subarray(head ? head.size - held : MAX_HEAD - held);
        this.start = head ? Buffer.alloc(0) : joined;
        if (head) this.begin(head);
        if (this.lost) return left;
        continue;
      }
      const take = rest.subarray(0, this.head.length - this.at);
      this.payload(this.head, take);
      rest = rest.subarray(take.length);
      if (this.at >= this.head.length) this.end(this.head);
    }
    return 0;
  }

  /** A frame starts: a message, a part of one, or a control frame between them. */
  private begin(h: Head) {
    const data = h.opcode === TEXT || h.opcode === BINARY;
    const known = h.opcode <= BINARY || (h.opcode >= CLOSE && h.opcode <= PONG);
    // a message begun inside another, a part of none, or no frame at all: no longer in step
    if (!known || (data && this.message) || (h.opcode === CONTINUATION && !this.message)) {
      this.lost = true;
      return;
    }
    if (data)
      this.message = { type: h.opcode === TEXT ? 'text' : 'binary', bytes: 0, kept: [], size: 0 };
    this.head = h;
    this.at = 0;
    if (h.length === 0) this.end(h);
  }

  /** Bytes of the frame's payload: a message's kept to the cap, unmasked; a close frame's first two, its code. */
  private payload(h: Head, b: Buffer) {
    const m = h.opcode <= BINARY ? this.message : undefined;
    const room = h.opcode === CLOSE ? 2 - this.closing.length : m ? BODY_CAP - m.size : 0;
    const part = Buffer.from(b.subarray(0, Math.max(0, room)));
    if (h.mask)
      for (let i = 0; i < part.length; i++)
        part.writeUInt8(part.readUInt8(i) ^ h.mask.readUInt8((this.at + i) % 4), i);
    if (h.opcode === CLOSE) this.closing = Buffer.concat([this.closing, part]);
    if (m) {
      m.kept.push(part);
      m.size += part.length;
      m.bytes += b.length;
    }
    this.at += b.length;
  }

  /** A frame ends: the message it was the last part of is said; a close frame's code is kept. */
  private end(h: Head) {
    this.head = undefined;
    if (h.opcode === CLOSE)
      this.closed = this.closing.length === 2 ? this.closing.readUInt16BE(0) : 1005;
    const m = this.message;
    if (h.opcode > BINARY || !h.fin || !m) return;
    this.message = undefined;
    this.said({ type: m.type, bytes: m.bytes, payload: Buffer.concat(m.kept) });
  }
}
