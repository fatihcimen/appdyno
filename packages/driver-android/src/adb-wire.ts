import type { Socket } from 'node:net';
import { LINE_END } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { endedEmulator } from './emulator-runs.js';

/** The adb server's own protocol: a request framed by its length, an answer read to the byte. */

export type AdbDevice = { serial: string; state: string; props: Record<string, string> };

/** A socket's bytes, taken as many at a time as a request's answer needs. */
export class Reader {
  private chunks: Buffer[] = [];
  private size = 0;
  private waiter: (() => void) | undefined;
  private ended = false;
  private failure: Error | undefined;

  constructor(private readonly socket: Socket) {
    socket.on('data', this.onData);
    socket.on('end', () => this.finish());
    socket.on('close', () => this.finish());
    socket.on('error', (e) => this.finish(e));
  }

  private onData = (b: Buffer) => {
    this.chunks.push(b);
    this.size += b.length;
    this.waiter?.();
  };

  private finish(e?: Error) {
    this.ended = true;
    this.failure ??= e;
    this.waiter?.();
  }

  async exactly(n: number): Promise<Buffer> {
    while (this.size < n) {
      if (this.ended) throw this.failure ?? new Error('adb closed the connection');
      await new Promise<void>((r) => (this.waiter = r));
      this.waiter = undefined;
    }
    const all = Buffer.concat(this.chunks);
    this.chunks = all.length > n ? [all.subarray(n)] : [];
    this.size -= n;
    return all.subarray(0, n);
  }

  /** Stops reading: the socket's later data goes to whoever takes it over. */
  detach(): Buffer {
    // paused until the new owner listens and resumes: data in between must not be lost
    this.socket.pause();
    this.socket.off('data', this.onData);
    const rest = Buffer.concat(this.chunks);
    this.chunks = [];
    this.size = 0;
    return rest;
  }
}

/** A request to the adb server, framed by its length in hex. */
export function send(socket: Socket, payload: string): Promise<void> {
  const body = Buffer.from(payload, 'utf8');
  const head = Buffer.from(body.length.toString(16).padStart(4, '0'), 'ascii');
  return new Promise((resolve, reject) =>
    socket.write(Buffer.concat([head, body]), (e) => (e ? reject(e) : resolve())),
  );
}

/** The server's OKAY, or its FAIL as a refusal. */
export async function okay(reader: Reader, serial?: string): Promise<void> {
  const status = (await reader.exactly(4)).toString('ascii');
  if (status === 'OKAY') return;
  if (status !== 'FAIL')
    throw new DeviceError('INTERNAL', `adb answered ${JSON.stringify(status)}`);
  const len = parseInt((await reader.exactly(4)).toString('ascii'), 16);
  const message = (await reader.exactly(len)).toString('utf8');
  throw gone(message, serial ?? '');
}

const GONE_HINT = 'check that the device is connected and authorized (adb devices)';
const ENDED_HINT =
  "boot it again: its own output says why it ended, and a crash leaves a report in the Mac's DiagnosticReports";

/**
 * An adb failure as a typed error: a missing or offline device is DEVICE_GONE. An emulator gone as its own process
 * ended says so, where the file it keeps while it runs is left: `runs` is where that file is looked for.
 */
export function gone(message: string, what: string, runs?: string): DeviceError {
  const isGone = /device .*not found|offline|unauthorized|no devices|device still connecting/i.test(
    message,
  );
  const emulator = isGone ? /\bemulator-\d+\b/.exec(what)?.[0] : undefined;
  const ended = emulator === undefined ? undefined : endedEmulator(emulator, runs);
  const why =
    ended === undefined
      ? ''
      : `: the emulator itself ended: its process ${String(ended)} no longer runs, and left its run file, which a shutdown takes away`;
  return new DeviceError(
    isGone ? 'DEVICE_GONE' : 'INTERNAL',
    `adb: ${message.trim().slice(0, 300)}${what ? ` (${what})` : ''}${why}`,
    why ? ENDED_HINT : isGone ? GONE_HINT : undefined,
  );
}

export function parseDevices(text: string): AdbDevice[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      // a second phone of one name gets " (2)" in the middle of its serial; a line's end left after it makes it none
      const named = /^\S+(?: \(\d+\)\S*)?/.exec(line)?.[0] ?? '';
      const after = line.slice(named.length).trimStart();
      const [serial, words] = LINE_END.test(after) ? ['', ''] : [named, after];
      const [state = '', ...rest] = words.split(/\s+/);
      const props: Record<string, string> = {};
      for (const kv of rest) {
        const i = kv.indexOf(':');
        if (i > 0) props[kv.slice(0, i)] = kv.slice(i + 1);
      }
      return { serial, state, props };
    });
}
