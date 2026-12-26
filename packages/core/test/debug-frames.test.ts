import { describe, expect, it } from 'vitest';
import { framesOf, ownFrame, stackLines, whereMain, type DebugThread } from '../src/index.js';

const APP = '/Devices/D/data/Containers/Bundle/Application/A/Fixture.app';
const modules = new Map([
  ['app', { name: 'Fixture.debug.dylib', own: true, symbols: true }],
  ['bare', { name: 'Shop', own: true, symbols: false }],
  ['kernel', { name: 'libsystem_kernel.dylib', own: false, symbols: false }],
  ['cf', { name: 'CoreFoundation', own: false, symbols: false }],
  ['ui', { name: 'SwiftUI', own: false, symbols: false }],
]);
// frames as Xcode 27.2's lldb-dap gave them: one with no source has an instruction's line, after a backtick path
const lib = (name: string, moduleId: string) => ({
  id: 1,
  name,
  line: 55,
  moduleId,
  source: { name, path: `/usr/lib/${moduleId}\`${name}` },
});
const own = (name: string, file: string, line: number) => ({
  id: 1,
  name,
  line,
  moduleId: 'app',
  source: { name: file, path: `/src/Fixture/${file}` },
});

const IDLE = [
  lib('mach_msg2_trap', 'kernel'),
  lib('mach_msg', 'kernel'),
  lib('__CFRunLoopServiceMachPort', 'cf'),
  lib('__CFRunLoopRun', 'cf'),
  lib('UIApplicationMain', 'ui'),
  { ...lib('main', 'app'), source: { name: 'main', path: `${APP}/Fixture.debug.dylib\`main` } },
];
const BUSY = [
  lib('__semwait_signal', 'kernel'),
  lib('usleep', 'kernel'),
  own('knownCost()', 'StallScreen.swift', 9),
  own('closure #1 in StallScreen.body.getter', 'StallScreen.swift', 21),
  lib('partial apply', 'ui'),
  lib('ButtonAction.callAsFunction()', 'ui'),
  lib('__CFRunLoopRun', 'cf'),
  { ...own('<compiler-generated>', 'Fixture.swift', 0) },
];

const main = (frames: Parameters<typeof framesOf>[0]): DebugThread => ({
  id: 7,
  name: 'main',
  main: true,
  frames: framesOf(frames, modules),
});

describe('the frames of a stack', () => {
  it('have a file and a line only where the debugger has them', () => {
    const frames = framesOf(BUSY, modules);
    expect(frames[0]).toEqual({
      index: 0,
      id: 1,
      name: '__semwait_signal',
      module: 'libsystem_kernel.dylib',
      own: false,
    });
    expect(frames[2]).toMatchObject({ file: '/src/Fixture/StallScreen.swift', line: 9, own: true });
    expect(frames[7]).not.toHaveProperty('line');
    expect(ownFrame(frames)?.name).toBe('knownCost()');
    expect(ownFrame(framesOf(IDLE, modules))).toBeUndefined();
  });

  it("show the app's own, what each called, and the rest as a count", () => {
    expect(stackLines(framesOf(BUSY, modules))).toEqual([
      '#0 __semwait_signal (libsystem_kernel.dylib)',
      '#1 usleep (libsystem_kernel.dylib)',
      '#2 knownCost() StallScreen.swift:9',
      '#3 closure #1 in StallScreen.body.getter StallScreen.swift:21',
      '   … 3 of SwiftUI, CoreFoundation',
      '#7 <compiler-generated> (Fixture.debug.dylib)',
    ]);
  });

  it("say that the app's own have no symbols, in place of naming them wrongly", () => {
    const frames = framesOf([lib('___lldb_unnamed_symbol_1de4c97c8', 'bare')], modules);
    expect(frames[0]).toMatchObject({ own: true, bare: true });
    expect(stackLines(frames)).toEqual(['#0 ? (Shop, no symbols)']);
  });
});

describe('where the main thread is', () => {
  it('waits for input, which is no hang', () => {
    expect(whereMain(main(IDLE))).toBe('the main thread waits for input: it is not held');
  });

  it("sits in a call of the app's own, by its line and what it called", () => {
    expect(whereMain(main(BUSY))).toBe(
      'the main thread is in knownCost() StallScreen.swift:9, which called usleep',
    );
  });

  it('called the nearest that has a name: one the linker merged, or with no symbol, says nothing', () => {
    const at = BUSY.findIndex((f) => f.name.startsWith('knownCost'));
    const under = [
      lib('mach_absolute_time', 'kernel'),
      lib('???', 'cf'),
      lib('<deduplicated_symbol>', 'cf'),
    ];
    expect(whereMain(main([...under, ...BUSY.slice(at)]))).toContain(
      'which called mach_absolute_time',
    );
    expect(whereMain(main([...under.slice(1), ...BUSY.slice(at)]))).toBe(
      'the main thread is in knownCost() StallScreen.swift:9',
    );
  });

  it("is somewhere of the system's, by its first named call", () => {
    expect(whereMain(main([lib('__psynch_mutexwait', 'kernel'), lib('viewDidLoad', 'ui')]))).toBe(
      "the main thread is in __psynch_mutexwait (libsystem_kernel.dylib), with no line of the app's own on it",
    );
  });
});
