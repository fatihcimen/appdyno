import type { DebugFrame, DebugThread } from '@appdyno/core';
import { JdwpError, type Jdwp } from './jdwp.js';
import { className } from './jdwp-fields.js';
import { Writer, type Reader } from './jdwp-wire.js';

const NONE = Buffer.alloc(0);

/** The system's code, and the libraries every app is built on: what is left is the app's own, or one it chose. */
const SYSTEM =
  /^(android|androidx|com\.android|com\.google\.android|dalvik|java|javax|jdk|kotlin|kotlinx|libcore|sun)\./;

/** A place in the VM's code: a type, a method of it, and how far in the method. */
type Place = { type: bigint; method: bigint; index: bigint };
type Held = { id: bigint; name: string; calls: Place[] };

/** What a VM's threads are in, by its debugger's connection: it calls none of the app's code. */
export class StackReader {
  private readonly types = new Map<bigint, Promise<string>>();
  private readonly sources = new Map<bigint, Promise<string | undefined>>();
  private readonly methods = new Map<bigint, Promise<Map<bigint, string>>>();
  private readonly lines = new Map<string, Promise<[bigint, number][]>>();

  constructor(private readonly j: Jdwp) {}

  private ask(set: number, cmd: number, what: string, ...ids: bigint[]) {
    const w = new Writer();
    for (const id of ids) w.id(id);
    return this.j.send(set, cmd, ids.length > 0 ? w.done() : NONE, what);
  }

  /** The calls a held thread is in, the innermost first. */
  private async callsOf(thread: bigint): Promise<Place[]> {
    const all = new Writer().id(thread).i32(0).i32(-1).done();
    const r = await this.j.send(11, 6, all, "a thread's frames");
    return Array.from({ length: r.i32() }, () => {
      r.id();
      r.u8();
      return { type: r.id(), method: r.id(), index: r.id() };
    });
  }

  /** Every thread, the main one first, with the app held for as long as reading their calls takes and no longer. */
  async threads(): Promise<Held[]> {
    await this.ask(1, 8, 'Suspend');
    const read = await this.held().finally(() => this.ask(1, 9, 'Resume'));
    const main = read.findIndex((t) => t.name === 'main');
    return main < 0 ? read : [...read.splice(main, 1), ...read];
  }

  private async held() {
    const r = await this.ask(1, 4, 'AllThreads');
    const ids = Array.from({ length: r.i32() }, () => r.id());
    const read = await Promise.all(
      ids.map(async (id) => {
        try {
          const [name, calls] = await Promise.all([
            this.ask(11, 1, "a thread's name", id).then((n) => n.str()),
            this.callsOf(id),
          ]);
          return [{ id, name, calls }];
        } catch (e) {
          // one that ended as they were listed
          if (e instanceof JdwpError) return [];
          throw e;
        }
      }),
    );
    return read.flat();
  }

  /** The calls one thread is in now, held for that alone. */
  async callsNow(thread: bigint): Promise<Place[]> {
    await this.ask(11, 2, 'a thread held', thread);
    return this.callsOf(thread).finally(() => this.ask(11, 3, 'a thread let go', thread));
  }

  /** What a type or a method is asked for once. */
  private once<K, V>(kept: Map<K, Promise<V>>, key: K, ask: () => Promise<V>) {
    let v = kept.get(key);
    if (!v) kept.set(key, (v = ask()));
    return v;
  }

  private typeName = (type: bigint) =>
    this.once(this.types, type, async () =>
      className((await this.ask(2, 1, 'Signature', type)).str()),
    );

  /** The file a type's source was in, where its build says. */
  private sourceOf = (type: bigint) =>
    this.once(this.sources, type, () =>
      this.ask(2, 7, 'SourceFile', type).then((r) => r.str(), lacking),
    );

  private methodName = async ({ type, method }: Place) => {
    const all = await this.once(this.methods, type, async () => {
      const r = await this.ask(2, 5, 'Methods', type);
      return new Map(
        Array.from({ length: r.i32() }, () => {
          const id = r.id();
          const name = r.str();
          r.str();
          r.i32();
          return [id, name] as const;
        }),
      );
    });
    return all.get(method) ?? '?';
  };

  /** The line whose code began last before the place: none of a native method, nor of one built without lines. */
  private lineOf = async ({ type, method, index }: Place) => {
    const table = await this.once(this.lines, `${type}/${method}`, () =>
      this.ask(6, 1, 'LineTable', type, method).then(linesOf, (e: unknown) => {
        lacking(e);
        return [];
      }),
    );
    return table.findLast(([from]) => from <= index)?.[1];
  };

  async frame(place: Place, index: number): Promise<DebugFrame> {
    const [type, method, file, line] = await Promise.all([
      this.typeName(place.type),
      this.methodName(place),
      this.sourceOf(place.type),
      this.lineOf(place),
    ]);
    return {
      index,
      id: index,
      name: `${type}.${method}`,
      own: !SYSTEM.test(type),
      ...(file && line !== undefined && { file, line }),
    };
  }

  async thread({ name, calls }: Held, i: number): Promise<DebugThread> {
    return {
      id: i + 1,
      name,
      main: i === 0,
      frames: await Promise.all(calls.map((c, at) => this.frame(c, at))),
    };
  }
}

/** A VM that has no such information says so by an error of its own: any other failure is one. */
function lacking(e: unknown) {
  if (e instanceof JdwpError) return undefined;
  throw e;
}

function linesOf(r: Reader): [bigint, number][] {
  r.id();
  r.id();
  const lines = Array.from({ length: r.i32() }, (): [bigint, number] => [r.id(), r.i32()]);
  return lines.toSorted(([a], [b]) => Number(a - b));
}
