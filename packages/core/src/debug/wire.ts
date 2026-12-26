import type { ChildProcess } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { DeviceError } from '@appdyno/protocol';
import { endChild } from '../end-child.js';

/** What an adapter tells unasked: a stop, a module loaded, the app's end. */
export type DebugEvent = { event: string; body: unknown };

/**
 * A debugger behind the Debug Adapter Protocol, whichever it is: Xcode's own as a process, or one of appdyno's in this
 * one. A request it refuses fails in its own words.
 */
export type DebugAdapter = {
  request(command: string, args?: object, timeoutMs?: number): Promise<unknown>;
  /** Until what it returns is called. */
  listen(heard: (e: DebugEvent) => void): () => void;
  /** When it has ended, whoever ended it. */
  readonly ended: Promise<void>;
  /** Its process, where it is one. */
  readonly pid?: number | undefined;
  close(): Promise<void>;
};

/** How long a request may take where its caller names no time: the first look at a value reads the app's types. */
const REQUEST_MS = 20_000;

const HEAD_END = Buffer.from('\r\n\r\n');

/** Each whole message of a stream, `Content-Length: n` before n bytes of JSON, however the stream is cut. */
export function dapMessages(heard: (message: unknown) => void) {
  let held: Buffer = Buffer.alloc(0);
  return (chunk: Buffer) => {
    held = held.length === 0 ? chunk : Buffer.concat([held, chunk]);
    for (;;) {
      const head = held.indexOf(HEAD_END);
      if (head < 0) return;
      const length = Number(/Content-Length: *(\d+)/i.exec(held.toString('latin1', 0, head))?.[1]);
      const start = head + HEAD_END.length;
      if (Number.isNaN(length)) {
        held = held.subarray(start);
        continue;
      }
      if (held.length < start + length) return;
      const text = held.toString('utf8', start, start + length);
      held = held.subarray(start + length);
      heard(JSON.parse(text));
    }
  };
}

type Answer = {
  type?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  body?: { error?: { format?: string } };
  event?: string;
};

type Waiting = { done: (body: unknown) => void; fail: (e: Error) => void };

const gone = () =>
  new DeviceError(
    'CANCELLED',
    'the debugger ended, and let the app run on',
    'ask again: that attaches anew',
  );

/** The protocol over two streams: requests by their number, events to who listens. */
export function adapterOver(
  { to, from }: { to: Writable; from: Readable },
  close: () => Promise<void> = () => Promise.resolve(),
): DebugAdapter {
  const waiting = new Map<number, Waiting>();
  const listeners = new Set<(e: DebugEvent) => void>();
  let seq = 0;
  let over = false;
  const ended = new Promise<void>((done) => {
    const end = () => {
      over = true;
      for (const w of waiting.values()) w.fail(gone());
      waiting.clear();
      done();
    };
    from.once('end', end);
    from.once('close', end);
    from.once('error', end);
  });
  // a write to an adapter that has gone is told by its stream's end
  to.on('error', () => undefined);
  from.on(
    'data',
    dapMessages((message) => {
      const m = message as Answer;
      if (m.type === 'event' && m.event)
        for (const heard of listeners) heard({ event: m.event, body: m.body });
      const asked = m.type === 'response' ? waiting.get(m.request_seq ?? 0) : undefined;
      if (!asked) return;
      waiting.delete(m.request_seq ?? 0);
      if (m.success) asked.done(m.body);
      else
        asked.fail(
          new DeviceError(
            'INVALID_ARGUMENT',
            (m.body?.error?.format ?? m.message ?? 'the debugger refused').trim(),
          ),
        );
    }),
  );
  return {
    ended,
    close,
    listen(heard) {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    request(command, args = {}, timeoutMs = REQUEST_MS) {
      if (over) return Promise.reject(gone());
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const late = setTimeout(() => {
          waiting.delete(id);
          reject(
            new DeviceError('TIMEOUT', `the debugger did not answer ${command} in ${timeoutMs} ms`),
          );
        }, timeoutMs);
        const ends =
          <T>(then: (value: T) => void) =>
          (value: T) => {
            clearTimeout(late);
            then(value);
          };
        waiting.set(id, { done: ends(resolve), fail: ends(reject) });
        const body = JSON.stringify({ seq: id, type: 'request', command, arguments: args });
        to.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
      });
    },
  };
}

/**
 * An adapter as a process of this one's: the end of its stdin lets the app run on and ends it, so a kill of this
 * process does too. One that does not go by it, as in the middle of an attach that never ends, is killed.
 */
export function adapterOf(child: ChildProcess, graceMs = 3_000): DebugAdapter {
  const { stdin, stdout, stderr } = child;
  if (!stdin || !stdout) throw new Error('a debugger is started with its streams');
  // read and let go: a full pipe would hold it
  stderr?.resume();
  child.once('error', () => stdout.destroy());
  const over = adapterOver({ to: stdin, from: stdout }, async () => {
    if (child.pid === undefined) return;
    stdin.end();
    const left = child.exitCode === null && child.signalCode === null;
    if (left)
      await Promise.race([
        new Promise((gone) => child.once('exit', gone)),
        new Promise((late) => setTimeout(late, graceMs)),
      ]);
    // its debug server lets the app run on when it goes, however it went
    await endChild(child, { graceMs, signals: [] });
  });
  return { ...over, pid: child.pid };
}
