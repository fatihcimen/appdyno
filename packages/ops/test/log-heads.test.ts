import { describe, expect, it } from 'vitest';
import { foldRepeats, sharedHead } from '../src/log-heads.js';

const texts = (lines: string[]) => foldRepeats(lines).map((l) => l.text);

describe("what a log's lines repeat", () => {
  it('says a line again with the same tag, level and message once, where it came first, with its count and last time', () => {
    const mesa = 'E MESA    : Failed to open rendernode: No such file or directory';
    expect(
      texts([
        `12-31 12:31:10.703  4242  4250 ${mesa}`,
        '12-31 12:31:11.000  4242  4242 I App: started',
        // another thread's is the same line, and another process's, level's or tag's is not
        `12-31 12:32:00.000  4242  4251 ${mesa}`,
        `12-31 12:32:01.000  4300  4300 ${mesa}`,
        '12-31 12:32:02.000  4242  4242 W App: started',
        '12-31 12:32:03.000  4242  4242 I Apps: started',
        `12-31 12:33:38.542  4242  4250 ${mesa}`,
        `01-01 00:00:00.001  4300  4300 ${mesa}`,
      ]),
    ).toEqual([
      `12-31 12:31:10.703  4242  4250 ${mesa} ×3, last 12:33:38.542`,
      '12-31 12:31:11.000  4242  4242 I App: started',
      // the last on another day says which
      `12-31 12:32:01.000  4300  4300 ${mesa} ×2, last 01-01 00:00:00.001`,
      '12-31 12:32:02.000  4242  4242 W App: started',
      '12-31 12:32:03.000  4242  4242 I Apps: started',
    ]);
    expect(foldRepeats([])).toEqual([]);
  });

  it("folds a simulator's and an iPhone's lines alike, with no last time where it is the first", () => {
    expect(
      texts([
        '2026-11-05 04:46:59.959 E  App[1:2] [dev.app:net] closed',
        '2026-11-05 04:46:59.959 E  App[1:1a] [dev.app:net] closed',
        '2026-11-18 10:42:07.120 Df [dev.app:link] opened',
        '2026-11-18 10:42:08.120 Df [dev.app:link] opened',
      ]),
    ).toEqual([
      '2026-11-05 04:46:59.959 E  App[1:2] [dev.app:net] closed ×2',
      '2026-11-18 10:42:07.120 Df [dev.app:link] opened ×2, last 10:42:08.120',
    ]);
  });

  it('counts a message of several lines on its first, and one too long to show whole where it is cut', () => {
    const long = `12-31 12:00:00.000  1  1 I App: ${'x'.repeat(5_000)}`;
    const [two, cut = ''] = texts([
      '12-31 12:00:00.000  1  1 I App: cart\n  2 items',
      '12-31 12:00:01.000  1  1 I App: cart\n  2 items',
      long,
      long.replace('00.000', '02.000'),
    ]);
    expect(two).toBe('12-31 12:00:00.000  1  1 I App: cart ×2, last 12:00:01.000\n  2 items');
    expect(cut).toMatch(/x ×2, last 12:00:02\.000$/);
    expect(cut.length).toBeLessThan(2_000);
  });

  it('counts what was written several times in one moment, which a log hands over as one message', () => {
    const at = (time: string) => `12-31 13:28:03.${time} 21046 21092 E MESA    : `;
    const said = 'Failed to open rendernode: No such file or directory';
    const lines = [
      `${at('345')}${said}`,
      `${at('349')}${said}\n${said}`,
      `${at('352')}${said}\n${said}\n${said}`,
      // two that differ are one message, as far as a log can tell
      `${at('360')}${said}\nno driver\n${said}`,
      `${at('388')}${said}`,
    ];
    expect(foldRepeats(lines)).toEqual([
      { text: `${lines[0] ?? ''} ×7, last 13:28:03.388`, times: 7, last: 4 },
      { text: lines[3], times: 1, last: 3 },
    ]);
    expect(foldRepeats(lines.slice(1, 2)).map((l) => l.text)).toEqual([`${at('349')}${said} ×2`]);
  });

  it('never folds a line of a stack trace, nor the one a trace stands under', () => {
    const at = (ms: number, words: string) =>
      `12-31 12:00:0${Math.floor(ms / 1000)}.${String(ms % 1000).padStart(3, '0')}  1  7 W System.err: ${words}`;
    // printed a line at a time, as `printStackTrace` does, or logged as one message
    const trace = (ms: number) => [
      at(ms, 'java.io.IOException: closed'),
      at(ms + 1, '\tat dev.app.Net.read(Net.java:12)'),
      at(ms + 1, 'Caused by: java.net.SocketException: reset'),
      at(ms + 2, '\t... 12 more'),
    ];
    const one = (ms: number) =>
      `12-31 12:00:0${ms}.000  1  1 E App: failed\njava.io.IOException: closed\n\tat dev.app.Net.read(Net.java:12)`;
    const others = [
      '12-31 12:00:07.000  1  1 I flutter: #0      main (package:app/main.dart:3:5)',
      '12-31 12:00:08.000  1  1 F DEBUG   :       #00 pc 000000000004f0b4  /system/lib64/libc.so',
      '2026-11-05 04:46:59.959 E  App[1:2] 0   CoreFoundation  0x00000001804ae0f8 __exceptionPreprocess + 172',
      '12-31 12:00:09.000  1  1 E ReactNativeJS:     at render (index.bundle:12:3)',
    ];
    const lines = [...trace(1_000), ...trace(3_000), one(5), one(6), ...others, ...others];
    expect(texts(lines)).toEqual(lines);
    // words that only look like a frame's are a line's like any other's
    expect(
      texts([at(1, 'at home'), at(2, 'at home'), at(3, '#4 is in'), at(4, '#4 is in')]),
    ).toEqual([
      `${at(1, 'at home')} ×2, last 12:00:00.002`,
      `${at(3, '#4 is in')} ×2, last 12:00:00.004`,
    ]);
  });

  it('counts a line of no such shape only where it follows itself', () => {
    expect(texts(['a', 'a', 'b', 'a', 'c', 'c', 'c'])).toEqual(['a ×2', 'b', 'a', 'c ×3']);
  });

  it("says logcat's day and process once, and keeps each line's time, thread, rank and words", () => {
    const lines = [
      '11-14 22:59:50.001  4242  4242 I App: started',
      '11-14 22:59:52.313  4242  4250 E RealImageLoader: Failed to load\njava.io.IOException: closed\n\tat Zygote.main',
      '11-14 22:59:53.000  4242  4242 I App: next 11-14 22:59:53.000',
    ];
    expect(sharedHead(lines)).toEqual({
      shared: ['11-14', 'pid 4242'],
      lines: [
        '22:59:50.001 4242 I App: started',
        '22:59:52.313 4250 E RealImageLoader: Failed to load\njava.io.IOException: closed\n\tat Zygote.main',
        '22:59:53.000 4242 I App: next 11-14 22:59:53.000',
      ],
    });
  });

  it("says a simulator's day and process once", () => {
    const lines = [
      '2026-11-05 04:46:59.959 F  App[1:2] it went wrong\n    timeEntry = 1;',
      '2026-11-05 04:46:59.960 Df App[1:1a] [com.apple] next',
      '2026-11-05 04:47:00.000 Df App[1:2] (libswiftCore.dylib) Fatal error: Index out of range',
    ];
    expect(sharedHead(lines)).toEqual({
      shared: ['2026-11-05', 'App[1]'],
      lines: [
        '04:46:59.959 F  2 it went wrong\n    timeEntry = 1;',
        '04:46:59.960 Df 1a [com.apple] next',
        '04:47:00.000 Df 2 (libswiftCore.dylib) Fatal error: Index out of range',
      ],
    });
  });

  it('leaves out only what every line has the same', () => {
    const two = [
      '11-14 22:59:50.001  4242  4242 I App: started',
      '11-14 22:59:50.002  4300  4300 I App: its new process',
      '11-14 22:59:50.003  4300  4300 I App: next',
    ];
    expect(sharedHead(two)).toEqual({
      shared: ['11-14'],
      lines: two.map((l) => l.slice(6)),
    });
    const pastMidnight = [...two.slice(0, 2), '11-15 00:00:00.003  4300  4300 I App: next'];
    expect(sharedHead(pastMidnight)).toEqual({ shared: [], lines: pastMidnight });
    const unknown = ['E AndroidRuntime: FATAL', ...two];
    expect(sharedHead(unknown)).toEqual({ shared: [], lines: unknown });
    expect(sharedHead(two.slice(0, 2))).toEqual({ shared: [], lines: two.slice(0, 2) });
  });
});
