import { describe, expect, it, vi } from 'vitest';
import { lockdownFrame, nextLockdownMessage } from '../../usbmux.js';
import { writeBplist } from '../../webinspector.js';
import type { IpStack, TcpConnection } from '../ipstack.js';
import { followLog, LOG_RELAY, LogRelayReader, readEntry } from '../log-relay.js';
import type { ServiceList } from '../services.js';

/**
 * The fixture's own line, `appdyno-fixture://log/i0-raw-2`, as an iPhone 13 Pro Max on iOS 27.2 sent it: the app's
 * container id and the build's ids are zeroed.
 */
const FIXTURE_LINE = Buffer.from(
  '020800000081000000a9360000a936000000000000000000000000000000000000000000006400000000000000000000' +
    '000000000000002293fc6a0000000026bb08000400020200800a001303e2fd001a0000ba716c00000000000000000000' +
    '000000000000000000000064001d0000006c8408001400000005000000000000002f707269766174652f7661722f636f' +
    '6e7461696e6572732f42756e646c652f4170706c69636174696f6e2f30303030303030302d303030302d303030302d30' +
    '3030302d3030303030303030303030302f466978747572652e6170702f46697874757265002f707269766174652f7661' +
    '722f636f6e7461696e6572732f42756e646c652f4170706c69636174696f6e2f30303030303030302d303030302d3030' +
    '30302d303030302d3030303030303030303030302f466978747572652e6170702f466978747572650061707064796e6f' +
    '2d66697874757265206c6f672069302d7261772d32006465762e61707064796e6f2e66697874757265006c696e6b00',
  'hex',
);
const PID = 13993;

const answer = (status: Record<string, string>) => {
  const body = writeBplist(status);
  const head = Buffer.alloc(5);
  head[0] = 1;
  head.writeUInt32BE(body.length, 1);
  return Buffer.concat([head, body]);
};
const ACCEPTED = answer({ Status: 'RequestSuccessful' });
const entry = (body: Buffer) => {
  const head = Buffer.alloc(5);
  head[0] = 2;
  head.writeUInt32LE(body.length, 1);
  return Buffer.concat([head, body]);
};
const changed = (at: number, value: number) => {
  const b = Buffer.from(FIXTURE_LINE);
  b[at] = value;
  return b;
};

describe("the log relay's entries", () => {
  it("reads the app's line: its process, time, level, sender, words, subsystem and category", () => {
    const line = readEntry(FIXTURE_LINE);
    expect(line).toMatchObject({
      pid: PID,
      level: 'default',
      process: 'Fixture',
      sender: 'Fixture',
      message: 'appdyno-fixture log i0-raw-2',
      subsystem: 'dev.appdyno.fixture',
      category: 'link',
    });
    expect(line?.at).toBeCloseTo(1_794_937_634_572.198, 3);
  });

  it("reads os_log's levels", () => {
    const levels = [0x01, 0x02, 0x10, 0x11].map((v) => readEntry(changed(0x44, v))?.level);
    expect(levels).toEqual(['info', 'debug', 'error', 'fault']);
  });

  it('passes over an activity begun, which is not a line, and refuses parts that do not add up', () => {
    expect(readEntry(changed(1, 2))).toBeUndefined();
    expect(() => readEntry(FIXTURE_LINE.subarray(0, -1))).toThrow('do not add up');
  });
});

describe('reading what the relay sends', () => {
  it('takes its answer, then lines, however the bytes are cut', () => {
    const lines: string[] = [];
    const answered = vi.fn();
    const reader = new LogRelayReader(PID, (l) => lines.push(l.message), answered);
    const all = Buffer.concat([ACCEPTED, entry(FIXTURE_LINE), entry(FIXTURE_LINE)]);
    for (let i = 0; i < all.length; i++) reader.feed(all.subarray(i, i + 1));
    expect(lines).toEqual(['appdyno-fixture log i0-raw-2', 'appdyno-fixture log i0-raw-2']);
    expect(answered).toHaveBeenCalledOnce();
  });

  it("keeps no line of another process, and none of an activity's name", () => {
    const lines = vi.fn();
    const other = Buffer.from(FIXTURE_LINE);
    other.writeUInt32LE(PID + 1, 9);
    new LogRelayReader(PID, lines).feed(
      Buffer.concat([ACCEPTED, entry(other), entry(changed(1, 2))]),
    );
    expect(lines).not.toHaveBeenCalled();
  });

  it('says what the relay refused with, and what it cannot read', () => {
    const refused = new LogRelayReader(PID, vi.fn());
    expect(() =>
      refused.feed(answer({ Status: 'RequestFailed', Error: 'no such process' })),
    ).toThrow('the log relay refused, RequestFailed: no such process');
    expect(() => new LogRelayReader(PID, vi.fn()).feed(entry(FIXTURE_LINE))).toThrow('of kind 2');
  });
});

describe('following a process', () => {
  /** A relay's end of one connection: it answers the check-in, then a request with what it is given. */
  function relay(reply: Buffer | 'close') {
    let data: ((d: Buffer) => void) | undefined;
    const closes: ((why: string) => void)[] = [];
    const asked: Record<string, unknown>[] = [];
    const reset = vi.fn();
    const connection = {
      reset,
      onData: (l: (d: Buffer) => void) => void (data = l),
      onClose: (l: (why: string) => void) => void closes.push(l),
      write: (b: Buffer) => {
        const m = nextLockdownMessage(b)?.message as Record<string, unknown>;
        asked.push(m);
        queueMicrotask(() => {
          if (m.Request === 'RSDCheckin') {
            data?.(Buffer.concat([lockdownFrame({ Request: 'RSDCheckin' }), lockdownFrame({})]));
          } else if (reply === 'close') {
            for (const c of closes) c('the phone closed the connection');
          } else data?.(reply);
        });
      },
    };
    const stack = { connect: () => Promise.resolve(connection) } as unknown as IpStack;
    const services: ServiceList = { ports: { [LOG_RELAY]: 1 }, properties: {}, close: vi.fn() };
    return { stack, services, asked, reset, connection: connection as unknown as TcpConnection };
  }

  it('asks for the one process, and hands on its lines once the relay took the request', async () => {
    const r = relay(Buffer.concat([ACCEPTED, entry(FIXTURE_LINE)]));
    const lines: string[] = [];
    const c = await followLog(r.stack, r.services, PID, (l) => lines.push(l.message));
    expect(c).toBe(r.connection);
    // 28 has no debug flag: iOS gave default lines, errors and faults by it, and the app was not slowed
    expect(r.asked.at(-1)).toMatchObject({ Request: 'StartActivity', Pid: PID, StreamFlags: 28 });
    // log lines alone: with signposts in it a follow left the app sending them long after it ended
    expect(r.asked.at(-1)).toMatchObject({ MessageFilter: 4 });
    await Promise.resolve();
    expect(lines).toEqual(['appdyno-fixture log i0-raw-2']);
  });

  it('asks for every level only where all lines are wanted', async () => {
    const r = relay(ACCEPTED);
    await followLog(r.stack, r.services, PID, vi.fn(), true);
    expect(r.asked.at(-1)).toMatchObject({ Pid: PID, StreamFlags: 60, MessageFilter: 4 });
  });

  it('fails with why the connection ended, and leaves the relay writing to no one', async () => {
    const r = relay('close');
    await expect(followLog(r.stack, r.services, PID, vi.fn())).rejects.toThrow(
      'the phone closed the connection',
    );
    expect(r.reset).toHaveBeenCalled();
  });

  it('says so of a phone that lists no relay', async () => {
    const r = relay('close');
    r.services.ports = {};
    await expect(followLog(r.stack, r.services, PID, vi.fn())).rejects.toThrow('no log relay');
  });
});
