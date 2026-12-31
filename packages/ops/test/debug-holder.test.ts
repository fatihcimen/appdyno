import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { FakeDebugger, fakeTarget, libFrame, ownFrameAt } from '@appdyno/testing/fake-debugger.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { debugged } from '../src/debug/held.js';
import { holdDebugger } from '../src/debug/holder.js';
import { connect } from './driving/shared.js';

const APP = 'dev.app';
const HIT = { reason: 'breakpoint', description: 'breakpoint 1.1', hitBreakpointIds: [1] };
const STACK = [ownFrameAt('total(_:)', 'Cart.swift', 31), libFrame('__CFRunLoopRun')];

/** Commands on one device, each a context of its own as each is a process of its own, and what holds their debugger. */
function commandLine(o: { idleMs?: number } = {}) {
  const lldb = new FakeDebugger();
  lldb.variables = [{ name: 'n', type: 'Int', value: '3', variablesReference: 0 }];
  const device = Object.assign(new FakeDevice(), {
    virtual: true,
    debug: { open: (app: string) => Promise.resolve({ ...fakeTarget(lldb), app }) },
  });
  const held: Awaited<ReturnType<typeof holdDebugger>>[] = [];
  const asked: string[] = [];
  const command = async (name: Parameters<Call>[0], args: Parameters<Call>[1]) => {
    const { call } = await connect(device, {
      policy: { asks: 'person' },
      answer: (q) => (asked.push(q), 'accept'),
      defaults: {
        holdDebugger: async (_, app) => {
          held.push(await holdDebugger(device, app, o));
        },
      },
    });
    return call(name, args);
  };
  return { command, lldb, device, held, asked };
}
type Call = Awaited<ReturnType<typeof connect>>['call'];

let lines: ReturnType<typeof commandLine>[] = [];
const open = (o?: Parameters<typeof commandLine>[0]) => {
  const line = commandLine(o);
  lines.push(line);
  return line;
};

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-held-')));
});
afterEach(async () => {
  for (const { held } of lines) for (const h of held) await h.letGo();
  lines = [];
  vi.unstubAllEnvs();
});

const socketOf = (serial: string) => must(debugged.read(serial)?.socket, 'the socket');

describe('a debugger of the command line', () => {
  it('is there for the next command: one sets a breakpoint, one taps into it, one goes on, one lets go', async () => {
    const { command, lldb, device, held } = open();
    const set = await command('debug_app', { action: 'break', at: 'Cart.swift:31' });
    expect(set.done).toBe(`${APP}: stops at Cart.swift:31`);
    expect(held).toHaveLength(1);

    const act = device.act.bind(device);
    device.act = async (...args) => {
      const r = await act(...args);
      lldb.stop(HIT, STACK);
      return r;
    };
    const tap = await command('tap_screen', { selector: { text: 'Form' } });
    expect(tap.text).toContain(`${APP} is stopped at breakpoint Cart.swift:31`);
    expect(tap.text).toContain('#0 total(_:) Cart.swift:31');
    expect(tap.text).toContain('n: Int = 3');

    const read = await command('read_screen', {});
    expect(read.data).toMatchObject({ code: 'APP_STOPPED' });
    // any command can let it run on, so the hint sends nobody to another process
    expect(read.text).toContain('debug_app continue lets it run on');

    expect((await command('debug_app', { action: 'variables' })).text).toContain('n: Int = 3');
    expect((await command('debug_app', { action: 'continue' })).done).toBe(`${APP} runs on`);
    const folder = dirname(socketOf(device.serial));
    expect((await command('debug_app', { action: 'detach' })).done).toBe(
      `the debugger let ${APP} go: it runs on`,
    );
    await must(held[0], 'the holder').ended;
    expect(held).toHaveLength(1);
    expect(existsSync(folder)).toBe(false);
    expect(debugged.read(device.serial)).toBeUndefined();
    expect(lldb.closed).toBe(1);
  });

  it('is not needed for the stacks alone, which let the app go themselves', async () => {
    const { command, held, lldb } = open();
    expect((await command('debug_app', { action: 'stacks' })).error).toBe(false);
    expect(held).toEqual([]);
    expect(lldb.closed).toBe(1);
  });

  it('refuses in its own words, over the socket as beside it', async () => {
    const { command, lldb } = open();
    await command('debug_app', { action: 'break', at: 'total' });
    const none = await command('debug_app', { action: 'variables' });
    expect(none.data).toMatchObject({
      code: 'INVALID_ARGUMENT',
      hint: 'set one, and drive the app to it',
    });
    lldb.answers.setFunctionBreakpoints = () => ({ breakpoints: [{ id: 9, verified: false }] });
    const missed = await command('debug_app', { action: 'break', at: 'nowhere' });
    expect(missed.data).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('asks the person once for its expressions, whichever command evaluates', async () => {
    const { command, lldb, asked } = open();
    await command('debug_app', { action: 'break', at: 'total' });
    lldb.stop(HIT, STACK);
    lldb.answers.evaluate = () => ({ result: '4', type: 'Int', variablesReference: 0 });
    for (const expression of ['n + 1', 'n + 1'])
      expect((await command('debug_app', { action: 'evaluate', expression })).done).toBe(
        'n + 1: Int = 4',
      );
    expect(asked).toHaveLength(1);
  });

  it('says to the next command that the app ended, once', async () => {
    const { command, lldb, held } = open();
    await command('debug_app', { action: 'break', at: 'total' });
    lldb.exit();
    await must(held[0], 'the holder').ended;
    const next = await command('debug_app', { action: 'wait', seconds: 1 });
    expect(next.data).toMatchObject({ code: 'APP_NOT_RUNNING' });
    expect((await command('read_screen', {})).text).not.toContain('debugged');
  });

  it('lets the app go when nobody has asked for its time', async () => {
    const { command, lldb, held, device } = open({ idleMs: 50 });
    await command('debug_app', { action: 'break', at: 'total' });
    await must(held[0], 'the holder').ended;
    expect(lldb.closed).toBe(1);
    expect(debugged.read(device.serial)).toBeUndefined();
  });

  it('says that its process has gone, where only its record is left', async () => {
    const { command, device } = open();
    await command('debug_app', { action: 'break', at: 'total' });
    debugged.update(device.serial, (now) => now && { ...now, socket: '/nowhere/s' });
    const r = await command('debug_app', { action: 'variables' });
    expect(r.data).toMatchObject({ code: 'CANCELLED' });
    expect(r.text).toContain('the process that held the debugger has ended');
  });
});

describe('a server that may touch another app alone', () => {
  const OTHER = 'dev.other';
  /** The command line's app at its breakpoint or on its way to it, and a server beside it with an allowlist. */
  async function beside() {
    const line = open();
    await line.command('debug_app', { action: 'break', at: 'Cart.swift:31' });
    const { call } = await connect(line.device, {
      policy: { apps: [OTHER] },
      defaults: { app: OTHER },
    });
    return { ...line, call };
  }
  const shown = /Cart|total|n: Int/;

  it('is told neither the stop nor the values of the one it may not, under its call or at the next', async () => {
    const { call, device, lldb } = await beside();
    const launch = device.launch.bind(device);
    device.launch = async (app) => {
      await launch(app);
      lldb.stop(HIT, STACK);
      await expect.poll(() => debugged.read(device.serial)?.stop).toBeTruthy();
    };
    const under = await call('launch_app', { app: OTHER });
    expect(under.text + JSON.stringify(under.data)).not.toMatch(shown);
    const next = await call('read_screen');
    expect(next.data).toMatchObject({ code: 'APP_STOPPED' });
    expect(next.text).toContain(`${APP}, which is not an allowed app`);
    expect(next.text + JSON.stringify(next.data)).not.toMatch(shown);
    expect(next.text).not.toContain('debug_app');
  });

  it.each([
    { action: 'detach' },
    { action: 'detach', app: OTHER },
    { action: 'break', at: 'main', app: OTHER },
  ])('takes no debugger off that one: %j', async (args) => {
    const { call, lldb, device } = await beside();
    const r = await call('debug_app', args);
    expect(r.error).toBe(true);
    expect(lldb.closed).toBe(0);
    expect(debugged.read(device.serial)?.app).toBe(APP);
  });

  it('leaves its end for the command line to be told', async () => {
    const { call, command, lldb, held } = await beside();
    lldb.exit();
    await must(held[0], 'the holder').ended;
    expect((await call('launch_app', { app: OTHER })).text).not.toContain('no longer debugged');
    const told = await command('debug_app', { action: 'wait', seconds: 1 });
    expect(told.data).toMatchObject({ code: 'APP_NOT_RUNNING' });
  });
});
