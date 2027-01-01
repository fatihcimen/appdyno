import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http2 from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { gone } from '../src/adb-wire.js';
import { GrpcMessages, grpcFrame, imageInfo, imageRequest } from '../src/grpc-image.js';
import { grpcArgs } from '../src/emulators.js';
import { EmulatorMirror, findGrpc } from '../src/mirror-emulator.js';
import type { AndroidMirror } from '../src/mirror.js';
import { MirrorSession, type MirrorState } from '@appdyno/core';
import { FakeClock, FakeViewer } from '@appdyno/testing/mirror-fakes.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-grpc-'));
const stateBefore = process.env.APPDYNO_STATE_DIR;

beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = dir;
});

afterAll(() => {
  if (stateBefore === undefined) delete process.env.APPDYNO_STATE_DIR;
  else process.env.APPDYNO_STATE_DIR = stateBefore;
  rmSync(dir, { recursive: true, force: true });
});

const varint = (n: number) => {
  const out: number[] = [];
  let v = n;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
};
const num = (f: number, v: number) => Buffer.concat([varint(f * 8), varint(v)]);
const msg = (f: number, b: Buffer) => Buffer.concat([varint(f * 8 + 2), varint(b.length), b]);

/** An `Image` as the emulator sends it, with the pixels elsewhere. */
const image = (w: number, h: number, seq: number, rotation = 0) =>
  Buffer.concat([
    msg(
      1,
      Buffer.concat([
        num(1, 1),
        msg(2, num(1, rotation)),
        num(3, w),
        num(4, h),
        msg(6, Buffer.concat([num(1, 1), msg(2, Buffer.from('file:///x'))])),
      ]),
    ),
    num(5, seq),
    num(6, 1_700_000_000_000_000),
  ]);

describe('the emulator screen stream, by hand', () => {
  it('asks for RGBA written to the file', () => {
    const request = imageRequest('/tmp/screen.rgba', 1080, 2400);
    expect(request[0]).toBe(0x08);
    expect(request[1]).toBe(1);
    expect(request.includes(Buffer.from('file:///tmp/screen.rgba'))).toBe(true);
    expect(request.subarray(2, 8)).toEqual(Buffer.concat([num(3, 1080), num(4, 2400)]));
  });

  it('reads what an image says of its frame', () => {
    expect(imageInfo(image(1080, 2400, 7, 1))).toEqual({ w: 1080, h: 2400, seq: 7, rotation: 1 });
    expect(imageInfo(image(0, 0, 0))).toMatchObject({ w: 0, h: 0 });
  });

  it('reads a cut or strange message as what it could read, with no exception', () => {
    const whole = image(1080, 2400, 7);
    for (let cut = 0; cut < whole.length; cut++) imageInfo(whole.subarray(0, cut));
    imageInfo(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]));
    imageInfo(Buffer.from([0x0a, 0xff, 0xff, 0xff, 0x7f]));
    imageInfo(Buffer.from([0x0b]));
    const noise = Buffer.alloc(4096);
    for (let round = 0; round < 200; round++) {
      for (let i = 0; i < noise.length; i++) noise[i] = (i * 31 + round * 7) & 0xff;
      expect(imageInfo(noise).w).toBeGreaterThanOrEqual(0);
    }
  });

  it('finds whole messages across chunks, and believes no huge one', () => {
    const messages = new GrpcMessages();
    const a = grpcFrame(image(1, 2, 3));
    const b = grpcFrame(image(4, 5, 6));
    const all = Buffer.concat([a, b]);
    expect(messages.push(all.subarray(0, 3))).toEqual([]);
    expect(messages.push(all.subarray(3, a.length + 2)).map(imageInfo)).toMatchObject([{ w: 1 }]);
    expect(messages.push(all.subarray(a.length + 2)).map(imageInfo)).toMatchObject([{ w: 4 }]);
    const huge = Buffer.alloc(5);
    huge.writeUInt32BE(1 << 30, 1);
    expect(() => new GrpcMessages().push(huge)).toThrow(/bytes on the stream/);
  });
});

describe('booting an emulator', () => {
  it('opens its gRPC port behind a token, unless the flags name their own', () => {
    expect(grpcArgs(['-no-window'], 8721)).toEqual(['-grpc', '8721', '-grpc-use-token']);
    expect(grpcArgs(['-grpc', '9000'], 8721)).toEqual([]);
  });
});

describe('finding an emulator gRPC port', () => {
  const running = mkdtempSync(join(tmpdir(), 'appdyno-running-'));
  afterAll(() => rmSync(running, { recursive: true, force: true }));

  const ini = (pid: number, lines: string[]) =>
    writeFileSync(join(running, `pid_${pid}.ini`), lines.join('\n'));

  it('reads the port and token of the live emulator with that serial', () => {
    ini(process.pid, ['port.serial=5720', 'grpc.port=8721', 'grpc.token=secret']);
    expect(findGrpc('emulator-5720', running)).toEqual({ port: 8721, token: 'secret' });
    expect(findGrpc('emulator-5722', running)).toBeUndefined();
  });

  it('passes over a dead one, and answers nothing for one with no port', () => {
    ini(999_999, ['port.serial=5724', 'grpc.port=1']);
    expect(findGrpc('emulator-5724', running)).toBeUndefined();
    ini(process.pid, ['port.serial=5726']);
    expect(findGrpc('emulator-5726', running)).toBeUndefined();
    expect(findGrpc('emulator-5726', join(running, 'no-such'))).toBeUndefined();
  });
});

describe('an emulator whose own process ended', () => {
  const running = mkdtempSync(join(tmpdir(), 'appdyno-ended-'));
  afterAll(() => rmSync(running, { recursive: true, force: true }));
  const ini = (pid: number, console: number) =>
    writeFileSync(join(running, `pid_${String(pid)}.ini`), `port.serial=${String(console)}\n`);
  const notFound = (serial: string, what = serial) =>
    gone(`device '${serial}' not found`, what, running);

  it("is named in adb's word that the device is gone, where it left its run file", () => {
    ini(999_998, 5730);
    const e = notFound('emulator-5730');
    expect(e).toMatchObject({ code: 'DEVICE_GONE' });
    expect(e.message).toBe(
      "adb: device 'emulator-5730' not found (emulator-5730): the emulator itself ended: its process 999998 no longer runs, and left its run file, which a shutdown takes away",
    );
    expect(e.hint).toBe(
      "boot it again: its own output says why it ended, and a crash leaves a report in the Mac's DiagnosticReports",
    );
    // the adb binary's own call names the serial among its words
    expect(notFound('emulator-5730', '-s emulator-5730 install -r a.apk').message).toContain(
      'its process 999998',
    );
  });

  it("is not, where one of that serial runs, none left a file, or adb's word is no device gone", () => {
    ini(999_997, 5732);
    ini(process.pid, 5732);
    for (const serial of ['emulator-5732', 'emulator-5734'])
      expect(notFound(serial)).toMatchObject({
        message: `adb: device '${serial}' not found (${serial})`,
        hint: 'check that the device is connected and authorized (adb devices)',
      });
    ini(999_996, 5736);
    expect(gone('protocol fault', 'emulator-5736', running)).toMatchObject({
      code: 'INTERNAL',
      message: 'adb: protocol fault (emulator-5736)',
    });
  });
});

/** A stand-in for the emulator's gRPC port: answers as told, and keeps what it was asked. */
function fakeEmulator(answer: (s: http2.ServerHttp2Stream) => void) {
  const asked: http2.IncomingHttpHeaders[] = [];
  const bodies: Buffer[] = [];
  const server = http2.createServer();
  server.on('stream', (stream, headers) => {
    asked.push(headers);
    stream.on('data', (b: Buffer) => bodies.push(b));
    stream.on('error', () => undefined);
    answer(stream);
  });
  return new Promise<{ port: number; close: () => void; asked: typeof asked; bodies: Buffer[] }>(
    (resolve) =>
      server.listen(0, '127.0.0.1', () =>
        resolve({
          port: (server.address() as AddressInfo).port,
          asked,
          bodies,
          close: () => server.close(),
        }),
      ),
  );
}

const phone = (
  screen: { w: number; h: number; rotation: number } = { w: 1080, h: 2400, rotation: 0 },
) => {
  const mocks = {
    status: vi.fn(() => Promise.resolve(screen)),
    inSight: vi.fn(),
    input: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    sourceWith: vi.fn((_o: unknown, start: object) =>
      Promise.resolve({
        kind: 'adb',
        serial: 'emulator-5720',
        socket: 's',
        token: 't',
        codec: 'h264',
        start,
      }),
    ),
  };
  const fake = {
    check: vi.fn(() => Promise.resolve({ ok: true, routes: ['agent'] })),
    keyframe: vi.fn(() => Promise.resolve()),
    wake: vi.fn(() => Promise.resolve()),
    watch: vi.fn(() => () => undefined),
    ...mocks,
  } as unknown as AndroidMirror;
  return Object.assign(fake, { mocks });
};

const signal = new AbortController().signal;
const until = async (test: () => boolean) => {
  const end = Date.now() + 5_000;
  while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  expect(test()).toBe(true);
};

describe('an emulator mirror', () => {
  let close: () => void = () => undefined;
  afterEach(() => close());

  it('asks with its token, and each frame becomes a tick after the attach', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200, 'content-type': 'application/grpc' });
      s.write(grpcFrame(image(0, 0, 0)));
      s.write(grpcFrame(image(1080, 2400, 1)));
      s.write(grpcFrame(image(1080, 2400, 2)));
    });
    close = emulator.close;
    const ticks: Record<string, unknown>[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(), () => ({
      port: emulator.port,
      token: 'the-token',
    }));
    const source = await mirror.open({ quality: 'auto' }, signal, (m) => ticks.push(m));
    expect(source).toMatchObject({ kind: 'pixels', w: 1080, h: 2400 });
    expect(ticks).toEqual([]);
    const file = (source as { file: string }).file;
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(file).size).toBe(1080 * 2400 * 4);
    // the picture is the viewer's before the emulator answers, or has heard the ask
    await until(() => emulator.asked.length > 0);
    expect(emulator.asked[0]).toMatchObject({
      ':path': '/android.emulation.control.EmulatorController/streamScreenshot',
      authorization: 'Bearer the-token',
    });
    await until(() => ticks.length === 2);
    expect(ticks[0]).toMatchObject({ op: 'tick', w: 1080, h: 2400, turns: 0 });
    const stream = Buffer.concat(emulator.bodies);
    expect(stream.includes(Buffer.from(`file://${file}`))).toBe(true);
    await mirror.close();
    expect(existsSync(file)).toBe(false);
  });

  it('a frame a dead process left goes with the next start, and one of a live process stays', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200 });
    });
    close = emulator.close;
    mkdirSync(join(dir, 'mirror'), { recursive: true });
    const dead = join(dir, 'mirror/emulator-5720-999999.rgba');
    const other = join(dir, 'mirror/emulator-5722-999999.rgba');
    const live = join(dir, `mirror/emulator-5720-${process.ppid}.rgba`);
    for (const f of [dead, other, live]) writeFileSync(f, 'x');
    const mirror = new EmulatorMirror('emulator-5720', phone(), () => ({ port: emulator.port }));
    await mirror.open({ quality: 'auto' }, signal, () => undefined);
    expect(existsSync(dead)).toBe(false);
    expect(existsSync(other)).toBe(true);
    expect(existsSync(live)).toBe(true);
    await mirror.close();
  });

  it('a guest that turns draws sideways in the same frame: the file keeps its shape, and a tick says so', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200 });
      s.write(grpcFrame(image(1080, 2400, 1)));
    });
    close = emulator.close;
    const screen = { w: 2400, h: 1080, rotation: 1 };
    const ticks: Record<string, unknown>[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(screen), () => ({
      port: emulator.port,
    }));
    const source = await mirror.open({ quality: 'auto' }, signal, (m) => ticks.push(m));
    expect(source).toMatchObject({ w: 1080, h: 2400 });
    await until(() => ticks.length === 1);
    expect(ticks[0]).toMatchObject({ turns: 1 });
    Object.assign(screen, { w: 1080, h: 2400, rotation: 0 });
    await until(() => ticks.length === 2);
    expect(ticks[1]).toMatchObject({ w: 1080, h: 2400, turns: 0 });
    await mirror.close();
  });

  it('asks nothing of its turns while no window shows it, and tells a turn made meanwhile once one does', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200 });
      s.write(grpcFrame(image(1080, 2400, 1)));
    });
    close = emulator.close;
    const screen = { w: 1080, h: 2400, rotation: 0 };
    const ticks: Record<string, unknown>[] = [];
    const guest = phone(screen);
    const mirror = new EmulatorMirror('emulator-5720', guest, () => ({ port: emulator.port }));
    await mirror.open({ quality: 'auto' }, signal, (m) => ticks.push(m));
    await until(() => ticks.length === 1);
    // each ask took back the agent that the phone's part had just let go of
    mirror.inSight(false);
    expect(guest.mocks.inSight).toHaveBeenLastCalledWith(false);
    const asked = guest.mocks.status.mock.calls.length;
    Object.assign(screen, { w: 2400, h: 1080, rotation: 1 });
    await new Promise((r) => setTimeout(r, 1_300));
    expect(guest.mocks.status.mock.calls.length).toBe(asked);
    mirror.inSight(true);
    await until(() => ticks.length === 2);
    expect(ticks[1]).toMatchObject({ turns: 1 });
    await mirror.close();
  });

  it("takes the guest's picture of a foldable's other display, which the frame would show stretched, until it unfolds", async () => {
    // the frame keeps the inner display's shape: asked for the cover's size, the emulator fits its frame into it
    let streams = 0;
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200 });
      s.write(grpcFrame(streams++ === 0 ? image(2076, 2152, 1) : image(1080, 1119, 1)));
    });
    close = emulator.close;
    const screen = { w: 2076, h: 2152, rotation: 0 };
    const seen: string[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(screen), () => ({
      port: emulator.port,
    }));
    mirror.watch((s) => seen.push(s));
    /** The picture ended, however many of its ends said so. */
    const ended = async () => {
      await until(() => seen.length > 0);
      expect(new Set(seen)).toEqual(new Set(['emulator-off']));
      await new Promise((r) => setTimeout(r, 100));
      seen.length = 0;
    };
    const open = () => mirror.open({ quality: 'auto' }, signal, () => undefined);
    // open, and folded while the picture is up: it ends, to be opened at the size the device now has
    expect(await open()).toMatchObject({ kind: 'pixels', w: 2076, h: 2152 });
    Object.assign(screen, { w: 1080, h: 2424 });
    await ended();
    // the cover's size is not the frame's, as the first answer shows, and the guest encodes from then
    expect(await open()).toMatchObject({ kind: 'pixels', w: 1080, h: 2424 });
    await ended();
    const folded = await open();
    expect(folded).toMatchObject({ kind: 'adb', start: { maxSize: 1212 } });
    expect((folded as { note: string }).note).toContain('stretched into its frame');
    // unfolded: the picture ends once more, for the frame's own
    Object.assign(screen, { w: 2076, h: 2152 });
    await ended();
    await mirror.close();
  });

  it('a stream that ends says the device went, and only the live one', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond({ ':status': 200 });
      s.write(grpcFrame(image(10, 20, 1)));
      setTimeout(() => s.close(), 50);
    });
    close = emulator.close;
    const seen: string[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(), () => ({ port: emulator.port }));
    mirror.watch((s) => seen.push(s));
    await mirror.open({ quality: 'auto' }, signal, () => undefined);
    await until(() => seen.length > 0);
    expect(seen[0]).toBe('emulator-off');
    seen.length = 0;
    await mirror.open({ quality: 'auto' }, signal, () => undefined);
    await mirror.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(seen).toEqual([]);
  });

  it('ends the picture of an emulator that hangs, which a still screen looks the same as', async () => {
    // the stream says nothing while the screen is still, so the window showed the last frame as live for as long
    let hangs = false;
    const emulator = await fakeEmulator((s) => {
      if (!hangs) s.respond({ ':status': 200, 'content-type': 'application/grpc' });
    });
    close = emulator.close;
    const states: string[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(), () => ({ port: emulator.port }), {
      everyMs: 20,
      silentMs: 200,
    });
    mirror.watch((s) => states.push(s));
    await mirror.open({ quality: 'auto' }, signal, () => undefined);
    const asked = () => emulator.asked.filter((h) => h[':path']?.endsWith('/getStatus')).length;
    await until(() => asked() > 15);
    // longer than it may be silent, and it answered each
    expect(states).toEqual([]);
    // out of sight nobody looks at it, and it is asked nothing
    mirror.inSight(false);
    await new Promise((r) => setTimeout(r, 40));
    const before = asked();
    await new Promise((r) => setTimeout(r, 100));
    expect(asked()).toBe(before);
    mirror.inSight(true);
    hangs = true;
    await until(() => states.length > 0);
    expect([...new Set(states)]).toEqual(['emulator-off']);
    await mirror.close();
  });

  it('two opens at once leave one stream, the later one: the emulator reads each frame once a stream', async () => {
    const streams: http2.ServerHttp2Stream[] = [];
    const emulator = await fakeEmulator((s) => {
      streams.push(s);
      s.respond({ ':status': 200 });
    });
    close = emulator.close;
    const p = phone();
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const screen = { w: 1080, h: 2400, rotation: 0 };
    p.status = () => held.then(() => screen) as ReturnType<AndroidMirror['status']>;
    const mirror = new EmulatorMirror('emulator-5720', p, () => ({ port: emulator.port }));
    const first = mirror.open({ quality: 'auto' }, signal, () => undefined);
    const second = mirror.open({ quality: 'auto' }, signal, () => undefined);
    release();
    await Promise.all([first, second]);
    expect(await second).toMatchObject({ kind: 'pixels' });
    // the earlier one may have ended before it reached the emulator at all
    const open = () => streams.filter((s) => !s.closed);
    await until(() => open().length === 1);
    await new Promise((r) => setTimeout(r, 100));
    expect(open()).toHaveLength(1);
    await mirror.close();
    await until(() => open().length === 0);
  });

  it('no port: the guest encodes at half size, and it says so', async () => {
    const p = phone();
    const mirror = new EmulatorMirror('emulator-5720', p, () => undefined);
    const source = await mirror.open({ quality: 'auto' }, signal, () => undefined);
    expect(p.mocks.sourceWith).toHaveBeenCalledWith({ quality: 'auto' }, { maxSize: 1200 });
    expect(source).toMatchObject({ kind: 'adb', start: { maxSize: 1200 } });
    expect((source as { note: string }).note).toMatch(
      /^picture lags by seconds: .*boot the emulator with appdyno/,
    );
  });

  /**
   * The picture is the viewer's before the emulator answers: a refusal ends it and asks to be opened again, and that
   * open is the guest's. It never says the emulator does not answer: it did.
   */
  const refusedThenGuest = async (port: number) => {
    const seen: string[] = [];
    const mirror = new EmulatorMirror('emulator-5720', phone(), () => ({ port }));
    mirror.watch((s) => seen.push(s));
    const open = () => mirror.open({ quality: 'auto' }, signal, () => undefined);
    expect(await open()).toMatchObject({ kind: 'pixels' });
    await until(() => seen.length > 0);
    // what its close would say comes after, and is not said
    await new Promise((r) => setTimeout(r, 50));
    expect(seen).toEqual(['reopen']);
    const guest = await open();
    expect(guest).toMatchObject({ kind: 'adb' });
    // the one after it asks the emulator again
    expect(await open()).toMatchObject({ kind: 'pixels' });
    await mirror.close();
    return (guest as { note: string }).note;
  };

  it('a port that refuses: the same, with its reason', async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond(
        { ':status': 200, 'grpc-status': '16', 'grpc-message': 'no token' },
        { endStream: true },
      );
    });
    close = emulator.close;
    expect(await refusedThenGuest(emulator.port)).toContain('no token');
  });

  it('a port nothing listens on: the same', async () => {
    expect(await refusedThenGuest(1)).toMatch(/ECONNREFUSED|connect/);
  });

  it("in a session, a refusal shows the guest's picture and its reason at once, and no word of an emulator off", async () => {
    const emulator = await fakeEmulator((s) => {
      s.respond(
        { ':status': 200, 'grpc-status': '16', 'grpc-message': 'no token' },
        { endStream: true },
      );
    });
    close = emulator.close;
    const viewer = new FakeViewer();
    const states: MirrorState[] = [];
    // the session's waits on a clock that never moves: it waited a second for the device's check, where it said the
    // emulator did not answer, and such a wait now holds the guest's picture back for good, however loaded the Mac
    const session = new MirrorSession({
      mirror: new EmulatorMirror('emulator-5720', phone(), () => ({ port: emulator.port })),
      viewer: () => Promise.resolve(viewer),
      options: { quality: 'auto' },
      title: 'an emulator',
      onChange: (s) => states.push(s),
      clock: new FakeClock(),
    });
    await session.start();
    await until(() => viewer.of('attach').length === 2);
    const sources = viewer.of('attach').map((m) => (m as { source: { kind: string } }).source.kind);
    expect(sources).toEqual(['pixels', 'adb']);
    expect((viewer.of('note').at(-1) as { text: string }).text).toContain('no token');
    expect(states.filter((s) => s.state === 'waiting')).toEqual([]);
    await session.stop('done');
  });

  it('input goes as on a phone, and close ends both; twice is once', async () => {
    const p = phone();
    const mirror = new EmulatorMirror('emulator-5720', p, () => undefined);
    await mirror.input({ kind: 'touch', p: 0, x: 0, y: 0 });
    expect(p.mocks.input).toHaveBeenCalledOnce();
    await mirror.close();
    await mirror.close();
    expect(p.mocks.close).toHaveBeenCalledTimes(2);
  });
});
