import { basename } from 'node:path';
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

export type RelayLine = {
  pid: number;
  /** Epoch ms by the phone's clock, to the microsecond. */
  at: number;
  level: 'default' | 'info' | 'debug' | 'error' | 'fault';
  /** The process's executable, by its file name. */
  process: string;
  /** The library or executable whose code wrote it, by its file name. */
  sender: string;
  message: string;
  subsystem?: string;
  category?: string;
};

const ANSWER = 1;
const ENTRY = 2;
/** An entry of a message; the relay also sends the names of activities begun, which are not lines. */
const MESSAGE = 8;
const HEAD = 0x81;
const ANSWER_MS = 8_000;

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
 * One process's lines from now on, on a connection of its own, which is the caller's to close. A quiet process keeps
 * the connection: the phone probes it, and the stack answers.
 */
export async function followLog(
  stack: IpStack,
  services: ServiceList,
  pid: number,
  onLine: (line: RelayLine) => void,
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
          MessageFilter: 65_535,
          Pid: pid,
          StreamFlags: 60,
        }),
      );
    });
    return connection;
  } catch (e) {
    connection.close();
    throw e;
  }
}
