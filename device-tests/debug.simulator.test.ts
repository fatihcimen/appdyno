import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterEach, assert, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import {
  endSession,
  keepSimulatorCrashReports,
  opsOn,
  shownRef,
  SUITE_POLICY,
  toolCaller,
  type Answer,
} from './helpers.js';
import { installedXcodes, xcodeEnv, xcodeTool } from '../packages/driver-apple/src/xcode-env.js';
import { adapterOf, IosSimulatorDevice, pause, simulatorProvider } from './workspace.js';

/**
 * A debugger on the fixture app of a simulator (APPDYNO_IOS_UDID, the fixture installed there from a Debug build): what
 * an agent asks of it, and the app running after each way out of it. The command line and the server that is killed are
 * the built ones. Each time is printed, as a debugger that takes long is one nobody asks.
 */
const udid = process.env.APPDYNO_IOS_UDID ?? '';
const APP = 'dev.appdyno.fixture';
const MAIN = fileURLToPath(new URL('../packages/appdyno/dist/main.js', import.meta.url));

const ps = (...args: string[]) => {
  try {
    return execFileSync('ps', args, { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};
/** The fixture's process on this simulator: one app is one process of this Mac. */
const appPid = () => {
  const line = ps('-axo', 'pid=,command=')
    .split('\n')
    .find((l) => l.includes(`/${udid}/`) && l.endsWith('/Fixture.app/Fixture'));
  return line ? Number(line.trim().split(' ')[0]) : undefined;
};
/** `S` or `R`: it runs. `T`: it stands still. `X` beside it: a debugger is on it. */
const state = () => {
  const pid = appPid();
  return pid === undefined ? 'gone' : ps('-o', 'stat=', '-p', String(pid));
};
/** The app runs, with no debugger on it. */
const free = () => expect.poll(state, { timeout: 5_000 }).toMatch(/^[SR][^X]*$/);

/** The processes under this one, by their commands. */
const under = (pid: number): { pid: number; command: string }[] => {
  const all = ps('-axo', 'pid=,ppid=,command=')
    .split('\n')
    .flatMap((l) => {
      const [, own, parent, command] = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l) ?? [];
      return own && parent && command
        ? [{ pid: Number(own), parent: Number(parent), command }]
        : [];
    });
  const below = (of: number): typeof all =>
    all.filter((p) => p.parent === of).flatMap((p) => [p, ...below(p.pid)]);
  return below(pid);
};
const debuggersUnder = (pid: number) =>
  under(pid).filter((p) => /lldb-dap|debugserver/.test(p.command));

const timed = async <T>(what: string, work: () => Promise<T>) => {
  const at = Date.now();
  const got = await work();
  console.log(`${what}: ${Date.now() - at} ms`);
  return got;
};
const said = (r: Answer) => {
  expect(r.error, r.text).toBe(false);
  return r.text;
};

/** How often the stall screen's buttons were tapped, as it says. */
const taps = (screen: string) => Number(/Taps: (\d+)/.exec(screen)?.[1]);

describe.skipIf(!udid)("a debugger on a simulator's app", () => {
  const { ctx, call } = opsOn(simulatorProvider(), udid, APP, undefined, {
    ...SUITE_POLICY,
    // an expression in a simulator's app runs on this Mac
    allowBuild: true,
  });
  const debug = (action: string, args: Record<string, unknown> = {}) =>
    timed(`debug_app ${action}`, () => call('debug_app', { action, ...args }));
  /** The screen that keeps the main thread busy for as long as `ms` says, its button found. */
  const stall = async (ms: number) => {
    said(await call('open_link', { url: `appdyno-fixture://cost/stall/${ms}`, read: 'none' }));
    said(await call('open_link', { url: 'appdyno-fixture://open/stall' }));
    return shownRef((await call('read_screen')).text, 'Light');
  };

  beforeAll(async () => {
    keepSimulatorCrashReports();
    said(await call('launch_app', { app: APP }));
    return async () => {
      await call('open_link', { url: 'appdyno-fixture://cost/stall/0', read: 'none' });
      await endSession(ctx);
      await new IosSimulatorDevice(udid).stopAgent();
    };
  }, 300_000);
  afterEach(async () => {
    await call('debug_app', { action: 'detach' });
  });

  it('says where a running app is, and lets it run on', async () => {
    const r = await debug('stacks');
    expect(said(r)).toContain('the main thread waits for input: it is not held');
    expect(r.text).toContain('main\n#0 ');
    await free();
    expect((await call('read_screen')).error).toBe(false);
  }, 120_000);

  it('says which call holds the main thread of an app that hangs', async () => {
    const light = await stall(15_000);
    // the tap answers only once the hang is over
    const tap = call('tap_screen', { ref: light, read: 'none' });
    await pause(1_500);
    const r = await debug('stacks');
    expect(said(r)).toMatch(/the main thread is in knownCost\(\) StallScreen\.swift:\d+/);
    expect(r.text).toContain('it was there all of the 1 s looked at: it is held');
    await tap;
    await free();
  }, 180_000);

  it('stops at a line under a tap, whose answer has the stack and the values, and steps on', async () => {
    const light = await stall(7);
    const before = taps((await call('read_screen')).text);
    expect(said(await debug('break', { at: 'StallScreen.swift:9' }))).toContain(
      'stops at StallScreen.swift:9',
    );
    // read beside a debugger that is on it, the app running
    expect(said(await debug('stacks'))).toContain('the main thread waits for input');
    const tap = await timed('the tap into it', () => call('tap_screen', { ref: light }));
    expect(said(tap)).toContain(`${APP} is stopped at breakpoint StallScreen.swift:9`);
    expect(tap.text).toContain('knownCost() StallScreen.swift:9');
    expect(tap.text).toContain('ms: Double = 7');

    // what would touch or read it is refused at once, in words that say why and how to go on
    for (const [tool, args] of [
      ['tap_screen', { ref: light }],
      ['read_screen', {}],
    ] as const) {
      const at = Date.now();
      const r = await call(tool, args);
      expect(Date.now() - at).toBeLessThan(1_000);
      expect(r.data).toMatchObject({ code: 'APP_STOPPED' });
      expect(r.text).toContain('stopped at breakpoint StallScreen.swift:9');
      expect(r.text).toContain('debug_app continue lets it run on');
    }

    // of an app that stands still they are its debugger's to read
    expect(said(await debug('stacks'))).toContain('knownCost() StallScreen.swift:9');
    expect(said(await debug('evaluate', { expression: 'ms * 2' }))).toContain('= 14');
    expect(said(await debug('over'))).toContain('StallScreen.swift:');
    said(await debug('clear'));
    said(await debug('continue'));
    // the app took the tap it stopped under, once
    expect(taps(said(await call('read_screen')))).toBe(before + 1);
    said(await debug('detach'));
    await free();
    said(await call('tap_screen', { ref: light }));
    expect(taps(said(await call('read_screen')))).toBe(before + 2);
  }, 180_000);

  it("reaches this Mac's files by an expression, which --allow-build alone allows ahead", async () => {
    const light = await stall(7);
    said(await debug('break', { at: 'StallScreen.swift:9' }));
    expect(said(await call('tap_screen', { ref: light }))).toContain('is stopped at');
    // this test's own folder, outside the app's container
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-debug-'));
    writeFileSync(join(dir, 'mine.txt'), 'a line of this test');
    const read = `try! String(contentsOfFile: "${join(dir, 'mine.txt')}")`;
    expect(said(await debug('evaluate', { expression: read }))).toContain('a line of this test');
    const wrote = join(dir, 'wrote.txt');
    const write = `try! "by the app".write(toFile: "${wrote}", atomically: true, encoding: .utf8)`;
    said(await debug('evaluate', { expression: write }));
    expect(readFileSync(wrote, 'utf8')).toBe('by the app');
  }, 180_000);

  it('says that a breakpoint stopped where its condition is no expression', async () => {
    const light = await stall(7);
    said(await debug('break', { at: 'StallScreen.swift:9', when: 'nosuch > 2' }));
    const tap = said(await call('tap_screen', { ref: light }));
    console.log(tap.split('\n').slice(0, 4).join('\n'));
    expect(tap).toContain('as its condition could not be evaluated');
  }, 180_000);

  it('stops the steps of run_steps and of a flow where the app stops, and lets go after', async () => {
    const light = await stall(7);
    said(await debug('break', { at: 'StallScreen.swift:9' }));
    const steps = [
      { tool: 'tap_screen', ref: light },
      { tool: 'tap_screen', ref: light },
    ];
    const ran = await timed('run_steps into it', () => call('run_steps', { steps }));
    console.log(ran.text);
    expect(ran.text).toContain('is stopped at breakpoint StallScreen.swift:9');
    said(await debug('continue'));

    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-debug-')), 'light.flow');
    writeFileSync(file, `app ${APP}\n\ntap text="Light"\ntap text="Light"\n`);
    const flow = await timed('a flow into it', () => call('run_flow', { action: 'run', file }));
    console.log(flow.text);
    expect(flow.text).toContain('is stopped at breakpoint StallScreen.swift:9');
    said(await debug('detach'));
    await free();
    expect((await call('run_flow', { action: 'run', file })).text).not.toContain('APP_STOPPED');
  }, 240_000);

  it('is installed anew while it stands still, and runs after', async () => {
    const light = await stall(7);
    said(await debug('break', { at: 'StallScreen.swift:9' }));
    expect(said(await call('tap_screen', { ref: light }))).toContain('is stopped at');
    // the very app that is there, from a copy
    const there = execFileSync('xcrun', ['simctl', 'get_app_container', udid, APP], {
      encoding: 'utf8',
      env: xcodeEnv(),
    }).trim();
    const path = join(mkdtempSync(join(tmpdir(), 'appdyno-debug-')), 'Fixture.app');
    cpSync(there, path, { recursive: true });
    const install = await timed('an install over it', () =>
      call('manage_app', { action: 'install', path }),
    );
    console.log(install.text);
    said(install);
    const next = await debug('variables');
    console.log(next.text);
    expect(next.error).toBe(true);
    said(await call('launch_app', { app: APP }));
    await free();
  }, 240_000);

  it('catches a crash at its line, and lets it happen', async () => {
    // on another line: a crash needs no breakpoint of its own
    said(await debug('break', { at: 'StallScreen.swift:9' }));
    const crash = await timed('the link into the crash', () =>
      call('open_link', { url: 'appdyno-fixture://open/crash' }),
    );
    const r = crash.text.includes('is stopped at')
      ? crash
      : await call('tap_screen', { ref: shownRef(said(crash), 'Crash') });
    expect(said(r)).toContain('Fatal error: fixture crash');
    expect(r.text).toContain('fixtureCrash(_:) ListScreen.swift:40');
    expect(r.text).toContain('why: String = "fixture crash"');
    expect(said(await debug('continue'))).toContain('goes on to its crash');
    await expect.poll(state, { timeout: 10_000 }).toBe('gone');
    said(await call('launch_app', { app: APP }));
    await free();
  }, 180_000);

  it('holds a debugger for the command line, from one command to the next', async () => {
    const appdyno = (...args: string[]) =>
      timed(`appdyno ${args.slice(0, 3).join(' ')}`, () => run([...args, '--device', udid]));
    const light = await stall(7);
    const set = await appdyno('debug', 'break', 'StallScreen.swift:9', '--app', APP);
    expect(set, set.said).toMatchObject({ code: 0 });
    const tap = await appdyno('tap-screen', '--ref', light);
    expect(tap.said).toContain('ms: Double = 7');
    const read = await appdyno('read-screen');
    expect(read.code).toBe(1);
    expect(read.said).toContain('APP_STOPPED');
    expect((await appdyno('debug', 'continue')).said).toContain('runs on');
    expect((await appdyno('debug', 'detach')).said).toContain('it runs on');
    await free();
  }, 240_000);

  it.each(['with a breakpoint set', 'stopped at it'])(
    'leaves the app running and no debugger behind when its server is killed, %s',
    async (when) => {
      const light = await stall(7);
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [MAIN, 'mcp', '--device', udid, '--app', APP, '--share'],
        stderr: 'ignore',
      });
      const client = new Client({ name: 'debug-test', version: '0' });
      // of a test that failed before its kill, too
      onTestFinished(() => client.close());
      await client.connect(transport);
      const ask = toolCaller(() => client);
      const set = await ask('debug_app', { action: 'break', at: 'StallScreen.swift:9' });
      expect(set.error, set.text).toBe(false);
      const server = transport.pid;
      assert(server);
      if (when === 'stopped at it') {
        const tap = await ask('tap_screen', { ref: light });
        expect(tap.text).toContain('is stopped at breakpoint');
        expect(state()).toMatch(/[TX]/);
      }
      const left = debuggersUnder(server);
      expect(left.length).toBeGreaterThan(0);
      const at = Date.now();
      process.kill(server, 'SIGKILL');
      await expect
        .poll(() => left.filter((p) => ps('-o', 'pid=', '-p', String(p.pid))), { timeout: 30_000 })
        .toEqual([]);
      await free();
      console.log(`killed ${when}: the app free, no debugger left after ${Date.now() - at} ms`);
      // its breakpoint is gone from the app's code too: the line is met with nobody to stop at it
      said(await call('tap_screen', { ref: light }));
      await free();
    },
    240_000,
  );
});

const TICK = `#include <unistd.h>
static int step(int n) { return n + 1; }
int main(void) { int n = 0; for (int i = 0; i < 600; i++) { n = step(n); usleep(100000); } return n == 0; }
`;

/**
 * lldb-dap takes lldb's own commands in an expression, by a backtick before it or by itself, where its context is `repl`:
 * one of them opens a shell on this Mac.
 * https://github.com/llvm/llvm-project/blob/main/lldb/tools/lldb-dap/README.md
 */
describe.skipIf(!udid).each(installedXcodes())('the debugger of Xcode $version', ({ dir }) => {
  it("takes no command of lldb's own in an expression or a condition", async () => {
    const folder = mkdtempSync(join(tmpdir(), 'appdyno-debug-'));
    const [source, program, ran] = ['tick.c', 'tick', 'ran'].map((f) => join(folder, f));
    assert(source && program && ran);
    writeFileSync(source, TICK);
    const env = { ...xcodeEnv(), DEVELOPER_DIR: dir };
    execFileSync('xcrun', ['clang', '-g', '-O0', '-o', program, source], { env });
    const child = spawn(...xcodeTool('lldb-dap', [], env), {
      env,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const lldb = adapterOf(child);
    onTestFinished(() => lldb.close());
    const next = (event: string) =>
      new Promise<void>((heard) => {
        const off = lldb.listen((e) => {
          if (e.event !== event) return;
          off();
          heard();
        });
      });
    const functions = (condition?: string) =>
      lldb.request('setFunctionBreakpoints', { breakpoints: [{ name: 'step', condition }] });
    await lldb.request('initialize', { clientID: 'a', adapterID: 'a', pathFormat: 'path' }, 60_000);
    const [ready, first] = [next('initialized'), next('stopped')];
    const launched = lldb.request('launch', { program }, 60_000);
    await Promise.race([ready, launched]);
    await functions();
    await lldb.request('configurationDone');
    await launched;
    await first;
    const { threads } = (await lldb.request('threads')) as { threads: { id: number }[] };
    const threadId = threads[0]?.id;
    const frame = async () =>
      (
        (await lldb.request('stackTrace', { threadId, levels: 1 })) as {
          stackFrames: { id: number }[];
        }
      ).stackFrames[0]?.id;
    const command = `platform shell touch ${ran}`;
    for (const expression of [`\`${command}`, `\`${command}\``, command, '`version', 'version']) {
      const watch = { expression, frameId: await frame(), context: 'watch' };
      await expect(lldb.request('evaluate', watch, 20_000), expression).rejects.toThrow('error');
    }
    for (const condition of [`\`${command}`, `\`${command}\``, command]) {
      await functions(condition);
      const met = next('stopped');
      await lldb.request('continue', { threadId });
      await met;
    }
    expect(existsSync(ran)).toBe(false);
    // that it is a command, and would have run
    const repl = { expression: command, frameId: await frame(), context: 'repl' };
    await lldb.request('evaluate', repl, 20_000);
    expect(existsSync(ran)).toBe(true);
    await lldb.request('disconnect', { terminateDebuggee: true });
    rmSync(folder, { recursive: true });
  }, 180_000);
});

/** A command of the built tool, to its end: what it said, and its exit code. */
const run = (args: string[]) =>
  new Promise<{ code: number | null; said: string }>((done) => {
    const p = spawn(process.execPath, [MAIN, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    for (const out of [p.stdout, p.stderr]) out.on('data', (d) => (text += String(d)));
    p.on('close', (code) => done({ code, said: text }));
  });
