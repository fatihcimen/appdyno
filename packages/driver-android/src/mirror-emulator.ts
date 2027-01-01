import { closeSync, mkdirSync, openSync, readdirSync, rmSync, ftruncateSync } from 'node:fs';
import http2, { type ClientHttp2Session, type ClientHttp2Stream } from 'node:http2';
import { basename, dirname, join } from 'node:path';
import {
  deviceStateFile,
  type DeviceState,
  type InputEvent,
  type Mirror,
  type MirrorOptions,
  type MirrorSource,
  processAlive,
  type ViewerOrder,
} from '@appdyno/core';
import { emulatorRuns } from './emulator-runs.js';
import { GrpcMessages, grpcFrame, imageInfo, imageRequest } from './grpc-image.js';
import type { AndroidMirror } from './mirror.js';

const CONTROLLER = '/android.emulation.control.EmulatorController';
/** The default of 64 KB cost a factor of 4 on a stream with the pixels in it; messages here are small. */
const WINDOW_BYTES = 1 << 30;
const CONNECT_MS = 8_000;
const TURNS_POLL_MS = 500;
/**
 * How often an emulator whose picture is looked at is asked whether it still answers, and how long one answer may take:
 * a still screen sends nothing, and an emulator that hangs sends the same. As long in all as a phone's stream may be silent.
 */
const ANSWERS = { everyMs: 5_000, silentMs: 20_000 };

export type GrpcEndpoint = { port: number; token?: string };

/** The gRPC port of the emulator with this serial, as its own run file says; its token, if it wants one. */
export function findGrpc(serial: string, dir?: string): GrpcEndpoint | undefined {
  const run = emulatorRuns(serial, dir).find((r) => r.alive);
  const port = Number(run?.value('grpc.port'));
  if (!run || !port) return undefined;
  const token = run.value('grpc.token');
  return { port, ...(token && { token }) };
}

/**
 * An emulator's mirror: the emulator writes its screen into a shared file and says so on its own gRPC
 * port, with nothing running in the guest, and each message becomes a `tick` to the viewer. Where it has
 * no such port, the guest encodes, which lags by seconds; the session says so. Input goes as on a phone.
 */
export class EmulatorMirror implements Mirror {
  private client: ClientHttp2Session | undefined;
  private file: string | undefined;
  private turnsTimer: NodeJS.Timeout | undefined;
  private push: ((s: DeviceState) => void) | undefined;
  /**
   * A screen size the emulator's frame is not: a foldable's other display, which it draws stretched into the frame of
   * the display it was built with. The guest's own picture is taken for it, until the device has another size.
   */
  private stretched: string | undefined;
  /** Opens begun: the newest owns the stream, and one before it that fails meanwhile ends nothing of it. */
  private opens = 0;
  /** Why the emulator refused the last stream, whose picture was the viewer's already: the next open is the guest's. */
  private refused: string | undefined;

  constructor(
    private readonly serial: string,
    private readonly phone: AndroidMirror,
    private readonly endpoint: () => GrpcEndpoint | undefined = () => findGrpc(serial),
    private readonly answers = ANSWERS,
  ) {}

  check = () => this.phone.check();
  keyframe = () => this.phone.keyframe();
  wake = () => this.phone.wake();
  input = (e: InputEvent) => this.phone.input(e);
  keyOf = (usage: number) => this.phone.keyOf(usage);
  /** Kept ready out of sight, its turns wait: each ask would take back the agent that the phone's part lets go of. */
  private hidden = false;
  inSight = (on: boolean) => {
    this.hidden = !on;
    this.phone.inSight(on);
  };

  async open(
    opts: MirrorOptions,
    _signal: AbortSignal,
    tell: (message: ViewerOrder) => void,
  ): Promise<MirrorSource> {
    const own = ++this.opens;
    const grpc = this.endpoint();
    if (!grpc) return this.guest(opts, 'this emulator has no gRPC port');
    const refused = this.refused;
    this.refused = undefined;
    if (refused) return this.guest(opts, refused);
    if (this.stretched && (await this.sizeNow()) === this.stretched) {
      this.untilSized(this.stretched);
      return this.guest(
        opts,
        "the emulator draws a foldable's other display stretched into its frame",
      );
    }
    try {
      return await this.openPixels(grpc, tell);
    } catch (e) {
      if (own === this.opens) this.endPixels();
      return this.guest(opts, (e as Error).message);
    }
  }

  /** The screen's size as it stands upright, as the device says it now. */
  private async sizeNow() {
    const { w, h, rotation } = await this.phone.status();
    return rotation % 2 === 1 ? `${String(h)}x${String(w)}` : `${String(w)}x${String(h)}`;
  }

  /** Ends the picture once the screen is no longer of this size, as a fold makes it: the session opens it anew. */
  private untilSized(size: string) {
    clearInterval(this.turnsTimer);
    this.turnsTimer = setInterval(() => {
      if (this.hidden) return;
      void this.sizeNow().then(
        (now) => {
          if (now === size) return;
          clearInterval(this.turnsTimer);
          this.push?.('emulator-off');
        },
        () => undefined,
      );
    }, TURNS_POLL_MS);
    this.turnsTimer.unref();
  }

  private async guest(opts: MirrorOptions, why: string): Promise<MirrorSource> {
    const { w, h } = await this.phone.status();
    const source = await this.phone.sourceWith(opts, { maxSize: Math.floor(Math.max(w, h) / 2) });
    return {
      ...source,
      // the window says the words before the first colon, and the whole sentence where its pointer rests
      note: `picture lags by seconds: the guest encodes it (${why}), so boot the emulator with appdyno for one with no lag`,
    };
  }

  /**
   * The screen's file: only this user reads it, it holds one frame, as the emulator wants it, and it goes with
   * its process. A frame a process that died left behind goes with the next start.
   */
  private makeFile(w: number, h: number): string {
    const stem = deviceStateFile('mirror', this.serial).replace(/\.json$/, '');
    const folder = dirname(stem);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    for (const name of readdirSync(folder)) {
      const pid = name.startsWith(`${basename(stem)}-`)
        ? /-(\d+)\.rgba$/.exec(name)?.[1]
        : undefined;
      if (pid && !processAlive(Number(pid))) rmSync(join(folder, name), { force: true });
    }
    const file = `${stem}-${process.pid}.rgba`;
    const fd = openSync(file, 'w', 0o600);
    ftruncateSync(fd, w * h * 4);
    closeSync(fd);
    this.file = file;
    return file;
  }

  private async openPixels(
    grpc: GrpcEndpoint,
    tell: (message: ViewerOrder) => void,
  ): Promise<MirrorSource> {
    const screen = await this.phone.status();
    // the emulator's frame keeps the shape it was built with: a guest that rotates draws sideways in it
    const sideways = screen.rotation % 2 === 1;
    const w = sideways ? screen.h : screen.w;
    const h = sideways ? screen.w : screen.h;
    // one stream at a time: one an earlier open left would have the emulator read each frame for it too
    this.endPixels();
    const file = this.makeFile(w, h);
    const client = http2.connect(`http://127.0.0.1:${grpc.port}`, {
      settings: { initialWindowSize: WINDOW_BYTES },
    });
    this.client = client;
    client.on('error', () => undefined);
    // a stream ended as it began, by a close or a later open, still connects: its window is set on nothing
    client.on('connect', () => {
      if (!client.destroyed) client.setLocalWindowSize(WINDOW_BYTES);
    });
    const ask = (method: string, request: Buffer) => {
      const asked = client.request({
        ':method': 'POST',
        ':path': `${CONTROLLER}/${method}`,
        'content-type': 'application/grpc',
        te: 'trailers',
        ...(grpc.token && { authorization: `Bearer ${grpc.token}` }),
      });
      asked.end(grpcFrame(request));
      return asked;
    };
    const stream = ask('streamScreenshot', imageRequest(file, w, h));
    this.endOnceSilent(client, () => ask('getStatus', Buffer.alloc(0)));
    const messages = new GrpcMessages();
    // the picture is the viewer's before the emulator's first answer, which comes with its first image. A refusal, or
    // no answer, ends it and has the session open it again at once, to the guest's picture with the reason: said as it
    // comes, before the stream's close could say the emulator does not answer, where it did
    let answered = false;
    const refuse = (why: string) => {
      if (answered || this.client !== client) return;
      this.refused = why;
      this.endPixels();
      this.push?.('reopen');
    };
    const timer = setTimeout(() => refuse('the gRPC port did not answer'), CONNECT_MS);
    client.once('close', () => clearTimeout(timer));
    stream.once('response', (headers) => {
      const status = headers['grpc-status'];
      if (status !== undefined && status !== '0')
        refuse(`the gRPC port refused: ${String(headers['grpc-message'] ?? status)}`);
      else if (headers[':status'] !== 200)
        refuse(`the gRPC port answered ${String(headers[':status'])}`);
      else {
        answered = true;
        clearTimeout(timer);
      }
    });
    stream.once('error', (e: Error) => refuse(e.message));
    client.once('error', (e: Error) => refuse(e.message));
    let turns = screen.rotation;
    let seen = { w, h, seq: 0 };
    const tick = () => tell({ op: 'tick', ...seen, turns });
    stream.on('data', (chunk: Buffer) => {
      let got: Buffer[];
      try {
        got = messages.push(chunk);
      } catch {
        stream.destroy();
        return;
      }
      for (const m of got) {
        const { w: width, h: height, seq } = imageInfo(m);
        // an inactive display answers an empty image
        if (width === 0 || height === 0) continue;
        // not the size asked for: the frame has another shape than this screen, and would show it stretched
        if (width !== w || height !== h) {
          this.stretched = `${String(w)}x${String(h)}`;
          client.destroy();
          return;
        }
        seen = { w: width, h: height, seq };
        // after the session's `attach`, which this open's end comes before
        setImmediate(tick);
      }
    });
    // a turn of the guest brings no message of its own, and the picture must still turn
    this.turnsTimer = setInterval(() => {
      if (this.hidden) return;
      void this.phone.status().then(
        (now) => {
          const { rotation } = now;
          if (this.client !== client) return;
          // a fold: another display, of another size, where the stream was asked for this one's. It ends, and the
          // session opens it again at the size the device now has
          const across = rotation % 2 === 1;
          if ((across ? now.h : now.w) !== w || (across ? now.w : now.h) !== h) {
            client.destroy();
            return;
          }
          if (rotation === turns) return;
          turns = rotation;
          tick();
        },
        () => undefined,
      );
    }, TURNS_POLL_MS);
    this.turnsTimer.unref();
    const ended = () => {
      if (this.client === client) this.push?.('emulator-off');
    };
    stream.on('close', ended);
    stream.on('error', ended);
    client.on('close', ended);
    return { kind: 'pixels', file, w, h };
  }

  /** Ends the picture once the emulator leaves a question unanswered: the session says so, and looks for it again. */
  private endOnceSilent(client: ClientHttp2Session, ask: () => ClientHttp2Stream) {
    let waits: NodeJS.Timeout | undefined;
    const answered = () => {
      clearTimeout(waits);
      waits = undefined;
    };
    const timer = setInterval(() => {
      if (this.hidden || waits || client.destroyed) return;
      waits = setTimeout(() => client.destroy(), this.answers.silentMs);
      const asked = ask();
      // a refusal is an answer too, as an older emulator's that has no such question
      asked.once('response', answered);
      asked.once('close', answered);
      asked.on('error', () => undefined);
      asked.resume();
    }, this.answers.everyMs);
    timer.unref();
    client.once('close', () => {
      clearInterval(timer);
      answered();
    });
  }

  private endPixels() {
    clearInterval(this.turnsTimer);
    const client = this.client;
    this.client = undefined;
    client?.destroy();
    if (this.file) rmSync(this.file, { force: true });
    this.file = undefined;
  }

  async close() {
    this.endPixels();
    await this.phone.close();
  }

  watch(onChange: (s: DeviceState) => void) {
    this.push = onChange;
    const off = this.phone.watch(onChange);
    return () => {
      this.push = undefined;
      off();
    };
  }
}
