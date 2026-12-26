import { vi } from 'vitest';
import type { TcpConnection } from '../ipstack.js';

/** A service's connection, for the tests of what goes over it. */

/** An HTTP/2 frame, as a service's connection carries one. */
export const http2 = (type: number, flags: number, stream: number, p: Buffer = Buffer.alloc(0)) => {
  const h = Buffer.alloc(9);
  h.writeUIntBE(p.length, 0, 3);
  h[3] = type;
  h[4] = flags;
  h.writeUInt32BE(stream, 5);
  return Buffer.concat([h, p]);
};

/** One connection to a service: what was written to it, and what it is fed. */
export function fakeConnection() {
  const written: Buffer[] = [];
  let data: (d: Buffer) => void = () => undefined;
  let closed: (why: string) => void = () => undefined;
  const connection = {
    write: (b: Buffer) => written.push(b),
    onData: (l: typeof data) => (data = l),
    onClose: (l: typeof closed) => (closed = l),
    close: vi.fn(),
  } as unknown as TcpConnection;
  return { connection, written, feed: (d: Buffer) => data(d), end: (w: string) => closed(w) };
}

/** The frames of everything written, past the preface. */
export function framesOf(written: Buffer[]) {
  let b = Buffer.concat(written);
  if (b.toString('latin1', 0, 3) === 'PRI') b = b.subarray(24);
  const out: { type: number; flags: number; stream: number; payload: Buffer }[] = [];
  while (b.length >= 9) {
    const n = b.readUIntBE(0, 3);
    out.push({
      type: b.readUInt8(3),
      flags: b.readUInt8(4),
      stream: b.readUInt32BE(5),
      payload: b.subarray(9, 9 + n),
    });
    b = b.subarray(9 + n);
  }
  return out;
}
