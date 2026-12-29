import { basename } from 'node:path';
import type { PhoneLogLine } from '../phone-stream-port.js';
import { lockdownFrame, readPlist } from '../usbmux.js';
import type { IpStack, TcpConnection } from './ipstack.js';
import type { ServiceList } from './services.js';
import { checkIn } from './shim.js';

/**
 * A running app's log, as the phone's log relay sends it over the tunnel: one process's lines, from the moment they are
 * asked for, with the app left running. Nothing before that moment is sent, and nothing is kept on the phone for later.
 */

export const LOG_RELAY = 'com.apple.os_trace_relay.shim.remote';

/** The relay's own levels, os_log's types. */
const LEVELS: Record<number, RelayLine['level']> = {
  0x00: 'default',
  0x01: 'info',
  0x02: 'debug',
  0x10: 'error',
  0x11: 'fault',
};

export type RelayLine = PhoneLogLine;

const ANSWER = 1;
const ENTRY = 2;
/** An entry of a message; the relay also sends the names of activities begun, which are not lines. */
const MESSAGE = 8;
const HEAD = 0x81;
const ANSWER_MS = 8_000;
/**
 * What a follow asks for. Asked by trial of an iPhone with iOS 27.2.1: 60 sends every level, 28, which is that without
 * os_log's debug flag, default lines, errors and faults, and no other single flag brings info lines without debug ones.
 */
const FLAGS = { all: 60, usual: 28 };
/**
 * Log lines alone, of the kinds a relay can send. All of them, 65,535, brought not one line more and had the app send its
 * signposts too, 2,000 a second under an accessibility walk: a walk of 0.7 s took 4.3 on an iPhone Duo and one of 1.0 s
 * 5.9 on an iPhone 13 Pro Max, and still did a minute after the follow ended, until the app was started anew.
 */
const LINES = 4;

const text = (b: Buffer) => b.toString('utf8').replace(/\0+$/, '');

/** One entry's line, by its layout as the phone sends it; none for what is not a message. */
export function readEntry(b: Buffer): RelayLine | undefined {
  if (b.length < HEAD || b[1] !== MESSAGE) return undefined;
  const fileEnd = b.indexOf(0, HEAD);
  if (fileEnd < 0) throw new Error('a log entry with no process name');
  const imageSize = b.readUInt16LE(0x6b);
  const messageSize = b.readUInt16LE(0x6d);
  const subsystemSize = b.readUInt32LE(0x75);
  const categorySize = b.readUInt32LE(0x79);
  const image = fileEnd + 1;
  const message = image + imageSize;
  const subsystem = message + messageSize;
  if (subsystem + subsystemSize + categorySize !== b.length) {
    throw new Error('a log entry whose parts do not add up to its length');
  }
  const sub = text(b.subarray(subsystem, subsystem + subsystemSize));
  const category = text(b.subarray(subsystem + subsystemSize));
  return {
    pid: b.readUInt32LE(9),
    at: b.readUInt32LE(55) * 1000 + b.readUInt32LE(63) / 1000,
    level: LEVELS[b[0x44] ?? 0] ?? 'default',
    process: basename(text(b.subarray(HEAD, fileEnd))),
    sender: basename(text(b.subarray(image, message))),
    message: text(b.subarray(message, subsystem)),
    ...(sub && { subsystem: sub }),
    ...(category && { category }),
  };
}

/**
 * What the relay sends after a request, as it comes: its answer, then entries. A refusal, or what cannot be read,
 * throws. Lines of any process but `pid` are dropped here, before anything keeps them.
 */
export class LogRelayReader {
  private held: Buffer = Buffer.alloc(0);
  private answered = false;

  constructor(
    private readonly pid: number,
    private readonly onLine: (line: RelayLine) => void,
    private readonly onAnswer: () => void = () => undefined,
  ) {}

  feed(chunk: Buffer) {
    this.held = this.held.length ? Buffer.concat([this.held, chunk]) : chunk;
    for (;;) {
      if (this.held.length < 5) return;
      const kind = this.held.readUInt8(0);
      if (kind !== (this.answered ? ENTRY : ANSWER)) {
        throw new Error(`the log relay sent a part of kind ${kind}`);
      }
      // the answer's length is big-endian, an entry's little-endian
      const size = this.answered ? this.held.readUInt32LE(1) : this.held.readUInt32BE(1);
      if (this.held.length < 5 + size) return;
      const body = this.held.subarray(5, 5 + size);
      this.held = this.held.subarray(5 + size);
      if (this.answered) this.take(body);
      else this.answer(body);
    }
  }

  private answer(body: Buffer) {
    const a = readPlist(body) as Record<string, unknown>;
    if (a.Status !== 'RequestSuccessful') {
      const why = typeof a.Error === 'string' ? `: ${a.Error}` : '';
      throw new Error(`the log relay refused, ${String(a.Status)}${why}`);
    }
    this.answered = true;
    this.onAnswer();
  }

  private take(body: Buffer) {
    const line = readEntry(body);
    if (line?.pid === this.pid) this.onLine(line);
  }
}

/**
 * One process's lines from now on, on a connection of its own, which is the caller's to reset. A quiet process keeps
 * the connection: the phone probes it, and the stack answers. `all`: its info and debug lines too, which a process writes
 * only while they are followed: Apple's frameworks wrote 20,000 in 11 s of a shop's app, which took 14 s for a search of 2.
 */
export async function followLog(
  stack: IpStack,
  services: ServiceList,
  pid: number,
  onLine: (line: RelayLine) => void,
  all = false,
): Promise<TcpConnection> {
  const port = services.ports[LOG_RELAY];
  if (!port) throw new Error('the phone lists no log relay');
  const connection = await stack.connect(port);
  try {
    await checkIn(connection);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the log relay did not answer')), ANSWER_MS);
      const reader = new LogRelayReader(pid, onLine, () => {
        clearTimeout(timer);
        resolve();
      });
      connection.onClose((why) => {
        clearTimeout(timer);
        reject(new Error(why));
      });
      connection.onData((d) => reader.feed(d));
      connection.write(
        lockdownFrame({
          Request: 'StartActivity',
          MessageFilter: LINES,
          Pid: pid,
          StreamFlags: all ? FLAGS.all : FLAGS.usual,
        }),
      );
    });
    return connection;
  } catch (e) {
    connection.reset();
    throw e;
  }
}
