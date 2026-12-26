import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { must, stackLines, whereMain } from '@appdyno/core';
import { stacksOfSample } from '../src/sample-stacks.js';

/** Reports of macOS's `sample`, 1 s every 20 ms: a fixture app with a queue at sleep, and a program at work on two lines. */
const report = (name: string) =>
  readFileSync(new URL(`./fixtures/sample-${name}.txt`, import.meta.url), 'utf8');

describe('stacks out of a sample', () => {
  it('has each thread by its name, the main one first, and the calls as a debugger numbers them', () => {
    const { threads } = stacksOfSample(report('app-running'));
    expect(threads.map((t) => t.name)).toEqual([
      'main',
      'com.apple.UIKit.inProcessAnimationManager',
      'com.apple.root.user-initiated-qos',
      'thread 4',
      'thread 5',
    ]);
    const main = must(threads[0], 'the main thread');
    expect(main.main).toBe(true);
    expect(main.frames[0]).toMatchObject({
      index: 0,
      name: 'mach_msg2_trap',
      module: 'libsystem_kernel.dylib',
      own: false,
    });
    expect(whereMain(main)).toBe('the main thread waits for input: it is not held');
  });

  it("has a line where the app's own code has one, and none the compiler made", () => {
    const { threads } = stacksOfSample(report('app-running'));
    expect(stackLines(must(threads[2], 'the queue').frames)).toEqual([
      '#0 __semwait_signal (libsystem_kernel.dylib)',
      '#1 nanosleep (libsystem_c.dylib)',
      '#2 usleep (libsystem_c.dylib)',
      '#3 closure #1 in markAround(_:ms:) FixtureApp.swift:20',
      '#4 thunk for @escaping @callee_guaranteed @Sendable () -> () (Fixture.debug.dylib)',
      '   … 7 of libdispatch.dylib, libsystem_pthread.dylib',
    ]);
    // a system's call with no name is its library's
    expect(must(threads[1], 'the manager').frames[3]).toMatchObject({
      name: '???',
      module: 'AnimationKit',
      own: false,
    });
  });

  it('says for how much of the time the main thread was in the call, whatever its line', () => {
    const { threads, held } = stacksOfSample(report('app-at-work'));
    const main = must(threads[0], 'the main thread');
    expect(whereMain(main)).toBe(
      'the main thread is in work(_:) busy.swift:14, which called usleep',
    );
    // on line 14 for 37 of 48 looks, on 13 for the others
    expect(held).toEqual({ seconds: 1, share: 1 });
  });

  it("says of the app's own code with no symbols that it has none", () => {
    const bare = report('app-at-work').replaceAll(
      /work\(_:\) {2}\(in busy\) \+ \d+ {2}\[0x102c0cb64\] {2}busy\.swift:14/g,
      '???  (in busy)  load address 0x102c0c000 + 0xb64  [0x102c0cb64]',
    );
    const { threads } = stacksOfSample(bare);
    expect(must(threads[0], 'the main thread').frames[3]).toMatchObject({ own: true, bare: true });
  });

  it('is empty for a report with no call graph', () => {
    expect(stacksOfSample('sample cannot examine process 1').threads).toEqual([]);
  });
});
