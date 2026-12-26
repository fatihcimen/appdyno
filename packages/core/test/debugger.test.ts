import { DeviceError } from '@appdyno/protocol';
import { FakeDebugger, fakeTarget, libFrame, ownFrameAt } from '@appdyno/testing/fake-debugger.js';
import { describe, expect, it } from 'vitest';
import { Debugger, type DebugStop } from '../src/index.js';

const HIT = { reason: 'breakpoint', description: 'breakpoint 1.1', hitBreakpointIds: [1] };

async function attached(o: Parameters<typeof Debugger.attach>[1] = {}) {
  const lldb = new FakeDebugger();
  const debug = await Debugger.attach(fakeTarget(lldb), o);
  return { lldb, debug };
}
/** With a breakpoint in the cart, and the app stopped at it. */
async function stopped(o?: Parameters<typeof Debugger.attach>[1]) {
  const both = await attached(o);
  await both.debug.breakAt({ at: 'Cart.swift:31' });
  both.lldb.stop(HIT);
  await both.debug.waitStop(1_000);
  return both;
}

describe('where the app is now', () => {
  it('reads every stack, the main thread first, and lets the app run on', async () => {
    const { lldb, debug } = await attached();
    lldb.frames = [libFrame('usleep'), ownFrameAt('knownCost()', 'Stall.swift', 9)];
    const { threads } = await debug.stacks();
    expect(threads.map((t) => [t.name, t.main])).toEqual([
      ['main', true],
      ['com.apple.uikit.eventfetch-thread', false],
    ]);
    expect(threads[0]?.frames[1]).toMatchObject({ name: 'knownCost()', line: 9, own: true });
    expect(lldb.running).toBe(true);
    // the attach itself had stopped it: no second stop was asked for
    expect(lldb.commands).not.toContain('pause');
    await debug.stacks();
    expect(lldb.commands).toContain('pause');
    expect(lldb.running).toBe(true);
  });

  it('leaves an app that stands at a breakpoint there', async () => {
    const { lldb, debug } = await stopped();
    await debug.stacks();
    expect(lldb.running).toBe(false);
    expect(debug.stop?.why).toBe('breakpoint');
  });
});

describe('an app just attached to, which stands still', () => {
  it('runs while its next stop is waited for', async () => {
    const { lldb, debug } = await attached();
    const waits = debug.waitStop(1_000);
    await expect.poll(() => lldb.running).toBe(true);
    lldb.stop({ reason: 'exception', description: 'EXC_BREAKPOINT' });
    expect(await waits).toMatchObject({ why: 'fatal' });
  });

  it('runs on where nobody asks anything, as when the command that wanted it was ended', async () => {
    const { lldb, debug } = await attached({ firstMs: 20 });
    expect(lldb.running).toBe(false);
    await expect.poll(() => lldb.running).toBe(true);
    expect(debug.over).toBeUndefined();
  });
});

describe('a breakpoint', () => {
  it('is set by a file and a line, or a function, and says where it came to be', async () => {
    const { lldb, debug } = await attached();
    expect(await debug.breakAt({ at: 'Cart.swift:31', when: 'n > 2', hits: 3 })).toMatchObject({
      at: 'Cart.swift:31',
      file: '/src/Shop/Cart.swift',
      line: 31,
    });
    expect(lldb.last('setBreakpoints')).toEqual({
      source: { name: 'Cart.swift', path: 'Cart.swift' },
      breakpoints: [{ line: 31, condition: 'n > 2', hitCondition: '3' }],
    });
    expect(await debug.breakAt({ at: 'total' })).toMatchObject({ line: 28 });
    expect(lldb.last('setFunctionBreakpoints')).toEqual({ breakpoints: [{ name: 'total' }] });
    expect(lldb.running).toBe(true);
    expect(debug.breakpoints.map((b) => b.at)).toEqual(['Cart.swift:31', 'total']);
  });

  it('is met as another is set: the app stays there', async () => {
    const { lldb, debug } = await attached();
    await debug.breakAt({ at: 'Cart.swift:31' });
    const { frames } = lldb;
    // a first stack reads symbols, which takes the debugger longer than setting a breakpoint does
    lldb.answers.stackTrace = async () => {
      await new Promise((r) => setTimeout(r, 40));
      return { stackFrames: frames };
    };
    lldb.stop(HIT, frames);
    await debug.breakAt({ at: 'total' });
    expect(await debug.waitStop(1_000)).toMatchObject({ why: 'breakpoint' });
    expect(lldb.running).toBe(false);
  });

  it('is refused where there is no code, and is not kept', async () => {
    const { lldb, debug } = await attached();
    await expect(debug.breakAt({ at: 'Cart.swift:999' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      hint: expect.stringContaining('line') as string,
    });
    await expect(debug.breakAt({ at: 'nosuch' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(debug.breakpoints).toEqual([]);
    expect(lldb.last('setFunctionBreakpoints')).toEqual({ breakpoints: [] });
  });

  it('stops the app with its stack, once, for who waits and who listens', async () => {
    const { lldb, debug } = await attached();
    const heard: (DebugStop | undefined)[] = [];
    debug.onChange(() => heard.push(debug.stop));
    await debug.breakAt({ at: 'Cart.swift:31' });
    const waits = debug.waitStop(1_000);
    lldb.stop(HIT);
    const stop = await waits;
    expect(stop).toMatchObject({ why: 'breakpoint', what: 'breakpoint Cart.swift:31', thread: 1 });
    expect(stop?.frames[0]).toMatchObject({ name: 'total(_:)', line: 31 });
    expect(heard).toEqual([stop]);
    // one who asks later has it too
    expect(await debug.waitStop(0)).toBe(stop);
  });

  it('stops where its condition is no expression, and says so', async () => {
    const { lldb, debug } = await attached();
    await debug.breakAt({ at: 'Cart.swift:31', when: 'nosuch > 2' });
    lldb.stop(HIT);
    // as both lldb-dap 2100 and 2103 were heard to say it, right after the stop
    for (const output of [
      'error: stopped due to an error evaluating condition of breakpoint 1.1: "nosuch > 2"\n',
      "Couldn't parse conditional expression:\n",
      "error: <user expression 1>:1:1: use of undeclared identifier 'nosuch'\n",
      '    1 | nosuch > 2\n',
    ])
      lldb.tell('output', { category: 'important', output });
    expect(await debug.waitStop(1_000)).toMatchObject({
      why: 'breakpoint',
      what: "breakpoint Cart.swift:31, as its condition could not be evaluated: use of undeclared identifier 'nosuch'",
    });
    await debug.go();
    lldb.stop(HIT);
    expect(await debug.waitStop(1_000)).toMatchObject({ what: 'breakpoint Cart.swift:31' });
  });

  it('is taken away by its words, and all of them by none', async () => {
    const { lldb, debug } = await attached();
    await debug.breakAt({ at: 'Cart.swift:31' });
    await debug.breakAt({ at: 'total' });
    await debug.clear('total');
    expect(debug.breakpoints.map((b) => b.at)).toEqual(['Cart.swift:31']);
    await expect(debug.clear('total')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await debug.clear();
    expect(lldb.last('setBreakpoints')).toMatchObject({ breakpoints: [] });
    expect(debug.breakpoints).toEqual([]);
  });
});

it('says why an attach may have taken too long, where its device knows', async () => {
  const lldb = new FakeDebugger();
  lldb.answers.attach = () => {
    throw new DeviceError('TIMEOUT', 'the debugger did not answer attach in 90000 ms');
  };
  await expect(
    Debugger.attach({ ...fakeTarget(lldb), late: 'install a newer Xcode' }),
  ).rejects.toMatchObject({ code: 'TIMEOUT', hint: 'install a newer Xcode' });
});

describe('a throw and a fatal error', () => {
  const THROW = { reason: 'exception', description: 'Swift Throw' };

  it('goes on by itself from a throw of the system’s own, which handles it', async () => {
    const { lldb, debug } = await attached();
    await debug.breakAt({ at: 'throw' });
    expect(lldb.last('setExceptionBreakpoints')).toEqual({
      filters: ['swift_throw', 'objc_throw'],
    });
    lldb.stop(THROW, [
      libFrame('swift_willThrow', 'swift'),
      libFrame('decode'),
      ownFrameAt('load()', 'A.swift', 4),
    ]);
    await expect.poll(() => lldb.running).toBe(true);
    expect(debug.stop).toBeUndefined();
    lldb.stop(THROW, [libFrame('swift_willThrow', 'swift'), ownFrameAt('load()', 'A.swift', 4)]);
    expect(await debug.waitStop(1_000)).toMatchObject({ why: 'throw', what: 'Swift Throw' });
    expect(lldb.running).toBe(false);
  });

  it('says what an exception said', async () => {
    const { lldb, debug } = await attached();
    lldb.answers.exceptionInfo = () => ({
      exceptionId: 'objc_throw',
      details: { message: '(NSException *) exception = 0x0000000105705ef0 "bad thing"\n' },
    });
    lldb.stop({ reason: 'exception', description: 'Objective-C Throw' }, [
      libFrame('objc_exception_throw'),
      libFrame('-[NSException raise]'),
      ownFrameAt('pay()', 'Pay.swift', 7),
    ]);
    expect(await debug.waitStop(1_000)).toMatchObject({
      what: 'Objective-C Throw',
      said: '"bad thing"',
    });
  });

  it.each([
    ['breakpoint', 'Fatal error: Index out of range', 'Fatal error', 'Index out of range'],
    ['exception', 'EXC_BAD_ACCESS (code=1, address=0x0)', 'EXC_BAD_ACCESS (code=1, address=0x0)'],
  ])(
    'stops at a crash with no breakpoint set, and lets go to go on (%s)',
    async (reason, description, what, said?: string) => {
      const { lldb, debug } = await attached();
      lldb.stop({ reason, description });
      expect(await debug.waitStop(1_000)).toMatchObject({
        why: 'fatal',
        what,
        ...(said && { said }),
      });
      // the app would stop at the same instruction for ever: only without its debugger does it crash as it would have
      expect(await debug.go()).toMatchObject({ letGo: true });
      expect(lldb.closed).toBe(1);
      expect(lldb.commands).not.toContain('next');
    },
  );
});

describe('at a stop', () => {
  it('reads a frame’s arguments and variables as the source has them', async () => {
    const { lldb, debug } = await stopped();
    lldb.variables = [
      { name: 'note', type: 'String?', value: 'some "tea"', variablesReference: 0 },
      { name: 'n', type: 'Int', value: '3', variablesReference: 0 },
    ];
    expect(await debug.look()).toEqual({
      frame: expect.objectContaining({ index: 0, name: 'total(_:)' }) as unknown,
      variables: [
        { name: 'note', type: 'String?', value: '"tea"' },
        { name: 'n', type: 'Int', value: '3' },
      ],
    });
    await expect(debug.look(9)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('evaluates in the app alone, never as a command of the debugger’s', async () => {
    const { lldb, debug } = await stopped();
    lldb.answers.evaluate = () => ({ result: '3 3', type: 'Int?', variablesReference: 0 });
    expect(await debug.evaluate('limit')).toEqual({ type: 'Int?', value: '3' });
    // in lldb-dap's `repl` context `platform shell` ran a command on this Mac
    expect(lldb.last('evaluate')).toEqual({ expression: 'limit', frameId: 1, context: 'watch' });
    lldb.answers.evaluate = () => {
      throw new Error("error: <EXPR>:6:1: cannot find 'nosuch' in scope\nnosuch\n^~~~~~\n");
    };
    await expect(debug.evaluate('nosuch')).rejects.toThrow("cannot find 'nosuch' in scope");
  });

  it('steps, and is at the next line', async () => {
    const { lldb, debug } = await stopped();
    for (const [how, command] of [
      ['over', 'next'],
      ['into', 'stepIn'],
      ['out', 'stepOut'],
    ] as const) {
      expect(await debug.step(how)).toMatchObject({ why: 'step' });
      expect(lldb.last(command)).toEqual({ threadId: 1 });
    }
  });

  it('says that a step has not ended yet, as over a call that waits', async () => {
    const { lldb, debug } = await stopped({ stepMs: 30 });
    lldb.answers.next = () => undefined;
    expect(await debug.step('over')).toBeUndefined();
    expect(debug.stop).toBeUndefined();
  });

  it('goes on', async () => {
    const { lldb, debug } = await stopped();
    expect(await debug.go()).toMatchObject({ letGo: false });
    expect(lldb.running).toBe(true);
    expect(debug.stop).toBeUndefined();
  });

  it('has nothing to look at, evaluate or step where the app runs', async () => {
    const { debug } = await attached();
    for (const ask of [debug.look(), debug.evaluate('x'), debug.step('over'), debug.go()])
      await expect(ask).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});

describe('letting go', () => {
  it('takes the breakpoints away and lets the app run, then ends the debugger', async () => {
    const { lldb, debug } = await stopped();
    await debug.detach();
    // the order matters: a detach from a stopped app left it stopped 7 times in 12
    expect(lldb.commands.slice(-3)).toEqual(['setBreakpoints', 'continue', 'disconnect']);
    expect(lldb.closed).toBe(1);
    expect(debug.over).toBe('let go');
    await debug.detach();
    expect(lldb.closed).toBe(1);
  });

  it('ends a debugger that does not answer, so that the app is not held', async () => {
    const { lldb, debug } = await stopped({ answerMs: 30 });
    lldb.answers.evaluate = () => new Promise(() => undefined);
    lldb.answers.continue = () => new Promise(() => undefined);
    await expect(debug.evaluate('hang()')).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(lldb.closed).toBe(1);
    expect(debug.over).toMatch(/did not answer/);
  });

  it('ends one that says it paused the app and tells of no stop', async () => {
    const { lldb, debug } = await attached({ answerMs: 30 });
    await debug.breakAt({ at: 'total' });
    lldb.answers.pause = () => undefined;
    await expect(debug.stacks()).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(debug.over).toMatch(/did not answer pause/);
    expect(lldb.closed).toBe(1);
  }, 2_000);

  it('ends one that attached and tells of no stop', async () => {
    const lldb = new FakeDebugger();
    lldb.answers.attach = () => undefined;
    const attaching = Debugger.attach(fakeTarget(lldb), { answerMs: 30 });
    await expect(attaching).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(lldb.closed).toBe(1);
  }, 2_000);

  it('lets go of a debugger that stops answering as it is let go', async () => {
    const { lldb, debug } = await stopped({ answerMs: 30 });
    lldb.answers.continue = () => new Promise(() => undefined);
    await debug.detach();
    expect(lldb.closed).toBe(1);
  }, 5_000);

  it('lets a stop nobody looks at go after its time, and says so', async () => {
    const { lldb, debug } = await stopped({ holdMs: 60 });
    await expect.poll(() => debug.over).toMatch(/nobody asked/);
    expect(lldb.closed).toBe(1);
  });

  it.each([
    ['next', (d: Debugger) => d.step('over')],
    ['continue', (d: Debugger) => d.go()],
  ])(
    'still stands where its debugger refused %s, and as long as a stop may',
    async (command, on) => {
      const { lldb, debug } = await stopped({ holdMs: 60 });
      const { answers } = lldb;
      lldb.answers = { [command]: () => Promise.reject(new Error('no such thread')) };
      await expect(on(debug)).rejects.toThrow('no such thread');
      lldb.answers = answers;
      expect(debug.stop).toMatchObject({ why: 'breakpoint' });
      await new Promise((r) => setTimeout(r, 150));
      expect(debug.over).toContain('nobody asked about the stop');
      expect(lldb.running).toBe(true);
    },
  );

  it('keeps its breakpoints on an app that was let run on, however long that runs', async () => {
    const { lldb, debug } = await stopped({ holdMs: 60 });
    await debug.go();
    await new Promise((r) => setTimeout(r, 150));
    expect(debug.over).toBeUndefined();
    lldb.stop(HIT);
    expect(await debug.waitStop(1_000)).toMatchObject({ why: 'breakpoint' });
  });

  it('finds the line of a call that never returns, as a crash is, by the instructions before it', async () => {
    const { lldb, debug } = await attached();
    // Xcode 27.2's lldb-dap: the address after a call to a `Never` has no line, so the frame has its instruction's number
    const bare = (name: string, line: number, at: string) => ({
      ...ownFrameAt(name, 'x', line),
      instructionPointerReference: at,
      source: { path: `/A.app/Fixture.debug.dylib\`${name}` },
    });
    lldb.answers.disassemble = (args) => {
      const { memoryReference } = args as { memoryReference: string };
      return {
        instructions:
          memoryReference === '0x105067B94'
            ? [
                { address: '0x1', instruction: 'sub' },
                {
                  address: '0x2',
                  instruction: 'mov',
                  line: 39,
                  location: { path: '/s/List.swift' },
                },
                {
                  address: '0x3',
                  instruction: 'mov',
                  line: 40,
                  location: { path: '/s/List.swift' },
                },
                { address: '0x4', instruction: 'bl' },
              ]
            : [{ address: '0x5', instruction: 'bl' }],
      };
    };
    lldb.stop({ reason: 'breakpoint', description: 'Fatal error: fixture crash' }, [
      libFrame('_swift_runtime_on_report'),
      bare('fixtureCrash(_:)', 36, '0x105067B94'),
      bare('main', 4, '0x1050C3874'),
    ]);
    const stop = await debug.waitStop(1_000);
    expect(stop?.frames[1]).toMatchObject({ file: '/s/List.swift', line: 40 });
    // the function's own instructions alone: before its first is another function
    expect(lldb.asked.filter((a) => a.command === 'disassemble').map((a) => a.args)).toEqual([
      { memoryReference: '0x105067B94', instructionOffset: -35, instructionCount: 35 },
      { memoryReference: '0x1050C3874', instructionOffset: -3, instructionCount: 3 },
    ]);
    // what the compiler made has no line of a source
    expect(stop?.frames[2]).not.toHaveProperty('line');
  });

  it('tells a debugger that died from an app that ended', async () => {
    const { lldb, debug } = await attached();
    lldb.die();
    await expect.poll(() => debug.over).toBe('the debugger ended by itself');
    await expect(debug.stacks()).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('says that the app ended', async () => {
    const { lldb, debug } = await stopped();
    lldb.exit();
    await expect.poll(() => debug.over).toBe('the app ended');
    await expect(debug.stacks()).rejects.toMatchObject({ code: 'APP_NOT_RUNNING' });
  });

  it('ends a debugger that could not attach', async () => {
    const lldb = new FakeDebugger();
    lldb.answers.attach = () => {
      throw new Error('tried to attach to process already being debugged');
    };
    await expect(Debugger.attach(fakeTarget(lldb))).rejects.toMatchObject({
      message: expect.stringContaining('another debugger') as string,
      hint: expect.stringContaining('Xcode') as string,
    });
    expect(lldb.closed).toBe(1);
  });
});
