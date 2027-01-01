import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  inCall,
  must,
  onMac,
  pause,
  startOf,
  thisOwner,
  type MirrorStatus,
  type Startable,
  type VirtualDevices,
} from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { opCaller } from '@appdyno/testing/calls.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POLICY, opsFor, ServerContext } from '../src/index.js';
import {
  handBack,
  notesOf,
  takenOver,
  takeOver,
  tellAgent,
  untellAgent,
} from '../src/mirror/takeover.js';
import { writeMirrorFile } from '../src/mirror-state.js';
import { STALE_HINT } from '../src/tool.js';
import { connect as connectTo } from './driving/shared.js';
import { connect } from './tools/shared.js';

/** Another process that runs: the one that started this one, in place of the Mac app's. */
const APP = { ...thisOwner('window'), pid: process.ppid, started: startOf(process.ppid) };
/** One that has gone. */
const GONE = { ...APP, started: 'Thu Jan  1 00:00:00 1970', startedUtc: '' };

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-taken-')));
});

const acts = (device: FakeDevice) => device.calls.filter((c) => c.name === 'act').length;

describe('a device a person took over in its window', () => {
  it.runIf(onMac())(
    'keeps its window: an agent that closes it would have the device back',
    async () => {
      const t = await connect();
      const { serial } = t.device;
      const window = spawn('sleep', ['60'], { stdio: 'ignore' });
      try {
        const pid = must(window.pid, 'the window');
        const status = { state: 'live' } as MirrorStatus;
        writeMirrorFile({
          pid,
          started: must(startOf(pid), 'its start'),
          session: 's',
          serial,
          status,
        });
        takeOver(serial, APP);
        const kept = await t.textOf('show_mirror', { action: 'close' });
        expect(kept.error).toBe(true);
        expect(kept.text).toContain('a person has the device in this window: it stays open');
        expect(window.signalCode).toBeNull();
        handBack(serial);
        expect((await t.textOf('show_mirror', { action: 'close' })).text).toContain('closed');
        expect(window.signalCode).toBe('SIGTERM');
      } finally {
        window.kill();
      }
    },
  );

  it(
    'reads go on, and a touch waits, then does nothing once the device is handed back',
    fakeTimed(async () => {
      const t = await connect();
      const { serial } = t.device;
      await t.textOf('read_screen');
      takeOver(serial, APP);
      const read = await t.textOf('read_screen');
      expect(read.error).toBe(false);
      expect(read.text).toMatch(
        /\na person took the device over in appdyno's window: what acts on it waits until they hand it back$/,
      );
      // said once
      expect((await t.textOf('read_screen')).text).not.toContain('took the device over');
      const tap = t.textOf('tap_screen', { selector: { text: 'Form' } });
      await pause(10_000);
      expect(acts(t.device)).toBe(0);
      handBack(serial);
      expect(await tap).toEqual({
        error: true,
        text: [
          'STALE: a person had the device for 10 s and handed it back: nothing was done, as the screen may be another now',
          `hint: ${STALE_HINT}`,
        ].join('\n'),
      });
      expect(acts(t.device)).toBe(0);
      // and the next one acts, with nothing more said of it
      const next = await t.textOf('tap_screen', { selector: { text: 'Form' } });
      expect(next.error).toBe(false);
      expect(next.text).not.toContain('a person');
      expect(acts(t.device)).toBe(1);
    }),
    30_000,
  );

  it(
    "answers in its client's time where it is not handed back, and the same call again waits on",
    fakeTimed(async () => {
      const t = await connect();
      const { serial } = t.device;
      takeOver(serial, APP);
      const from = Date.now();
      const tap = () => t.textOf('tap_screen', { selector: { text: 'Form' } });
      expect(await tap()).toEqual({
        error: true,
        text: [
          "TIMEOUT: a person has had the device for 45 s, taken over in appdyno's window: nothing was done",
          'hint: the same call again waits on until they hand it back, and what only reads answers meanwhile',
        ].join('\n'),
      });
      expect(Date.now() - from).toBeLessThan(50_000);
      const again = tap();
      await pause(1_000);
      handBack(serial);
      expect((await again).text).toMatch(/^STALE: a person had the device for 4\d s/);
      expect(acts(t.device)).toBe(0);
    }),
    30_000,
  );

  it(
    'says once with the next answer that a person had it, where no call waited',
    fakeTimed(async () => {
      const t = await connect();
      await t.textOf('read_screen');
      takeOver(t.device.serial, APP);
      await pause(34_000);
      handBack(t.device.serial);
      const said =
        'a person had the device for 34 s and handed it back: the screen may be another now';
      expect((await t.textOf('read_screen')).text.split('\n').at(-1)).toBe(said);
      expect((await t.textOf('read_screen')).text).not.toContain('a person');
      // long over, it says nothing to a server that comes later
      await pause(31 * 60_000);
      expect((await (await connect()).textOf('read_screen')).text).not.toContain('a person');
    }),
    30_000,
  );

  it('is let go as the window that took it is gone, and stays with the next one that takes it', () => {
    takeOver('phone', GONE);
    expect(takenOver('phone')).toBeUndefined();
    takeOver('phone', APP);
    expect(takenOver('phone')).toMatchObject({ since: expect.any(Number) as number });
    handBack('phone');
    expect(takenOver('phone')).toBeUndefined();
    // handed back twice, or never taken, is nothing
    handBack('phone');
    handBack('other');
  });

  it(
    'is not said to be handed back by a person whose window went while a touch waited',
    fakeTimed(async () => {
      const window = spawn('sleep', ['60'], { stdio: 'ignore' });
      try {
        const t = await connect();
        const pid = must(window.pid, 'the window');
        takeOver(t.device.serial, { ...APP, pid, started: must(startOf(pid), 'its start') });
        const tap = t.textOf('tap_screen', { selector: { text: 'Form' } });
        await pause(3_000);
        expect(acts(t.device)).toBe(0);
        const ended = new Promise((resolve) => window.once('exit', resolve));
        window.kill('SIGKILL');
        await ended;
        expect(await tap).toEqual({
          error: true,
          text: [
            'STALE: the window a person took the device over in is gone: nothing was done, as the screen may be another now',
            `hint: ${STALE_HINT}`,
          ].join('\n'),
        });
        // said with that, and not again
        const next = await t.textOf('tap_screen', { selector: { text: 'Form' } });
        expect(next.error).toBe(false);
        expect(next.text).not.toContain('a person');
      } finally {
        window.kill('SIGKILL');
      }
    }),
  );

  it(
    'stops a run of steps an agent sent at the step it came to, and names the steps that ran',
    fakeTimed(async () => {
      const t = await connect();
      const { serial } = t.device;
      const run = t.textOf('run_steps', {
        steps: [
          { tool: 'tap_screen', selector: { text: 'Form' } },
          { tool: 'wait', ms: 2_000 },
          { tool: 'press_key', key: 'home' },
        ],
      });
      while (acts(t.device) === 0) await pause(20);
      takeOver(serial, APP);
      const were = acts(t.device);
      await pause(8_000);
      handBack(serial);
      const r = await run;
      expect(r.error).toBe(true);
      expect(r.text).toMatch(
        /^STALE: step 3 of 3, press_key: a person had the device for 8 s and handed it back/,
      );
      expect(r.text).toMatch(/\n1\. tapped .*"Form"\n2\. waited 2000 ms\n/);
      expect(acts(t.device)).toBe(were);
    }),
    30_000,
  );

  it(
    "holds a program's call and does it once the device is handed back",
    fakeTimed(async () => {
      const device = new FakeDevice();
      const ctx = new ServerContext(DEFAULT_POLICY, [
        {
          list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
          handles: () => true,
          open: () => device,
        },
      ]);
      const call = opCaller(opsFor(ctx));
      takeOver(device.serial, APP);
      // from the library, with no client; and from a terminal, which has its own name
      const calls = [undefined, { client: 'Terminal', yes: '--yes' }].map((scope) => () => {
        const tap = () => call('tap_screen', { x: 540, y: 350 });
        return scope ? inCall(scope, tap) : tap();
      });
      for (const [i, one] of calls.entries()) {
        takeOver(device.serial, APP);
        const tap = one();
        await pause(60_000);
        expect(acts(device)).toBe(i);
        handBack(device.serial);
        expect((await tap).error).toBe(false);
        expect(acts(device)).toBe(i + 1);
      }
    }),
    30_000,
  );

  it(
    "refuses an agent's flow at the step it came to, and lets a program's go on from there",
    fakeTimed(async () => {
      const dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-taken-flow-')));
      const file = join(dir, 'r.flow');
      writeFileSync(file, 'app dev.app\nlaunch\ntap text="Form"\ntap text="Gönder"\n');
      for (const agent of [true, false]) {
        const device = new FakeDevice();
        const ctx = new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir] }, [
          {
            list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
            handles: () => true,
            open: () => device,
          },
        ]);
        const call = opCaller(opsFor(ctx));
        // taken as the first tap lands
        const act = device.act.bind(device);
        vi.spyOn(device, 'act').mockImplementation((...a: Parameters<typeof act>) => {
          if (acts(device) === 0) takeOver(device.serial, APP);
          return act(...a);
        });
        const run = inCall(agent ? { client: 'an agent' } : {}, () =>
          call('run_flow', { action: 'run', file }),
        );
        while (acts(device) === 0) await pause(20);
        await pause(9_000);
        expect(acts(device)).toBe(1);
        handBack(device.serial);
        const r = await run;
        expect(acts(device)).toBe(agent ? 1 : 2);
        if (agent)
          expect(r.text).toMatch(/step 3.*\n?.*a person had the device for 9 s and handed it back/);
        else expect(r.text).toContain('passed: 3 steps');
      }
    }),
    30_000,
  );

  it(
    'answers every call in its time, one behind another in its turn too',
    fakeTimed(async () => {
      const t = await connect();
      takeOver(t.device.serial, APP);
      const from = Date.now();
      const both = await Promise.all(
        ['Form', 'Gönder'].map((text) => t.textOf('tap_screen', { selector: { text } })),
      );
      for (const r of both)
        expect(r.text).toMatch(/^TIMEOUT: a person has had the device for 45 s/);
      expect(Date.now() - from).toBeLessThan(50_000);
      // one that waited its turn behind another as the device was taken touches nothing either
      handBack(t.device.serial);
      await t.textOf('read_screen');
      const run = t.textOf('run_steps', { steps: [{ tool: 'wait', ms: 3_000 }] });
      const tap = t.textOf('tap_screen', { selector: { text: 'Form' } });
      await pause(1_000);
      takeOver(t.device.serial, APP);
      await pause(5_000);
      handBack(t.device.serial);
      expect((await run).error).toBe(false);
      expect((await tap).text).toMatch(/^STALE: a person had the device for 5 s/);
      expect(acts(t.device)).toBe(0);
    }),
    30_000,
  );

  it('keeps the order calls were sent in, on a device handed back long since', async () => {
    const t = await connect();
    const { serial } = t.device;
    takeOver(serial, APP);
    handBack(serial);
    await t.textOf('read_screen');
    const ended: string[] = [];
    const sent = (name: string, args: Record<string, unknown>) =>
      t.textOf(name, args).then((r) => {
        expect(r.error, r.text).toBe(false);
        ended.push(name);
      });
    await Promise.all([
      sent('tap_screen', { selector: { text: 'Form' } }),
      sent('use_device', { device: serial }),
    ]);
    expect(ended).toEqual(['tap_screen', 'use_device']);
  });

  it(
    'shuts no simulator down under a person who took it over',
    fakeTimed(async () => {
      const log: string[] = [];
      const one: Startable = { id: 'B', name: 'two', state: 'running', serial: 'B' };
      const virtual: VirtualDevices = {
        kind: 'simulator',
        platform: 'ios',
        startable: () => Promise.resolve([one]),
        boot: (id) => Promise.resolve(id),
        create: () => Promise.resolve('C'),
        shutdown: (id) => {
          log.push(id);
          return Promise.resolve();
        },
      };
      const { call } = await connectTo(new FakeDevice(), { virtual });
      const off = () => call('manage_simulator', { action: 'shutdown', name: 'B' });
      takeOver('B', APP);
      const first = off();
      await pause(4_000);
      expect(log).toEqual([]);
      handBack('B');
      expect((await first).text).toMatch(/^STALE: a person had the device for 4 s/);
      expect(log).toEqual([]);
      expect((await off()).data.code).toBeUndefined();
      expect(log).toEqual(['B']);
    }),
    30_000,
  );

  it("never holds the window's own process, whose calls are the person's", async () => {
    const t = await connect();
    takeOver(t.device.serial);
    expect((await t.textOf('tap_screen', { selector: { text: 'Form' } })).error).toBe(false);
    expect(acts(t.device)).toBe(1);
  });

  it('lets a call through that touches nothing of the device', async () => {
    const t = await connect();
    takeOver(t.device.serial, APP);
    for (const [name, args] of [
      ['use_device', { device: t.device.serial }],
      ['record_session', { kind: 'report', action: 'start' }],
      ['list_devices', {}],
    ] as const)
      expect((await t.textOf(name, args)).error, name).toBe(false);
  });
});

describe('what a person tells the agent from the window', () => {
  it('comes with the next answer on that device, once, and the window learns who read it', async () => {
    const t = await connect();
    const { serial } = t.device;
    const id = tellAgent(serial, 'This should be disabled\nuntil the form is valid', APP);
    tellAgent('another', 'not for this one', APP);
    expect(notesOf(serial)).toEqual([
      {
        id,
        text: 'This should be disabled until the form is valid',
        at: expect.any(Number) as number,
      },
    ]);
    const read = await t.textOf('read_screen');
    expect(read.text.split('\n').at(-1)).toBe(
      'the person at this device says, in appdyno\'s window: "This should be disabled until the form is valid"',
    );
    expect(notesOf(serial)).toMatchObject([{ id, by: 'test', read: expect.any(Number) as number }]);
    expect((await t.textOf('read_screen')).text).not.toContain('the person at');
    untellAgent(serial, id);
    expect(notesOf(serial)).toEqual([]);
    expect(notesOf('another')).toHaveLength(1);
  });

  it('is kept for the next answer by a call its client gave up, whose own nobody reads, and so is a take over', async () => {
    const device = new FakeDevice();
    const { serial } = device;
    const ctx = new ServerContext(DEFAULT_POLICY, [
      {
        list: () => Promise.resolve([{ serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ]);
    const call = opCaller(opsFor(ctx));
    const given = new AbortController();
    const asked = (signal?: AbortSignal) =>
      inCall({ client: 'test', ...(signal && { signal }) }, () => call('read_screen'));
    await asked();
    takeOver(serial, APP);
    const id = tellAgent(serial, 'Use the other account', APP);
    const cancelled = asked(given.signal);
    given.abort();
    await cancelled.catch(() => undefined);
    expect(notesOf(serial)).toHaveLength(1);
    expect(notesOf(serial)).not.toHaveProperty('0.read');
    const { text } = await asked();
    expect(text).toContain('a person took the device over');
    expect(text).toContain('"Use the other account"');
    expect(notesOf(serial)).toMatchObject([{ id, by: 'test' }]);
  });

  it('comes with a refusal too, several in the order they were said, and one taken back never', async () => {
    const t = await connect();
    const { serial } = t.device;
    tellAgent(serial, 'first', APP);
    const gone = tellAgent(serial, 'never mind', APP);
    tellAgent(serial, 'second', APP);
    untellAgent(serial, gone);
    const r = await t.textOf('tap_screen', { ref: '@zzzz' });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/window: "first"\n.*window: "second"/);
    expect(r.text).not.toContain('never mind');
  });

  it("is left for an agent by the window's own calls and by a program's", async () => {
    const device = new FakeDevice();
    const ctx = new ServerContext(DEFAULT_POLICY, [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ]);
    tellAgent(device.serial, 'for the agent', APP);
    const call = opCaller(opsFor(ctx));
    expect((await call('read_screen')).text).not.toContain('for the agent');
    expect(notesOf(device.serial)).not.toHaveProperty('0.read');
  });

  it('hides a listed secret in it, as in any answer', async () => {
    const t = await connect({ secrets: ['hunter2'] });
    tellAgent(t.device.serial, 'the password is hunter2', APP);
    expect((await t.textOf('read_screen')).text).not.toContain('hunter2');
  });
});
