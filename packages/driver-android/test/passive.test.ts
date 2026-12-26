import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Adb } from '../src/adb.js';
import { androidPassive, keepNewest } from '../src/passive.js';

/** A logcat stream that gives what it is told, as adb's raw stream does. */
class FakeStream extends EventEmitter {
  destroyed = false;
  resume() {
    return this;
  }
  destroy() {
    this.destroyed = true;
    return this;
  }
}

/** An adb whose app has the user id `uid` says, and whose streams are kept for the test to write into. */
function fakeAdb(uid: { now: string | undefined }) {
  const streams: { service: string; stream: FakeStream }[] = [];
  const adb = {
    exec: (_serial: string, command: string) => {
      if (command.startsWith('date')) return Promise.resolve('1794960000123\n');
      if (command.startsWith('pid=$(pidof dev.appdyno.fixture)'))
        return Promise.resolve(uid.now ? 'RssAnon:\t   51200 kB\nVmSwap:\t    1024 kB\n' : '');
      if (command.startsWith('pm list packages -U'))
        return Promise.resolve(
          // pm lists every package whose name holds the one asked for, in its own order
          `package:dev.appdyno.fixture.debug uid:10999\n${uid.now ? `package:dev.appdyno.fixture uid:${uid.now}\n` : ''}`,
        );
      return Promise.resolve('');
    },
    open: (_serial: string, service: string) => {
      const stream = new FakeStream();
      streams.push({ service, stream });
      return Promise.resolve({ socket: stream, rest: Buffer.alloc(0) });
    },
  };
  return { adb: adb as unknown as Adb, streams };
}

const line = (at: string, pid: number, text: string, level = 'I') =>
  `${at}  ${pid}  ${pid} ${level} Test    : ${text}\n`;

describe("an Android app's log, followed with nothing on the device", () => {
  it('follows the app by its user id from the start, whatever pid each line came from', async () => {
    const uid = { now: '10207' };
    const { adb, streams } = fakeAdb(uid);
    const following = await androidPassive(adb, 'emulator-5590').log('dev.appdyno.fixture');
    const [first] = streams;
    expect(first?.service).toBe(
      "exec:logcat --uid=10207 -v threadtime -v epoch -T 1794960000.123 '*:I'",
    );
    // a line can come in two reads
    first?.stream.emit(
      'data',
      Buffer.from(line('1794960001.000', 100, 'APPDYNO_MARK pay begin').slice(0, 20)),
    );
    first?.stream.emit(
      'data',
      Buffer.from(line('1794960001.000', 100, 'APPDYNO_MARK pay begin').slice(20)),
    );
    first?.stream.emit('data', Buffer.from(line('1794960002.500', 200, 'refused', 'E')));
    const log = await following.stop();
    expect(first?.stream.destroyed).toBe(true);
    expect(log.lines).toEqual([
      '100  100 I Test    : APPDYNO_MARK pay begin',
      '200  200 E Test    : refused',
    ]);
    expect(log.marks).toEqual([{ at: 1794960001000 }, { at: 1794960002500, level: 'error' }]);
    expect(log.source).toBe('logcat --uid=10207');
  });

  it('follows the app installed after the run began, and again under the user id a new install gives it', async () => {
    vi.useFakeTimers();
    try {
      const uid: { now: string | undefined } = { now: undefined };
      const { adb, streams } = fakeAdb(uid);
      const following = await androidPassive(adb, 'emulator-5590').log('dev.appdyno.fixture');
      expect(streams).toEqual([]);
      uid.now = '10207';
      await vi.advanceTimersByTimeAsync(5_000);
      uid.now = '10300';
      await vi.advanceTimersByTimeAsync(5_000);
      // each from the run's start, as the ring may still hold what came before it was found
      expect(streams.map((s) => s.service)).toEqual([
        "exec:logcat --uid=10207 -v threadtime -v epoch -T 1794960000.123 '*:I'",
        "exec:logcat --uid=10300 -v threadtime -v epoch -T 1794960000.123 '*:I'",
      ]);
      streams[0]?.stream.emit('data', Buffer.from(line('1794960003.000', 300, 'second')));
      streams[1]?.stream.emit('data', Buffer.from(line('1794960001.000', 100, 'first')));
      const log = await following.stop();
      // the two in order of time, whichever stream each came by
      expect(log.lines).toEqual(['100  100 I Test    : first', '300  300 I Test    : second']);
      expect(log.source).toBe('logcat --uid=10207,10300');
    } finally {
      vi.useRealTimers();
    }
  });

  describe('whose stream ends while the run goes on', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const begun = async () => {
      const fake = fakeAdb({ now: '10207' });
      const following = await androidPassive(fake.adb, 'emulator-5590').log('dev.appdyno.fixture');
      const emit = (i: number, text: string) =>
        fake.streams[i]?.stream.emit('data', Buffer.from(text));
      return { ...fake, following, emit };
    };
    const FIRST = line('1794960001.000', 100, 'first');
    const LAST = line('1794960002.500', 100, 'last before', 'E');

    it('is followed again from its last line, which is counted once', async () => {
      const { streams, following, emit } = await begun();
      emit(0, FIRST + LAST);
      streams[0]?.stream.emit('close');
      await vi.advanceTimersByTimeAsync(5_000);
      expect(streams.map((s) => s.service)).toEqual([
        "exec:logcat --uid=10207 -v threadtime -v epoch -T 1794960000.123 '*:I'",
        "exec:logcat --uid=10207 -v threadtime -v epoch -T 1794960002.500 '*:I'",
      ]);
      // the same moment holds one more, which had not come before the loss
      emit(
        1,
        LAST + line('1794960002.500', 200, 'new', 'E') + line('1794960009.000', 100, 'after', 'E'),
      );
      const log = await following.stop();
      expect(log.lines.map((l) => l.split(': ')[1])).toEqual([
        'first',
        'last before',
        'new',
        'after',
      ]);
      expect(log).not.toHaveProperty('note');
      expect(log.source).toBe('logcat --uid=10207');
    });

    it('says that lines may be missing where the device no longer holds the last one', async () => {
      const { streams, following, emit } = await begun();
      emit(0, FIRST + LAST);
      streams[0]?.stream.emit('close');
      await vi.advanceTimersByTimeAsync(5_000);
      emit(1, line('1794960030.000', 100, 'after'));
      expect((await following.stop()).note).toBe(
        'it broke off after 2026-11-18T00:00:02.500Z, and the device had dropped lines by the time it was followed again: errors may be missing',
      );
    });

    it('says from when it has nothing where it could not be followed again', async () => {
      const { adb, streams, following, emit } = await begun();
      emit(0, FIRST + LAST);
      const open = adb.open.bind(adb);
      let refusals = 0;
      Object.assign(adb, {
        open: () => {
          refusals++;
          return Promise.reject(new Error('device offline'));
        },
      });
      streams[0]?.stream.emit('close');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(refusals).toBe(2);
      // one that could not be opened is tried again at the next look
      Object.assign(adb, { open });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(streams).toHaveLength(2);
      streams[1]?.stream.emit('close');
      expect((await following.stop()).note).toBe(
        'it broke off after 2026-11-18T00:00:02.500Z and could not be followed again: errors after that are not in it',
      );
    });
  });

  it('says so of an app that was never installed while it ran', async () => {
    const { adb, streams } = fakeAdb({ now: undefined });
    const log = await (
      await androidPassive(adb, 'emulator-5590').log('dev.appdyno.fixture')
    ).stop();
    expect(streams).toEqual([]);
    expect(log.note).toBe('dev.appdyno.fixture was not installed while the run lasted');
  });

  it("reads the app's memory from its process's status, which asks nothing of the app", async () => {
    const running = fakeAdb({ now: '10207' });
    const passive = androidPassive(running.adb, 'emulator-5590');
    expect(await passive.memoryKb?.('dev.appdyno.fixture')).toBe(52_224);
    const gone = androidPassive(fakeAdb({ now: undefined }).adb, 'emulator-5590');
    await expect(gone.memoryKb?.('dev.appdyno.fixture')).rejects.toThrow(
      'dev.appdyno.fixture is not running',
    );
  });

  it('keeps the newest lines of a long run, and every mark whatever its age', () => {
    const lines = Array.from({ length: 50 }, (_, i) =>
      i === 3 ? `APPDYNO_MARK a begin ${i}` : `line ${i}`,
    );
    const kept = keepNewest(lines, 10);
    expect(kept).toHaveLength(11);
    expect(kept[0]).toBe('APPDYNO_MARK a begin 3');
    expect(kept.at(-1)).toBe('line 49');
    expect(keepNewest(lines.slice(0, 20), 10)).toHaveLength(20);
  });
});
