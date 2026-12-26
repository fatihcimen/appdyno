import type { Jdwp } from './jdwp.js';
import { Writer, type Value } from './jdwp-wire.js';

/** A class as Java names it from its JDWP signature: `Landroid/view/View$X;` → `android.view.View$X`. */
export const className = (signature: string) =>
  signature.replace(/^L(.*);$/, '$1').replaceAll('/', '.');

/**
 * The objects of a running VM read by their fields alone, as a debugger's variables pane reads them: no method is
 * called, no thread held, so the app goes on as it was. A class's fields and supertypes are asked once.
 */
export class FieldReader {
  private readonly names = new Map<bigint, Promise<string>>();
  private readonly chains = new Map<bigint, Promise<string[]>>();
  private readonly fields = new Map<string, Promise<Map<string, bigint>>>();
  private readonly ids = new Map<string, bigint>();

  constructor(private readonly j: Jdwp) {}

  private async typeOf(object: bigint) {
    const r = await this.j.send(9, 1, new Writer().id(object).done(), 'ReferenceType');
    r.u8();
    return r.id();
  }

  private nameOf(type: bigint) {
    let name = this.names.get(type);
    if (!name) {
      name = this.j.send(2, 1, new Writer().id(type).done(), 'Signature').then((r) => {
        const n = className(r.str());
        this.ids.set(n, type);
        return n;
      });
      this.names.set(type, name);
    }
    return name;
  }

  /** The class an object is of, as Java names it: none for null. */
  async classOf(object: bigint) {
    return object ? this.nameOf(await this.typeOf(object)) : undefined;
  }

  /** The class an object is of, then each it extends: none for null. */
  async classes(object: bigint): Promise<string[]> {
    return object ? this.chainFrom(await this.typeOf(object)) : [];
  }

  /** A type's name, then its supertypes', each asked with the next one up at once. */
  private async chainFrom(type: bigint): Promise<string[]> {
    let chain = this.chains.get(type);
    if (!chain) {
      chain = (async () => {
        const [name, up] = await Promise.all([
          this.nameOf(type),
          this.j.send(3, 1, new Writer().id(type).done(), 'Superclass').then((r) => r.id()),
        ]);
        return [name, ...(up ? await this.chainFrom(up) : [])];
      })();
      this.chains.set(type, chain);
    }
    return chain;
  }

  /** The fields of classes a read will ask of, asked now beside what it waits on: one that fails says so when it is. */
  warm(classes: string[]) {
    for (const c of classes) void this.fieldsOf(c).catch(() => undefined);
  }

  /** The fields a class declares, by name, where `classes` met it, or a loaded one by its name. */
  private fieldsOf(cls: string) {
    let named = this.fields.get(cls);
    if (!named) {
      named = (async () => {
        const type =
          this.ids.get(cls) ?? (await this.j.classBySignature(`L${cls.replaceAll('.', '/')};`));
        this.ids.set(cls, type);
        const r = await this.j.send(2, 4, new Writer().id(type).done(), `the fields of ${cls}`);
        const map = new Map<string, bigint>();
        for (let i = r.i32(); i > 0; i--) {
          const id = r.id();
          map.set(r.str(), id);
          r.str();
          r.i32();
        }
        return map;
      })();
      this.fields.set(cls, named);
    }
    return named;
  }

  /**
   * Fields `cls` declares of `object`, by name, or its static ones where `object` is none; a name the class has not
   * goes unread, as a field of another release.
   */
  async read(object: bigint | undefined, cls: string, names: readonly string[]) {
    const map = await this.fieldsOf(cls);
    const asked = names.flatMap((n) => {
      const id = map.get(n);
      return id === undefined ? [] : [{ n, id }];
    });
    const got: Partial<Record<string, Value>> = {};
    if (asked.length === 0) return got;
    const ids = asked.map((a) => a.id);
    const w = new Writer();
    const data =
      object === undefined ? w.id(this.ids.get(cls) ?? 0n).ids(ids) : w.id(object).ids(ids);
    const r = await this.j.send(
      object === undefined ? 2 : 9,
      object === undefined ? 6 : 2,
      data.done(),
      cls,
    );
    const n = r.i32();
    for (let i = 0; i < n; i++) got[asked[i]?.n ?? ''] = r.value();
    return got;
  }

  /** An array's values from `first`, `length` of them. */
  async elements(array: bigint, first: number, length: number) {
    if (length <= 0) return [];
    const data = new Writer().id(array).i32(first).i32(length).done();
    return (await this.j.send(13, 2, data, 'an array')).region();
  }

  /** A string's text, or none for null. */
  text(id: Value) {
    return typeof id === 'bigint' && id ? this.j.stringValue(id) : Promise.resolve(undefined);
  }
}
