import { connect, createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { must, stackLines, whereMain } from '@appdyno/core';
import { androidDebug } from '../src/debug.js';
import { Writer } from '../src/jdwp-wire.js';

/** A method of the fake app: its class, its name, its lines from their code index on, and its source's name. */
type Method = { type: string; name: string; lines: [number, number][]; source?: string };
type Call = { method: Method; index: number };

const POLL: Method = { type: 'Landroid/os/MessageQueue;', name: 'nativePollOnce', lines: [] };
const NEXT: Method = {
  type: 'Landroid/os/MessageQueue;',
  name: 'next',
  lines: [[0, 335]],
  source: 'MessageQueue.java',
};
const SLEEP: Method = { type: 'Ljava/lang/Thread;', name: 'sleep', lines: [] };
const TOTAL: Method = {
  type: 'Ldev/shop/CartKt;',
  name: 'total',
  lines: [
    [0, 30],
    [6, 31],
    [20, 33],
  ],
  source: 'Cart.kt',
};
const NO_SOURCE: Method = { type: 'Ldev/shop/Bare;', name: 'a', lines: [] };
const METHODS = [POLL, NEXT, SLEEP, TOTAL, NO_SOURCE];
const TYPES = [...new Set(METHODS.map((m) => m.type))];
const typeId = (m: Method) => BigInt(0x100 + TYPES.indexOf(m.type));
const methodId = (m: Method) => BigInt(0x200 + METHODS.indexOf(m));

const ABSENT = 101;
const INVALID_THREAD = 10;
const servers: Server[] = [];

/**
 * A VM with these threads that answers as JDWP's specification has it, `main` anew at each look; what it was asked, and
 * whether it was ever left standing.
 * https://docs.oracle.com/en/java/javase/21/docs/specs/jdwp/jdwp-protocol.html
 */
async function vm(threads: Record<string, Call[] | 'gone'>, looks: Call[][] = []) {
  const seen: string[] = [];
  let held = 0;
  const names = Object.keys(threads);
  const answer = (cmd: string, data: Buffer): Buffer | number => {
    const w = new Writer();
    const at = (n: number) => data.readBigUInt64BE(n);
    const method = () =>
      must(
        METHODS.find((m) => methodId(m) === at(8)),
        'the method',
      );
    const type = () => TYPES[Number(at(0)) - 0x100] ?? '';
    const thread = () => names[Number(at(0)) - 1] ?? '';
    switch (cmd) {
      case '1/7':
        for (let i = 0; i < 5; i++) w.i32(8);
        return w.done();
      case '1/8':
      case '11/2':
        held++;
        return w.done();
      case '1/9':
      case '11/3':
        held--;
        return w.done();
      case '1/6':
        held = 0;
        return w.done();
      case '1/4':
        return w.ids(names.map((_, i) => BigInt(i + 1))).done();
      case '11/1':
        return threads[thread()] === 'gone' ? INVALID_THREAD : w.str(thread()).done();
      case '11/6': {
        // JDWP's 13: a thread's frames are read of one that is held alone
        if (held < 1) return 13;
        const given = threads[thread()];
        if (given === 'gone' || !given) return INVALID_THREAD;
        const calls = thread() === 'main' ? (looks.shift() ?? given) : given;
        w.i32(calls.length);
        for (const [i, { method: m, index }] of calls.entries())
          w.id(BigInt(i)).u8(1).id(typeId(m)).id(methodId(m)).u64(BigInt(index));
        return w.done();
      }
      case '2/1':
        return w.str(type()).done();
      case '2/7': {
        const source = METHODS.find((m) => m.type === type())?.source;
        const named = METHODS.find((m) => m.type === type() && m.source)?.source ?? source;
        return named ? w.str(named).done() : ABSENT;
      }
      case '2/5': {
        const of = METHODS.filter((m) => m.type === type());
        w.i32(of.length);
        for (const m of of) w.id(methodId(m)).str(m.name).str('()V').i32(1);
        return w.done();
      }
      case '6/1': {
        const { lines } = method();
        // a native method has -1 for its start and its end
        w.u64(lines.length ? 0n : 0xffffffffffffffffn).u64(
          lines.length ? 99n : 0xffffffffffffffffn,
        );
        w.i32(lines.length);
        for (const [index, line] of lines) w.u64(BigInt(index)).i32(line);
        return w.done();
      }
      default:
        return 99;
    }
  };
  const server = createServer((s) => {
    let got = Buffer.alloc(0);
    let shaken = false;
    s.on('error', () => undefined);
    s.on('data', (d: Buffer) => {
      got = Buffer.concat([got, d]);
      if (!shaken) {
        if (got.length < 14) return;
        got = got.subarray(14);
        shaken = true;
        s.write('JDWP-Handshake');
      }
      while (got.length >= 11 && got.length >= got.readUInt32BE(0)) {
        const p = got.subarray(0, got.readUInt32BE(0));
        got = got.subarray(p.length);
        const cmd = `${p.readUInt8(9)}/${p.readUInt8(10)}`;
        seen.push(cmd);
        const said = answer(cmd, p.subarray(11));
        const body = typeof said === 'number' ? Buffer.alloc(0) : said;
        const head = Buffer.alloc(11);
        head.writeUInt32BE(11 + body.length, 0);
        head.writeUInt32BE(p.readUInt32BE(4), 4);
        head.writeUInt8(0x80, 8);
        head.writeUInt16BE(typeof said === 'number' ? said : 0, 9);
        s.write(Buffer.concat([head, body]));
      }
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return { port, seen, held: () => held };
}

const APP = 'dev.shop';
type Vm = Awaited<ReturnType<typeof vm>>;
const debug = (port: number, o: { said?: string; pid?: string } = {}) =>
  androidDebug({
    pidOf: () => Promise.resolve('pid' in o ? o.pid : '42'),
    sh: () => Promise.resolve(o.said ?? ''),
    open: () => {
      const socket = connect(port, '127.0.0.1');
      return Promise.resolve({ socket, rest: Buffer.alloc(0) });
    },
    lookMs: 5,
  });
const stacks = async (v: Vm) => must(await debug(v.port).stacks?.(APP), 'the stacks');
const on = (method: Method, index = 0): Call => ({ method, index });

afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

describe('the stacks of an Android app', () => {
  it('has every thread, the main one first, each call by its class, its file and its line', async () => {
    const v = await vm({
      'Signal Catcher': [on(SLEEP)],
      main: [on(SLEEP), on(TOTAL, 9), on(NEXT), on(NEXT), on(NEXT)],
      ended: 'gone',
    });
    const { threads } = await stacks(v);
    expect(threads.map((t) => t.name)).toEqual(['main', 'Signal Catcher']);
    const main = must(threads[0], 'the main thread');
    expect(main.main).toBe(true);
    // the line whose code began last before the call's index: 6 of 0, 6 and 20
    expect(stackLines(main.frames)).toEqual([
      '#0 java.lang.Thread.sleep',
      '#1 dev.shop.CartKt.total Cart.kt:31',
      '   … 3 of the system',
    ]);
    expect(whereMain(main)).toBe(
      'the main thread is in dev.shop.CartKt.total Cart.kt:31, which called java.lang.Thread.sleep',
    );
  });

  it('holds the app for the reading of its calls alone, and never leaves it held', async () => {
    const v = await vm({ main: [on(SLEEP), on(TOTAL, 9)] });
    await stacks(v);
    expect(v.held()).toBe(0);
    // what a call is named is asked once the app runs on
    const first = v.seen.findIndex((c) => /^(2|6)\//.test(c));
    expect(v.seen.indexOf('1/9')).toBeLessThan(first);
    expect(v.seen.at(-1)).toBe('1/6');
  });

  it('says that a main thread waits for input', async () => {
    const { threads, held } = await stacks(await vm({ main: [on(POLL), on(NEXT)] }));
    expect(whereMain(must(threads[0], 'the main thread'))).toBe(
      'the main thread waits for input: it is not held',
    );
    expect(held).toBeUndefined();
  });

  it('looks again for a second, which tells a main thread that is held from one at work', async () => {
    const busy = [on(SLEEP), on(TOTAL, 9)];
    expect((await stacks(await vm({ main: busy }))).held).toEqual({ seconds: 1, share: 1 });
    // two of the five looks, the first with them, found it elsewhere
    const v = await vm({ main: busy }, [busy, [on(POLL)], busy, [on(POLL)], busy]);
    expect((await stacks(v)).held).toEqual({ seconds: 1, share: 0.6 });
    expect(v.held()).toBe(0);
  });

  it("names a call of the app's own that has no line", async () => {
    const { threads } = await stacks(await vm({ main: [on(NO_SOURCE)] }));
    expect(stackLines(must(threads[0], 'the main thread').frames)).toEqual(['#0 dev.shop.Bare.a']);
  });

  it('refuses an app that is not running, one that may not be debugged, and one another debugger holds', async () => {
    const v = await vm({ main: [] });
    await expect(debug(v.port, { pid: undefined }).stacks?.(APP)).rejects.toMatchObject({
      code: 'APP_NOT_RUNNING',
    });
    await expect(
      debug(v.port, { said: 'run-as: package not debuggable: dev.shop' }).stacks?.(APP),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED', message: `${APP} may not be debugged` });
    expect(v.seen).toEqual([]);
    const shut = createServer((s) => s.destroy());
    servers.push(shut);
    await new Promise<void>((done) => shut.listen(0, '127.0.0.1', done));
    await expect(debug((shut.address() as AddressInfo).port).stacks?.(APP)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: expect.stringContaining('Android Studio') as string,
    });
  });

  it('says of breakpoints that they are not to be had here, and what is', async () => {
    const v = await vm({ main: [] });
    await expect(debug(v.port).open(APP)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      hint: expect.stringContaining('its stacks') as string,
    });
  });
});
