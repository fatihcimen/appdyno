import type { Socket } from 'node:net';
import { DeviceError } from '@appdyno/protocol';
import { ID, Reader, Writer } from './jdwp-wire.js';

const HANDSHAKE = 'JDWP-Handshake';
const HEADER = 11;
const REPLY = 0x80;

/** The events this client asks for, and the one that ends the VM. */
export const EVENT = { breakpoint: 2, vmStart: 90, vmDeath: 99 } as const;

export type JdwpEvent = { kind: number; request: number; thread: bigint };

/** What a VM refused, by JDWP's code. */
export class JdwpError extends Error {
  constructor(
    readonly code: number,
    what: string,
  ) {
    super(`JDWP error ${code} for ${what}`);
  }
}

/** How long a VM that was asked something may say nothing at all. */
const SILENCE_MS = 10_000;

/**
 * A VM that takes no more commands: ART's debugger has been seen with the very thread that runs them suspended. What it
 * was asked stays unanswered for good, and an app held for its debugger stays held.
 */
export class DebuggerSilent extends DeviceError {
  constructor(what: string) {
    super(
      'TIMEOUT',
      `the app stopped answering its debugger: no answer to ${what} in ${SILENCE_MS / 1000} s`,
      'stop the app and launch it again: its next start has a new debugger',
    );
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
  private silence: NodeJS.Timeout | undefined;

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
      // a stream reset at the handshake, as adb's of a process another debugger holds, closes after: its close says so
      socket.on('error', () => undefined);
      socket.write(HANDSHAKE);
      socket.resume();
    });
  }

  /** Ends the connection where nothing comes for SILENCE_MS while an answer is owed: from now, at each word of the VM. */
  private listen() {
    clearTimeout(this.silence);
    this.silence = undefined;
    if (this.ended || this.pending.size === 0) return;
    this.silence = setTimeout(() => {
      const [first] = this.pending.values();
      this.end(new DebuggerSilent(first?.what ?? 'a command'));
      this.socket.destroy();
    }, SILENCE_MS);
  }

  private end(e: Error) {
    this.ended ??= e;
    clearTimeout(this.silence);
    for (const p of this.pending.values()) p.reject(this.ended);
    this.pending.clear();
    for (const w of this.waiting.splice(0)) w.reject(this.ended);
  }

  private feed(d: Buffer) {
    this.held = Buffer.concat([this.held, d]);
    while (this.held.length >= HEADER) {
      const length = this.held.readUInt32BE(0);
      if (this.held.length < length) break;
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
    this.listen();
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

  /** A command's answer, its data to read; what it is for names it in a refusal. */
  send(set: number, cmd: number, data: Buffer, what: string): Promise<Reader> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.next++;
    const head = Buffer.alloc(HEADER);
    head.writeUInt32BE(HEADER + data.length, 0);
    head.writeUInt32BE(id, 4);
    head.writeUInt8(set, 9);
    head.writeUInt8(cmd, 10);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, what });
      if (!this.silence) this.listen();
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
