import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { connect, type Socket } from 'node:net';
import { callSignal, cancelled, studioSdk } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { type AdbDevice, gone, okay, parseDevices, Reader, send } from './adb-wire.js';
import { downloadedAdb } from './tools.js';

/**
 * A client of the local adb server's own protocol (TCP 127.0.0.1:5037): device lists, raw streams to a
 * device's abstract unix sockets and commands run without starting an adb process per call. Only file
 * pushes and installs use the adb binary (they need its sync protocol).
 */

export type AdbOptions = {
  host?: string;
  port?: number;
  /** The adb binary (start-server, push, install). */
  bin?: string;
  answerMs?: number;
};

/** How long a request may go unanswered: adb itself waits for ever on a device that stopped answering it. */
const ANSWER_MS = 15_000;

/** A cable's serial, or what wireless debugging gives: an address, an IPv6 one in brackets, or an mDNS name. */
const SERIAL = /^[\w.:%[\]() -]{1,96}$/;

export function assertSerial(serial: string): string {
  if (!SERIAL.test(serial))
    throw new DeviceError('INVALID_ARGUMENT', `not a device serial: ${serial}`);
  return serial;
}

/** A serial of a phone reached by the network: it is an address, or a name adb found on the network. */
export const overNetwork = (serial: string) => /:\d+$|\._adb-tls-connect\._tcp/.test(serial);

/** What a phone found on the network is on a cable: an address says nothing of that, the name adb finds it by does. */
export const cableSerial = (serial: string) =>
  /^adb-(.+)-[^-]+\._adb-tls-connect\._tcp/.exec(serial)?.[1];

/** One argument for the device's `sh -c`: single-quoted, quotes inside escaped. */
const PACKAGE_NAME = /^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/;

/** An Android package name, checked before it goes in a shell command. */
export const assertPkg = (p: string) => {
  if (!PACKAGE_NAME.test(p)) throw new DeviceError('INVALID_ARGUMENT', `not a package name: ${p}`);
  return p;
};

/** What a command said, for a refusal. */
export const shortFirstLine = (s: string) => s.trim().split('\n')[0]?.slice(0, 200) ?? '';

/**
 * What `am start -W` said went wrong. `Status: timeout` is no failure: the activity was started and had not
 * drawn when the wait ended (seen at load 500), and a read will tell what is on the screen.
 * A line that only names a component is none either, as `Activity: app/.ExceptionDemoActivity`.
 */
export const amStartError = (out: string) =>
  out
    .split('\n')
    .find((line) => /^(Error|Exception occurred|[\w.$]+Exception:)/.test(line))
    ?.trim()
    .slice(0, 200);

export const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** A text as a regular expression's source that matches it alone: each character a pattern reads as more, escaped. */
export const literal = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/**
 * When something ended, on this Mac's clock, by how many seconds ago the device's shell said it did, by its own clock:
 * `gone`, at no time it can say; nothing or anything else, it has not ended as far as can be told.
 */
export function endedAgo(said: string) {
  const s = said.trim();
  if (s === 'gone') return 0;
  return /^\d+$/.test(s) ? Date.now() - Number(s) * 1_000 : undefined;
}

/** Printed after a command whose answer decides something, as its end: a cut-off answer lacks it. */
const END = ':appdyno-end:';

/**
 * `command`'s whole answer, for one that decides something, as an empty `pidof` that the app is gone: adb's server ends
 * a client's connection cleanly when the device's transport goes, and what came would read as all of it.
 */
export async function wholeAnswer(adb: Adb, serial: string, command: string) {
  const out = await adb.exec(serial, `${command}; echo ${END}`);
  const end = out.lastIndexOf(END);
  if (end < 0)
    throw new DeviceError(
      'DEVICE_GONE',
      `adb lost the device during ${command.slice(0, 80)}: its answer was cut off`,
      'check that the device is connected (adb devices)',
    );
  return out.slice(0, end);
}

const PAIR_MS = 30_000;

export class Adb {
  private readonly host: string;
  /** The adb server's port, for what connects to it by itself. */
  readonly port: number;
  private readonly given: string | undefined;
  private readonly answerMs: number;
  private started: Promise<void> | undefined;

  constructor(opts: AdbOptions = {}) {
    this.host = opts.host ?? '127.0.0.1';
    this.port = opts.port ?? 5037;
    this.given = opts.bin;
    this.answerMs = opts.answerMs ?? ANSWER_MS;
  }

  /** Looked up each time: a hub that stays open can be given one by a person's download. */
  get bin() {
    return this.given ?? process.env.ADB ?? defaultAdb();
  }

  /** Every device adb knows (`adb devices -l`), any state. */
  async devices(): Promise<AdbDevice[]> {
    const { socket, reader } = await this.request('host:devices-l');
    try {
      const len = parseInt((await reader.exactly(4)).toString('ascii'), 16);
      const text = len > 0 ? (await reader.exactly(len)).toString('utf8') : '';
      return parseDevices(text);
    } finally {
      socket.destroy();
    }
  }

  /**
   * A raw stream to `service` on the device (`localabstract:<name>`, `exec:<cmd>`). The socket comes
   * paused with the bytes already read in `rest`: listen, then `resume()`.
   */
  async open(serial: string, service: string): Promise<{ socket: Socket; rest: Buffer }> {
    const { socket, reader } = await this.request(`host:transport:${assertSerial(serial)}`, serial);
    await this.ask(socket, reader, service, serial);
    // from here on the stream is its user's, and may be quiet for as long as it likes
    socket.setTimeout(0);
    return { socket, rest: reader.detach() };
  }

  /**
   * Runs `command` through the device's shell and returns its output (stdout and whatever the command
   * redirects into it). A non-zero exit is not seen here: commands that matter print a marker.
   */
  async exec(serial: string, command: string, opts: { timeoutMs?: number } = {}): Promise<string> {
    return (await this.execBuffer(serial, command, opts)).toString('utf8');
  }

  /** As `exec`, the output as bytes (a file read with `cat`). */
  execBuffer(serial: string, command: string, opts: { timeoutMs?: number } = {}): Promise<Buffer> {
    return this.drain(serial, command, undefined, opts.timeoutMs);
  }

  /** Runs `command` with `input` on its standard input, where no other process reads it, and waits for it to end. */
  async execIn(serial: string, command: string, input: string, timeoutMs?: number): Promise<void> {
    await this.drain(serial, command, input, timeoutMs);
  }

  /**
   * What `command` writes until it ends, at most `timeoutMs`, and the call's cancel stops it. A connection that fails on
   * the way fails it: what came is cut off, not the whole answer, as an empty `pidof` would say the app is gone.
   */
  private async drain(
    serial: string,
    command: string,
    input: string | undefined,
    timeoutMs = 30_000,
  ) {
    const { socket, rest } = await this.open(serial, `exec:${command}`);
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = rest.length ? [rest] : [];
      let failed: Error | undefined;
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new DeviceError('TIMEOUT', `adb command timed out: ${command.slice(0, 80)}`));
      }, timeoutMs);
      socket.on('data', (b: Buffer) => chunks.push(b));
      socket.on('error', (e) => (failed = e));
      socket.on('close', () => {
        clearTimeout(timer);
        if (failed)
          reject(
            new DeviceError(
              'DEVICE_GONE',
              `adb lost the device during ${command.slice(0, 80)}: ${failed.message}`,
              'check that the device is connected (adb devices)',
            ),
          );
        else resolve(Buffer.concat(chunks));
      });
      socket.resume();
      if (input !== undefined) socket.end(input);
      const signal = callSignal();
      const abort = () => {
        clearTimeout(timer);
        socket.destroy();
        reject(cancelled(`adb: ${command.slice(0, 40)}`));
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
      socket.once('close', () => signal?.removeEventListener('abort', abort));
    });
  }

  /**
   * Starts `command` on the device in the background. The start session is kept open (the device kills
   * a just-started background process when its session ends at once) until the caller closes it, once
   * the process is up; it ends by itself after `holdMs`.
   */
  async startDetached(
    serial: string,
    command: string,
    holdMs = 15_000,
  ): Promise<{ close: () => void }> {
    const { socket } = await this.open(
      serial,
      `exec:(${command}) ; sleep ${Math.ceil(holdMs / 1000)}`,
    );
    socket.on('error', () => undefined);
    socket.resume();
    return { close: () => socket.destroy() };
  }

  /** Pairs with a phone by the code it shows under Wireless debugging. Connecting is adb's own, or a later `connect`. */
  async pair(address: string, code: string) {
    assertSerial(address);
    const said = await this.run(['pair', address, code], PAIR_MS);
    if (!said.includes('Successfully paired'))
      throw new DeviceError('CHECK_FAILED', `adb did not pair: ${shortFirstLine(said)}`);
  }

  /** Runs the adb binary (push, install); `stop` ends it early, as the call's own signal does. */
  run(args: string[], timeoutMs = 120_000, stop?: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const p = spawn(this.bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      p.stdout.on('data', (b: Buffer) => (out += b.toString()));
      p.stderr.on('data', (b: Buffer) => (out += b.toString()));
      // adb killed here says nothing of why: its time ran out, or the client cancelled the call
      let ended: DeviceError | undefined;
      const what = args.join(' ');
      const timer = setTimeout(() => {
        ended = new DeviceError(
          'TIMEOUT',
          `adb did not end within ${String(timeoutMs / 1000)} s (${what.slice(0, 200)})`,
        );
        p.kill('SIGKILL');
      }, timeoutMs);
      const signal = callSignal();
      const abort = () => {
        if (signal?.aborted) ended ??= cancelled(`adb ${what.slice(0, 40)}`);
        p.kill('SIGKILL');
      };
      for (const s of [signal, stop]) s?.addEventListener('abort', abort, { once: true });
      p.once('close', () => {
        for (const s of [signal, stop]) s?.removeEventListener('abort', abort);
      });
      p.on('error', (e) => {
        clearTimeout(timer);
        reject(
          new DeviceError('UNSUPPORTED', `adb could not be started (${this.bin}): ${e.message}`),
        );
      });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(out);
        // all it said, where the message keeps its start: a reason may come after it
        else reject(Object.assign(ended ?? gone(out, what), { cause: out }));
      });
    });
  }

  private async request(service: string, serial?: string) {
    const socket = await this.connectServer();
    const reader = new Reader(socket);
    await this.ask(socket, reader, service, serial);
    return { socket, reader };
  }

  private async ask(socket: Socket, reader: Reader, service: string, serial?: string) {
    try {
      await send(socket, service);
      await okay(reader, serial);
    } catch (e) {
      socket.destroy();
      throw e;
    }
  }

  private async connectServer(): Promise<Socket> {
    try {
      return await this.dial();
    } catch {
      // the server is down (never started, or stopped with kill-server): one start per outage, shared
      // by the callers that find it down at the same time
      this.started ??= this.run(['start-server'], 30_000)
        .then(() => undefined)
        .finally(() => (this.started = undefined));
      await this.started.catch(serverDown);
      // started, as adb said: a dial that fails now is no start that failed, and says what it met
      return await this.dial().catch(unreached);
    }
  }

  private dial(): Promise<Socket> {
    return new Promise((resolve, reject) => {
      // a person's next touch must not wait for an answer to the one before it
      const s = connect({ host: this.host, port: this.port, noDelay: true });
      s.setTimeout(this.answerMs, () =>
        s.destroy(new DeviceError('TIMEOUT', `adb did not answer in ${this.answerMs} ms`)),
      );
      s.once('connect', () => resolve(s));
      s.once('error', reject);
    });
  }
}

/** adb's server that did not start, in a sentence: the log it wrote instead is the cause, for doctor to say. */
function serverDown(e: unknown): never {
  const known = e instanceof DeviceError ? e : undefined;
  // no adb at all, or a call its client gave up, is no failure of the server
  if (known?.code === 'UNSUPPORTED' || known?.code === 'CANCELLED') throw e;
  throw new DeviceError(
    known?.code ?? 'INTERNAL',
    "adb's server did not start",
    'run `adb start-server` in a terminal: it says why',
    { cause: known?.cause ?? e },
  );
}

/** adb's server that started and still could not be reached: what the dial met, in its own words. */
function unreached(e: unknown): never {
  if (e instanceof DeviceError) throw e;
  throw new DeviceError(
    'INTERNAL',
    e instanceof Error ? e.message : String(e),
    'run `adb devices` in a terminal: it says why',
    { cause: e },
  );
}

function defaultAdb(): string {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  // an SDK named with no adb in it, as one that is empty, leaves the download to be found
  if (sdk && (existsSync(`${sdk}/platform-tools/adb`) || !existsSync(downloadedAdb())))
    return `${sdk}/platform-tools/adb`;
  const studio = join(studioSdk(), 'platform-tools/adb');
  if (existsSync(studio)) return studio;
  return existsSync(downloadedAdb()) ? downloadedAdb() : 'adb';
}
