import type { Socket } from 'node:net';
import { DeviceError } from '@appdyno/protocol';

const HANDSHAKE = 'JDWP-Handshake';
/** ART's ids are all eight bytes long: IDSizes is asked, and a VM that says otherwise is refused. */
const ID = 8;
const HEADER = 11;
const REPLY = 0x80;

/** The events this client asks for, and the one that ends the VM. */
export const EVENT = { breakpoint: 2, vmStart: 90, vmDeath: 99 } as const;
/** Tags of JDWP's values. */
const TAG = { object: 76, string: 115, void: 86, int: 73, long: 74, boolean: 90 } as const;

export type JdwpEvent = { kind: number; request: number; thread: bigint };

/** A packet's data, read in order. */
class Reader {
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
  /** A tagged value: an object's id, a number, or nothing for void. */
  value(): bigint | number | undefined {
    const tag = this.u8();
    if (tag === TAG.void) return undefined;
    if (tag === TAG.int) return this.i32();
    if (tag === TAG.boolean) return this.u8();
    if (tag === TAG.long) return Number(this.b.readBigInt64BE((this.at += 8) - 8));
    return this.id();
  }
}

/** A packet's data, written in order. */
class Writer {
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

/** What a VM refused, by JDWP's code. */
export class JdwpError extends Error {
  constructor(
    readonly code: number,
    what: string,
  ) {
    super(`JDWP error ${code} for ${what}`);
  }
}

type Pending = { resolve: (r: Reader) => void; reject: (e: Error) => void; what: string };

/**
 * A debugger's connection to one VM, over a stream (adb's `jdwp:<pid>`): as much of JDWP as loading a class into the
 * app takes. Commands are sent as they are asked, and each answer goes to its own: what does not wait on another goes
 * at once.
 */
export class Jdwp {
  private next = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly events: JdwpEvent[] = [];
  private readonly waiting: { resolve: (e: JdwpEvent) => void; reject: (e: Error) => void }[] = [];
  private held = Buffer.alloc(0);
  private ended: Error | undefined;

  private constructor(private readonly socket: Socket) {
    socket.on('data', (d: Buffer) => this.feed(d));
    socket.on('error', () => undefined);
    socket.on('close', () =>
      this.end(new DeviceError('DEVICE_GONE', 'the app ended its debugger connection')),
    );
  }

  /** The handshake on a fresh stream, `rest` what was read of it already; within `timeoutMs`. */
  static open(socket: Socket, rest: Buffer = Buffer.alloc(0), timeoutMs = 5_000): Promise<Jdwp> {
    return new Promise((resolve, reject) => {
      let got = rest;
      const fail = (e: Error) => {
        clearTimeout(timer);
        socket.destroy();
        reject(e);
      };
      const timer = setTimeout(
        () => fail(new DeviceError('TIMEOUT', 'the app did not answer its debugger')),
        timeoutMs,
      );
      const onClose = () =>
        fail(new DeviceError('DEVICE_GONE', 'the app closed its debugger connection'));
      const onData = (d: Buffer) => {
        got = Buffer.concat([got, d]);
        if (got.length < HANDSHAKE.length) return;
        clearTimeout(timer);
        socket.off('data', onData);
        socket.off('close', onClose);
        if (got.toString('latin1', 0, HANDSHAKE.length) !== HANDSHAKE) {
          fail(new DeviceError('UNSUPPORTED', 'the app answered its debugger with no handshake'));
          return;
        }
        socket.pause();
        const j = new Jdwp(socket);
        j.feed(got.subarray(HANDSHAKE.length));
        socket.resume();
        resolve(j);
      };
      socket.on('data', onData);
      socket.once('close', onClose);
      socket.write(HANDSHAKE);
      socket.resume();
    });
  }

  private end(e: Error) {
    this.ended ??= e;
    for (const p of this.pending.values()) p.reject(this.ended);
    this.pending.clear();
    for (const w of this.waiting.splice(0)) w.reject(this.ended);
  }

  private feed(d: Buffer) {
    this.held = Buffer.concat([this.held, d]);
    while (this.held.length >= HEADER) {
      const length = this.held.readUInt32BE(0);
      if (this.held.length < length) return;
      const p = this.held.subarray(0, length);
      this.held = this.held.subarray(length);
      if (p.readUInt8(8) & REPLY) {
        const id = p.readUInt32BE(4);
        const w = this.pending.get(id);
        this.pending.delete(id);
        const error = p.readUInt16BE(9);
        if (error) w?.reject(new JdwpError(error, w.what));
        else w?.resolve(new Reader(p.subarray(HEADER)));
      } else if (p.readUInt8(9) === 64 && p.readUInt8(10) === 100)
        this.event(new Reader(p.subarray(HEADER)));
    }
  }

  /** A composite event's first: what this client asks for comes one at a time. */
  private event(r: Reader) {
    r.u8();
    if (r.i32() < 1) return;
    const kind = r.u8();
    const request = r.i32();
    if (kind === EVENT.vmDeath) {
      this.end(new DeviceError('APP_NOT_RUNNING', 'the app ended while its debugger was attached'));
      return;
    }
    const e = { kind, request, thread: r.id() };
    const w = this.waiting.shift();
    if (w) w.resolve(e);
    else this.events.push(e);
  }

  /** The next event, within `timeoutMs`. */
  nextEvent(timeoutMs: number): Promise<JdwpEvent> {
    const e = this.events.shift();
    if (e) return Promise.resolve(e);
    if (this.ended) return Promise.reject(this.ended);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(w), 1);
        reject(new DeviceError('TIMEOUT', `the app gave its debugger no event in ${timeoutMs} ms`));
      }, timeoutMs);
      const w = {
        resolve: (got: JdwpEvent) => {
          clearTimeout(timer);
          resolve(got);
        },
        reject: (err: Error) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.waiting.push(w);
    });
  }

  private send(set: number, cmd: number, data: Buffer, what: string): Promise<Reader> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.next++;
    const head = Buffer.alloc(HEADER);
    head.writeUInt32BE(HEADER + data.length, 0);
    head.writeUInt32BE(id, 4);
    head.writeUInt8(set, 9);
    head.writeUInt8(cmd, 10);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, what });
      this.socket.write(Buffer.concat([head, data]));
    });
  }

  private w = () => new Writer();

  async idSizes() {
    const r = await this.send(1, 7, Buffer.alloc(0), 'IDSizes');
    const sizes = [r.i32(), r.i32(), r.i32(), r.i32(), r.i32()];
    if (sizes.some((s) => s !== ID))
      throw new DeviceError(
        'UNSUPPORTED',
        `the app's VM has ids of ${sizes.join(', ')} bytes, not ART's`,
      );
  }

  /** A loaded class by its signature, as `Ljava/lang/String;`. */
  async classBySignature(sig: string) {
    const r = await this.send(1, 2, this.w().str(sig).done(), sig);
    if (r.i32() < 1) throw new DeviceError('UNSUPPORTED', `the app has no class ${sig}`);
    r.u8();
    return r.id();
  }

  /** A method of a type by its name and signature. */
  async method(type: bigint, name: string, sig: string) {
    const r = await this.send(2, 5, this.w().id(type).done(), `the methods of ${name}`);
    const n = r.i32();
    for (let i = 0; i < n; i++) {
      const id = r.id();
      const [mName, mSig] = [r.str(), r.str()];
      r.i32();
      if (mName === name && mSig === sig) return id;
    }
    throw new DeviceError('UNSUPPORTED', `the app has no method ${name}${sig}`);
  }

  /** A string made in the VM, kept from its collector. */
  async string(s: string) {
    const id = (await this.send(1, 11, this.w().str(s).done(), 'CreateString')).id();
    await this.keep(id);
    return id;
  }

  /** An object of the VM's kept from its collector until the connection ends. */
  async keep(id: bigint) {
    await this.send(9, 7, this.w().id(id).done(), 'DisableCollection');
  }

  /** A byte array made in the VM with `bytes` in it, kept from its collector. */
  async byteArray(bytes: Buffer) {
    const type = await this.classBySignature('[B');
    const r = await this.send(4, 1, this.w().id(type).i32(bytes.length).done(), 'a new array');
    r.u8();
    const array = r.id();
    await Promise.all([
      this.keep(array),
      this.send(
        13,
        3,
        this.w().id(array).i32(0).i32(bytes.length).bytes(bytes).done(),
        'SetValues',
      ),
    ]);
    return array;
  }

  /** A call's value, or its exception as a refusal. */
  private result(r: Reader, what: string) {
    const value = r.value();
    r.u8();
    const thrown = r.id();
    if (thrown) throw new DeviceError('INTERNAL', `${what} threw in the app`);
    return value;
  }

  async invokeStatic(type: bigint, thread: bigint, method: bigint, args: bigint[], what: string) {
    const data = this.w().id(type).id(thread).id(method).args(args).done();
    return this.result(await this.send(3, 3, data, what), what);
  }

  async newInstance(type: bigint, thread: bigint, method: bigint, args: bigint[], what: string) {
    const data = this.w().id(type).id(thread).id(method).args(args).done();
    const made = this.result(await this.send(3, 4, data, what), what);
    if (typeof made !== 'bigint') throw new DeviceError('INTERNAL', `${what} made nothing`);
    return made;
  }

  async invoke(
    object: bigint,
    thread: bigint,
    type: bigint,
    method: bigint,
    args: bigint[],
    what: string,
  ) {
    const data = this.w().id(object).id(thread).id(type).id(method).args(args).done();
    return this.result(await this.send(9, 6, data, what), what);
  }

  /** The type a `java.lang.Class` object is of. */
  async reflectedType(classObject: bigint) {
    const r = await this.send(17, 1, this.w().id(classObject).done(), 'ReflectedType');
    r.u8();
    return r.id();
  }

  async stringValue(id: bigint) {
    return (await this.send(10, 1, this.w().id(id).done(), 'a string')).str();
  }

  /** A breakpoint at a method's start, which holds the thread that reaches it alone: its request's id. */
  async breakpoint(type: bigint, method: bigint) {
    // kind, suspend policy (the event's thread), one modifier: a location of a class (tag 1) at index 0
    const data = this.w()
      .u8(EVENT.breakpoint)
      .u8(1)
      .i32(1)
      .u8(7)
      .u8(1)
      .id(type)
      .id(method)
      .u64(0n)
      .done();
    return (await this.send(15, 1, data, 'a breakpoint')).i32();
  }

  resume() {
    return this.send(1, 9, Buffer.alloc(0), 'Resume').then(() => undefined);
  }

  /** Lets the VM go: its requests cleared and its threads resumed, as JDWP's Dispose does; the stream closed after. */
  async dispose() {
    await this.send(1, 6, Buffer.alloc(0), 'Dispose').catch(() => undefined);
    this.socket.end();
  }

  /** The stream closed at once, as when a start fails. */
  close() {
    this.socket.destroy();
  }
}
