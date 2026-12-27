import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, connect, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { Jdwp } from '../src/jdwp.js';
import { callSignal, inCall } from '@appdyno/core';
import { injectProbe, loadProbe, startProbed } from '../src/net-probe.js';

/** The probe's classes stood in for, so that a clean clone, which has none built, runs these too. */
const DEX = join(mkdtempSync(join(tmpdir(), 'appdyno-dex-')), 'netprobe.dex');
writeFileSync(DEX, 'dex\n035');
vi.mock('@appdyno/core', async (real) => ({ ...(await real<object>()), inPackage: () => DEX }));

const HANDSHAKE = 'JDWP-Handshake';
const THREAD = 0x77n;

/** What the fake VM was asked, in order, as `set/cmd`, with what a few of them carried. */
type Seen = { cmd: string; strings: string[]; bytes?: Buffer };

const id = (v: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(v);
  return b;
};
const i32 = (v: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(v);
  return b;
};
const str = (s: string) => Buffer.concat([i32(Buffer.byteLength(s)), Buffer.from(s)]);
const METHODS = ['newApplication', 'wrap', '<init>', 'loadClass', 'init'];

/**
 * A VM that answers what loading the probe asks, as ART does: VM_START once a debugger is there, the breakpoint's event
 * once it is resumed, and `init`'s answer, or `fail` at the step it names. `falls-silent`: it reads on and answers no
 * call, as ART's does where the thread that runs the commands is itself suspended.
 */
function fakeVm(fail?: 'init-throws' | 'dies-at-start' | 'falls-silent') {
  const seen: Seen[] = [];
  const strings = new Map<bigint, string>();
  let next = 0x1000n;
  const server: Server = createServer((s: Socket) => {
    let held = Buffer.alloc(0);
    let shaken = false;
    const packet = (body: Buffer, idOf: number, reply = true, set = 0, cmd = 0) => {
      const head = Buffer.alloc(11);
      head.writeUInt32BE(11 + body.length, 0);
      head.writeUInt32BE(idOf, 4);
      if (reply) head.writeUInt8(0x80, 8);
      else {
        head.writeUInt8(set, 9);
        head.writeUInt8(cmd, 10);
      }
      s.write(Buffer.concat([head, body]));
    };
    const event = (kind: number) =>
      packet(
        Buffer.concat([Buffer.from([2]), i32(1), Buffer.from([kind]), i32(7), id(THREAD)]),
        0,
        false,
        64,
        100,
      );
    s.on('data', (d: Buffer) => {
      held = Buffer.concat([held, d]);
      if (!shaken) {
        if (held.length < HANDSHAKE.length) return;
        held = held.subarray(HANDSHAKE.length);
        shaken = true;
        s.write(HANDSHAKE);
        if (fail === 'dies-at-start') return void s.destroy();
        event(90);
      }
      while (held.length >= 11 && held.length >= held.readUInt32BE(0)) {
        const p = held.subarray(0, held.readUInt32BE(0));
        held = held.subarray(p.length);
        const n = p.readUInt32BE(4);
        const [set, cmd] = [p.readUInt8(9), p.readUInt8(10)];
        const data = p.subarray(11);
        const s1: Seen = { cmd: `${set}/${cmd}`, strings: [] };
        seen.push(s1);
        const tagged = (tag: number, v: bigint) => Buffer.concat([Buffer.from([tag]), id(v)]);
        const answer = (body: Buffer = Buffer.alloc(0)) => packet(body, n);
        switch (`${set}/${cmd}`) {
          case '1/7':
            answer(Buffer.concat(Array.from({ length: 5 }, () => i32(8))));
            break;
          case '1/2':
            s1.strings.push(data.toString('utf8', 4));
            answer(Buffer.concat([i32(1), Buffer.from([1]), id(next++), i32(7)]));
            break;
          case '2/5':
            answer(
              Buffer.concat([
                i32(METHODS.length),
                ...METHODS.map((m, i) =>
                  Buffer.concat([id(BigInt(i + 1)), str(m), str(sigOf(m)), i32(1)]),
                ),
              ]),
            );
            break;
          case '1/11': {
            const made = next++;
            strings.set(made, data.toString('utf8', 4));
            answer(id(made));
            break;
          }
          case '4/1':
            answer(tagged(91, next++));
            break;
          case '13/3':
            s1.bytes = data.subarray(16);
            answer();
            break;
          case '3/3': {
            if (fail === 'falls-silent') break;
            // a static call: `init`, its strings named, or `wrap`
            const method = data.readBigUInt64BE(16);
            const args = data.readInt32BE(24);
            for (let i = 0; i < args; i++)
              s1.strings.push(strings.get(data.readBigUInt64BE(28 + i * 9 + 1)) ?? '?');
            const isInit = method === BigInt(METHODS.indexOf('init') + 1);
            if (isInit && fail === 'init-throws')
              answer(Buffer.concat([tagged(76, 0n), tagged(76, 0x99n)]));
            else
              answer(
                Buffer.concat([
                  tagged(isInit ? 115 : 76, isInit ? 0xab5n : next++),
                  tagged(76, 0n),
                ]),
              );
            break;
          }
          case '3/4':
          case '9/6':
            answer(Buffer.concat([tagged(76, next++), tagged(76, 0n)]));
            break;
          case '17/1':
            answer(Buffer.concat([Buffer.from([1]), id(next++)]));
            break;
          case '10/1':
            answer(str('ready'));
            break;
          case '15/1':
            answer(i32(7));
            break;
          case '1/9':
            answer();
            if (seen.filter((x) => x.cmd === '1/9').length === 1) event(2);
            break;
          default:
            answer();
        }
      }
    });
  });
  return { server, seen };
}

function sigOf(m: string) {
  return (
    {
      newApplication:
        '(Ljava/lang/ClassLoader;Ljava/lang/String;Landroid/content/Context;)Landroid/app/Application;',
      wrap: '([B)Ljava/nio/ByteBuffer;',
      '<init>': '(Ljava/nio/ByteBuffer;Ljava/lang/ClassLoader;)V',
      loadClass: '(Ljava/lang/String;)Ljava/lang/Class;',
      init: '(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
    }[m] ?? ''
  );
}

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

async function vm(fail?: Parameters<typeof fakeVm>[0]) {
  const made = fakeVm(fail);
  servers.push(made.server);
  await new Promise<void>((r) => made.server.listen(0, '127.0.0.1', r));
  const port = (made.server.address() as AddressInfo).port;
  const open = () =>
    new Promise<Socket>((r) => {
      const s = connect(port, '127.0.0.1', () => r(s));
    });
  return { ...made, open };
}

describe('the probe loaded over JDWP', () => {
  it('sets its breakpoint before the app goes on, sends the dex whole, and calls init with the capture’s strings', async () => {
    const { seen, open } = await vm();
    const j = await Jdwp.open(await open());
    const dex = Buffer.alloc(20_000, 5);
    expect(
      await injectProbe(j, dex, '/data/user/0/a.b/code_cache/appdyno-net-0a1b2c3d', 4321, 'PEM'),
    ).toBe('ready');
    await j.dispose();
    const order = seen.map((s) => s.cmd);
    // the breakpoint (15/1) is set before the first resume (1/9), and the VM is let go with Dispose (1/6)
    expect(order.indexOf('15/1')).toBeLessThan(order.indexOf('1/9'));
    expect(order.at(-1)).toBe('1/6');
    expect(seen.find((s) => s.cmd === '13/3')?.bytes?.equals(dex)).toBe(true);
    expect(seen.filter((s) => s.cmd === '3/3').at(-1)?.strings).toEqual([
      '/data/user/0/a.b/code_cache/appdyno-net-0a1b2c3d',
      '4321',
      'PEM',
    ]);
    expect(seen.find((s) => s.cmd === '1/2')?.strings[0]).toContain(
      'Landroid/app/Instrumentation;',
    );
  });

  it('refuses what init threw, and a VM that ends on the way, with nothing left unanswered', async () => {
    const threw = await vm('init-throws');
    const j = await Jdwp.open(await threw.open());
    await expect(injectProbe(j, Buffer.alloc(10), '/m', 1, 'PEM')).rejects.toThrow(
      /threw in the app/,
    );
    j.close();
    const gone = await vm('dies-at-start');
    const k = await Jdwp.open(await gone.open());
    await expect(injectProbe(k, Buffer.alloc(10), '/m', 1, 'PEM')).rejects.toMatchObject({
      code: 'DEVICE_GONE',
    });
  });

  it('stops the app where a load or a start fails, its call cancelled among them, so that it is never left held for a debugger', async () => {
    const gone = await vm('dies-at-start');
    const ran: string[] = [];
    const cancel = new AbortController();
    const adb = {
      open: async () => ({ socket: await gone.open(), rest: Buffer.alloc(0) }),
      // as the adb client does, a cancelled call sends nothing more; here the start is cancelled as it goes out
      exec: (_: string, c: string) => {
        if (callSignal()?.aborted) return Promise.reject(new Error('cancelled'));
        ran.push(c);
        if (!c.startsWith('am start'))
          return Promise.resolve(c.includes('resolve-activity') ? 'a.b/.Main\n' : '');
        cancel.abort();
        return Promise.reject(new Error('cancelled'));
      },
    } as unknown as Adb;
    const ca = join(mkdtempSync(join(tmpdir(), 'appdyno-jdwp-')), 'ca.pem');
    writeFileSync(ca, 'PEM');
    const p = { app: 'a.b', port: 1, ca, marker: '/m/appdyno-net-0a1b2c3d' };
    const cancelled = { signal: AbortSignal.abort() };
    await expect(
      inCall(cancelled, () => loadProbe(adb, 'emulator-5554', p, '42')),
    ).rejects.toBeInstanceOf(Error);
    // and Android's hold of that start, where it still stands, as a start stopped before its process came leaves it
    const stop =
      "am force-stop a.b; dumpsys activity processes | grep -F 'mDebugApp=a.b/' | grep -q 'mDebugTransient=true' && am clear-debug-app";
    expect(ran).toEqual([stop]);
    ran.length = 0;
    await expect(
      inCall({ signal: cancel.signal }, () => startProbed(adb, 'emulator-5554', p)),
    ).rejects.toThrow('cancelled');
    expect(ran.at(-1)).toBe(stop);
  });
});

describe('a VM that stops answering its debugger', () => {
  afterEach(() => void vi.useRealTimers());
  const ca = join(mkdtempSync(join(tmpdir(), 'appdyno-jdwp-')), 'ca.pem');
  writeFileSync(ca, 'PEM');
  const p = { app: 'a.b', port: 1, ca, marker: '/m/appdyno-net-0a1b2c3d' };

  /** An app whose starts meet these VMs, one each, and what was run on its device. */
  function starts(vms: Awaited<ReturnType<typeof vm>>[]) {
    const ran: string[] = [];
    let next = 0;
    const adb = {
      open: async () => ({ socket: await vms[next++]?.open(), rest: Buffer.alloc(0) }),
      exec: (_: string, c: string) => {
        ran.push(c.split(' ').slice(0, 2).join(' '));
        if (c.startsWith('am start')) return Promise.resolve('Starting: Intent\n42\n');
        return Promise.resolve(c.includes('resolve-activity') ? 'a.b/.Main\n' : '');
      },
    } as unknown as Adb;
    return { adb, ran: () => ran.filter((c) => c.startsWith('am ')) };
  }
  /** Ten seconds gone by, once this VM was asked for a call it does not answer. */
  async function silence(of: Awaited<ReturnType<typeof vm>>) {
    while (!of.seen.some((s) => s.cmd === '3/3')) await new Promise((r) => setImmediate(r));
    await vi.advanceTimersByTimeAsync(10_000);
  }

  it('is given up after ten seconds of silence, and the app is started once more with a new one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const [silent, well] = [await vm('falls-silent'), await vm()];
    const { adb, ran } = starts([silent, well]);
    const started = startProbed(adb, 'emulator-5554', p);
    await silence(silent);
    expect(await started).toBe(42);
    expect(ran()).toEqual(['am start', 'am force-stop', 'am start']);
    expect(well.seen.at(-1)?.cmd).toBe('1/6');
  });

  it('is said, with the app stopped, where the second start meets the same', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const both = [await vm('falls-silent'), await vm('falls-silent')] as const;
    const { adb, ran } = starts([...both]);
    const started = startProbed(adb, 'emulator-5554', p).then(
      () => 'started',
      (e: unknown) => e,
    );
    for (const one of both) await silence(one);
    expect(await started).toMatchObject({
      code: 'TIMEOUT',
      message: 'the app stopped answering its debugger: no answer to wrap in 10 s',
    });
    expect(ran()).toEqual(['am start', 'am force-stop', 'am start', 'am force-stop']);
  });
});

describe('the handshake', () => {
  it('refuses a stream reset at its handshake, as adb resets one another debugger holds, with no error left uncaught', async () => {
    // reset once the handshake comes: one reset at accept fails the connect itself on Linux, before any handshake
    const reset = createServer((s) => s.once('data', () => s.resetAndDestroy()));
    servers.push(reset);
    await new Promise<void>((r) => reset.listen(0, '127.0.0.1', r));
    const socket = await new Promise<Socket>((r) => {
      const s = connect((reset.address() as AddressInfo).port, '127.0.0.1', () => r(s));
    });
    await expect(Jdwp.open(socket)).rejects.toMatchObject({
      code: 'DEVICE_GONE',
      message: 'the app closed its debugger connection',
    });
  });
});
