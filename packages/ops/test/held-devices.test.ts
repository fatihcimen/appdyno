import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asHost } from '@appdyno/testing/fake-host.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inCall, must, noteOnDevice, type DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, holder, opsFor, ServerContext, type Policy } from '../src/index.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

// an iOS device is held as on a Mac, by its fakes, on any host
asHost('darwin');

// claims of their own: another test's devices are not this one's
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-held-')));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Connected devices by serial, each a fake that writes down what it was asked; and the serials the driver opened. */
function devicesOf(
  serials: string[],
  policy: Partial<Policy> = {},
  options: ConstructorParameters<typeof ServerContext>[2] = {},
) {
  const devices = new Map(serials.map((s) => [s, new FakeDevice(s)]));
  const opened: string[] = [];
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve(serials.map((serial) => ({ serial, state: 'device', ready: true }))),
    handles: () => true,
    open: (serial) => {
      opened.push(serial);
      return must(devices.get(serial), serial);
    },
  };
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, asks: 'person', ...policy },
    [provider],
    options,
  );
  const device = (serial: string) => must(devices.get(serial), serial);
  return { ctx, call: opCaller(checkedOps(ctx)), device, opened };
}

describe('a device held beside the selected one', () => {
  it('is held by the name use_device gives it, the first held being the selected one', async () => {
    const { call } = devicesOf(['A', 'B']);
    const ios = await call('use_device', { device: 'A', as: 'ios' });
    expect([ios.text.split(':')[0], ios.data.as, ios.data.selected]).toEqual([
      'selected A as ios',
      'ios',
      true,
    ]);
    const android = await call('use_device', { device: 'B', as: 'android' });
    expect([android.text.split(':')[0], android.data.selected]).toEqual([
      'held B as android',
      false,
    ]);
    // a call that names no device acts on the selected one, as ever
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A: /);
    const listed = await call('list_devices');
    expect(listed.text.split('\n').map((l) => l.replace(' device  (phone)', ''))).toEqual([
      'A ← selected as ios',
      'B ← held as android',
    ]);
    expect(listed.data.devices.map((d) => [d.selected, d.held, d.as])).toEqual([
      [true, undefined, 'ios'],
      [false, true, 'android'],
    ]);
  });

  it('becomes the selected one when use_device names it by its name, with no as', async () => {
    const { call } = devicesOf(['A', 'B']);
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    expect((await call('use_device', { device: 'android' })).text).toMatch(
      /^selected android \(B\): /,
    );
    expect((await call('list_devices', { selected: true })).text).toMatch(/^B: /);
  });

  it('answers as before where no name is given: one device, one line', async () => {
    const { call } = devicesOf(['A', 'B']);
    const r = await call('use_device', { device: 'A' });
    expect([r.text.split(':')[0], 'as' in r.data, 'selected' in r.data]).toEqual([
      'selected A',
      false,
      false,
    ]);
    const listed = await call('list_devices');
    expect(listed.data.devices.map((d) => ['held' in d, 'as' in d])).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it('keeps a name to one device, and takes none that is a pool name or a held serial', async () => {
    const { ctx, call } = devicesOf(['A', 'B', 'C']);
    await call('use_device', { device: 'A', as: 'ios' });
    // the same device again by its name is no change
    expect((await call('use_device', { device: 'A', as: 'ios' })).error).toBe(false);
    for (const [args, said] of [
      [{ device: 'B', as: 'ios' }, 'INVALID_ARGUMENT: ios holds A already'],
      [{ device: 'B', as: 'pool' }, 'INVALID_ARGUMENT: pool is a pool name'],
      [{ device: 'B', as: 'A' }, "INVALID_ARGUMENT: A is a held device's serial"],
    ] as const) {
      const r = await call('use_device', args);
      expect(r.text.split('\n')[0]).toContain(said);
    }
    const named = (as: string) =>
      opsFor(ctx).use_device?.input.safeParse({ device: 'B', as }).success;
    expect(['pool:ios', '1st', 'a b', 'x'.repeat(33)].map(named)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('is one of four at most: a fifth is refused naming them, and a held one is asked again freely', async () => {
    const { call, opened } = devicesOf(['A', 'B', 'C', 'D', 'E']);
    for (const [device, as] of [
      ['A', 'a'],
      ['B', 'b'],
      ['C', 'c'],
    ])
      await call('use_device', { device, as });
    await call('use_device', { device: 'D' });
    const fifth = await call('use_device', { device: 'E', as: 'e' });
    expect(fifth.text.split('\n')[0]).toBe(
      'INVALID_ARGUMENT: this session holds 4 devices, the most it may: a: A; b: B; c: C; D (default)',
    );
    expect(opened).not.toContain('E');
    expect((await call('use_device', { device: 'b' })).error).toBe(false);
    expect((await call('use_device', { device: 'C', as: 'c' })).error).toBe(false);
  });

  it('is refused off the allow list whatever it is named, and a name is matched against nothing', async () => {
    const { call, opened } = devicesOf(['one', 'two'], { devices: /^one$/ });
    expect((await call('use_device', { device: 'two', as: 'one' })).data.code).toBe(
      'POLICY_DENIED',
    );
    expect(opened).toEqual([]);
  });

  it('is claimed as a selected one is, and the session puts back what it changed on each and frees each claim', async () => {
    const { ctx, call, device } = devicesOf(['A', 'B'], {}, { claims: { share: false } });
    const values = (serial: string) => {
      const kept: Record<string, string> = { dark_mode: 'no' };
      Object.assign(device(serial), {
        settings: {
          get: (name: string) => Promise.resolve(must(kept[name], name)),
          set: (name: string, value: string) => ((kept[name] = value), Promise.resolve(undefined)),
        },
      });
      return kept;
    };
    const [a, b] = [values('A'), values('B')];
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    expect([holder('A')?.pid, holder('B')?.pid]).toEqual([process.pid, process.pid]);
    await call('set_device', { name: 'dark_mode', value: 'on' });
    await call('set_device', { name: 'dark_mode', value: 'on', device: 'android' });
    expect([a.dark_mode === 'no', b.dark_mode === 'no']).toEqual([false, false]);
    expect(await ctx.end()).toEqual([]);
    expect([a.dark_mode, b.dark_mode]).toEqual(['no', 'no']);
    ctx.close();
    expect([holder('A'), holder('B')]).toEqual([undefined, undefined]);
  });
});

describe("a tool's device", () => {
  /** A and B held as ios and android, A the selected one. */
  async function held(serials = ['A', 'B']) {
    const d = devicesOf(serials, {}, { app: 'dev.app' });
    await d.call('use_device', { device: 'A', as: 'ios' });
    await d.call('use_device', { device: 'B', as: 'android' });
    return d;
  }

  it('acts on the device it names, by its name or serial, and a call that names none on the selected one', async () => {
    const { call, device } = await held();
    const tapped = await call('tap_screen', { selector: { text: 'Form' }, device: 'android' });
    expect(tapped.text).toMatch(/^tapped @\w+ "Form"\n/);
    expect([device('A').screen, device('B').screen]).toEqual(['home', 'form']);
    expect((await call('read_screen', { device: 'B' })).text).toContain('Gönder');
    expect((await call('read_screen')).text).toContain('Ana sayfa');
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A: /);
  });

  it('names the device a line of its answer is about, as one that was slow, where the session holds several', async () => {
    const slow =
      'the device was slow: tree.get took 22.1 s, past its 15 s, and was waited for as its agent was still at it';
    const slowed = (d: FakeDevice) => {
      const tree = d.tree.bind(d);
      d.tree = () => (noteOnDevice(d.serial, slow), tree());
    };
    const { call, device } = await held();
    slowed(device('B'));
    const lines = (await call('read_screen', { device: 'android' })).text.split('\n');
    expect(lines).toContain(`android: ${slow}`);
    expect(lines).not.toContain(slow);
    // a session that holds one device says it in the words it always had
    const one = devicesOf(['A']);
    slowed(one.device('A'));
    await one.call('use_device', { device: 'A' });
    const alone = (await one.call('read_screen')).text.split('\n');
    expect(alone).toContain(slow);
    expect(alone).not.toContain(`A: ${slow}`);
  });

  it('is refused where no device is held by that name nor connected by that serial, naming those held, and opens nothing', async () => {
    const { call, opened } = await held(['A', 'B', 'C']);
    for (const device of ['D', 'pool:ios', 'c'])
      expect((await call('read_screen', { device })).text).toBe(
        `NOT_FOUND: no device here is held as ${device}; held: ios: A (default); android: B\nhint: list_devices gives the serials of those connected; use_device holds one, and as names it`,
      );
    expect(opened).toEqual(['A', 'B']);
  });

  it('reaches no device off the allow list, refused as use_device refuses it', async () => {
    const { call, opened } = devicesOf(['one', 'two'], { devices: /^one$/ });
    await call('use_device', { device: 'one', as: 'ios' });
    const refused = await call('read_screen', { device: 'two' });
    expect(refused.text).toBe((await call('use_device', { device: 'two', as: 'two' })).text);
    expect(refused.data.code).toBe('POLICY_DENIED');
    expect(opened).toEqual(['one']);
  });

  it('asks the person of what loses data on the device it acts on, naming that one', async () => {
    const { call, device } = await held();
    const cleared: string[] = [];
    for (const serial of ['A', 'B'])
      Object.assign(device(serial), {
        apps: {
          appState: () => Promise.resolve('running'),
          clearData: () => (cleared.push(serial), Promise.resolve()),
        },
      });
    const asked: string[] = [];
    const r = await inCall(
      {
        ask: (question, about) => {
          asked.push(about.serial, question);
          return Promise.resolve(true);
        },
      },
      () => call('manage_app', { action: 'clear', device: 'android' }),
    );
    expect([r.error, asked[0], cleared]).toEqual([false, 'B', ['B']]);
    expect(asked[1]).toContain('(B)');
  });
});

describe('run_steps on several devices', () => {
  async function held(serials = ['A', 'B']) {
    const d = devicesOf(serials);
    await d.call('use_device', { device: 'A', as: 'ios' });
    await d.call('use_device', { device: 'B', as: 'android' });
    return d;
  }

  it('runs each step on its device in turn, names each by its device, and shows each screen once', async () => {
    const { call, device } = await held();
    const r = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'android' },
        { tool: 'tap_screen', selector: { text: 'Gönder' }, device: 'android' },
        { tool: 'check_element', selector: { text: 'Gönder' }, check: 'exists' },
      ],
    });
    expect(r.error).toBe(false);
    expect([device('A').screen, device('B').screen]).toEqual(['form', 'sent']);
    expect(
      r.text
        .split('\n')
        .filter((l) => /^\d\. /.test(l))
        .map((l) => l.split(':')[0]),
    ).toEqual(['1. ios', '2. android', '3. android', '4. ios']);
    // android's screen after its last step, once: the call's last step reads none
    expect(r.text.match(/Gönderildi/g)).toHaveLength(1);
  });

  it('answers as before with every step on one device, named or not', async () => {
    const { call } = await held();
    const r = await call('run_steps', {
      device: 'android',
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'check_element', selector: { text: 'Gönder' }, check: 'exists', device: 'B' },
      ],
    });
    const lines = r.text.split('\n').filter((l) => /^\d\. /.test(l));
    expect(lines.map((l) => l.replace(/@\w+ /, ''))).toEqual([
      '1. tapped "Form"',
      '2. check passed: text="Gönder" is on the screen',
    ]);
  });

  it(
    'says nothing of a wait on one device where a step on another misses the same target',
    fakeTimed(async () => {
      const { call } = await held();
      const r = await call('run_steps', {
        steps: [
          { tool: 'check_element', selector: { text: 'Form' }, timeoutMs: 3_000 },
          { tool: 'tap_screen', selector: { text: 'Form' }, device: 'android' },
          { tool: 'tap_screen', selector: { text: 'Form' }, device: 'android' },
        ],
        read: 'none',
      });
      expect(r.data.code).toBe('NOT_FOUND');
      expect(r.text).toMatch(/^NOT_FOUND: step 3 of 3, tap_screen on android: /);
      expect(r.text).not.toContain('was shown at step');
    }),
  );

  it('refuses a step on a device not held before any step acts, and takes one a step before it holds', async () => {
    const { call, device } = await held(['A', 'B', 'C']);
    const r = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'web' },
      ],
    });
    expect(r.text.split('\n')[0]).toBe(
      'NOT_FOUND: step 2: no device here is held as web; held: ios: A (default); android: B',
    );
    expect(device('A').screen).toBe('home');
    const later = await call('run_steps', {
      steps: [
        { tool: 'use_device', device: 'C', as: 'web' },
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'web' },
      ],
    });
    expect([later.error, device('C').screen]).toEqual([false, 'form']);
  });
});

describe('calls sent at once', () => {
  it('each act on the device it names, whichever is queued behind the other', async () => {
    const { call, device } = devicesOf(['A', 'B']);
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    const screens = () => [device('A').screen, device('B').screen];
    await Promise.all([
      call('tap_screen', { selector: { text: 'Form' }, device: 'android' }),
      call('tap_screen', { selector: { text: 'Form' } }),
    ]);
    expect(screens()).toEqual(['form', 'form']);
    await Promise.all([
      call('tap_screen', { selector: { text: 'Gönder' } }),
      call('tap_screen', { selector: { text: 'Gönder' }, device: 'B' }),
    ]);
    expect(screens()).toEqual(['sent', 'sent']);
    // reads run beside the actions, each on its own device
    const [a, b] = await Promise.all([
      call('read_screen', { device: 'ios' }),
      call('read_screen', { device: 'android' }),
    ]);
    expect([a.text.includes('Gönderildi'), b.text.includes('Gönderildi')]).toEqual([true, true]);
  });
});

describe('run_steps refused at a step', () => {
  it('says what the steps before it did, where a use_device step held its device by another name', async () => {
    const { call, device } = devicesOf(['A', 'B']);
    await call('use_device', { device: 'A' });
    const r = await call('run_steps', {
      steps: [
        { tool: 'use_device', device: 'b' },
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'b' },
      ],
    });
    const lines = r.text.split('\n');
    expect(r.data.code).toBe('NOT_FOUND');
    expect(lines[0]).toBe(
      'NOT_FOUND: step 2 of 2, tap_screen on b: no device here is held as b; held: A; B (default)',
    );
    expect(lines.some((l) => l.startsWith('1. A: selected b (B)'))).toBe(true);
    expect(device('B').screen).toBe('home');
  });
});

describe("a held device's claim", () => {
  it('says for which client it is held, as a person knows it, and keeps that where a call knows none', async () => {
    const { ctx, call } = devicesOf(
      ['A'],
      {},
      { claims: { share: false }, person: { clientNamed: (said) => `${said} by name` } },
    );
    await inCall({ client: 'said' }, () => call('use_device', { device: 'A' }));
    expect(holder('A')?.client).toBe('said by name');
    await call('use_device', { device: 'A' });
    expect(holder('A')?.client).toBe('said by name');
    ctx.close();
  });

  it('says the name it is held by, and which is the selected one, for the hub to mark it with', async () => {
    const { ctx, call } = devicesOf(['A', 'B'], {}, { claims: { share: false } });
    const marks = () =>
      ['A', 'B'].map((serial) => {
        const h = holder(serial);
        return [h?.as, h?.selected];
      });
    await call('use_device', { device: 'A', as: 'ios' });
    await call('use_device', { device: 'B', as: 'android' });
    expect(marks()).toEqual([
      ['ios', true],
      ['android', undefined],
    ]);
    await call('use_device', { device: 'android' });
    expect(marks()).toEqual([
      ['ios', undefined],
      ['android', true],
    ]);
    // the claims this process keeps count each holder: one left open would keep them for the next test
    ctx.close();
  });
});

describe("a tool's device at its first use", () => {
  it('holds a connected device by its serial beside the selected one, which stays selected, and holds it once', async () => {
    const { ctx, call, device, opened } = devicesOf(['A', 'B'], {}, { claims: { share: false } });
    await call('use_device', { device: 'A' });
    const read = await call('read_screen', { device: 'B' });
    expect([read.error, read.text.includes('Ana sayfa')]).toEqual([false, true]);
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A: /);
    const listed = (await call('list_devices')).text.split('\n');
    expect(listed.map((l) => l.replace(/ device {2}\(phone\)| \(held by pid .*\)$/g, ''))).toEqual([
      'A ← selected',
      'B ← held',
    ]);
    expect(holder('B')?.pid).toBe(process.pid);
    // the next call finds it held: nothing is opened again, and the call acts on it alone
    await call('tap_screen', { selector: { text: 'Form' }, device: 'B' });
    expect([opened, device('A').screen, device('B').screen]).toEqual([['A', 'B'], 'home', 'form']);
    ctx.close();
  });

  it('selects nothing in a session that has none selected: a call that names none means what it meant before', async () => {
    const { call } = devicesOf(['A', 'B']);
    await call('read_screen', { device: 'B' });
    await call('read_screen', { device: 'A' });
    expect((await call('read_screen', { device: 'C' })).text).toContain('held: B; A\n');
    expect((await call('read_screen')).text).toMatch(
      /^INVALID_ARGUMENT: more than one device this server may drive: /,
    );
    // with one connected, that one is the default, as ever, and it is not opened again
    const one = devicesOf(['A']);
    await one.call('read_screen', { device: 'A' });
    expect((await one.call('read_screen')).error).toBe(false);
    expect([one.opened, (await one.call('read_screen', { device: 'C' })).text]).toEqual([
      ['A'],
      expect.stringContaining('held: A (default)\n'),
    ]);
  });

  it('leaves the device a command line remembers as it was, and runs where it held nothing before', async () => {
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'cli.json');
    writeFileSync(remember, JSON.stringify({ serial: 'C' }));
    const { ctx, call, device } = devicesOf(['A', 'B', 'C'], {}, { storage: { remember } });
    await call('tap_screen', { selector: { text: 'Form' }, device: 'B' });
    expect((await call('list_devices', { selected: true })).text).toMatch(/^C: /);
    ctx.close();
    expect([device('B').screen, JSON.parse(readFileSync(remember, 'utf8'))]).toEqual([
      'form',
      { serial: 'C' },
    ]);
  });

  it('starts no app a command line chose on another device', async () => {
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'cli.json');
    writeFileSync(remember, JSON.stringify({ serial: 'A', app: 'dev.shop' }));
    for (const [device, started] of [
      ['A', ['dev.shop']],
      ['B', []],
    ] as const) {
      const made = devicesOf(['A', 'B'], {}, { device, storage: { remember } });
      const alongside: string[] = [];
      made.device(device).launchAlongside = (app) => void alongside.push(app);
      await made.call('launch_app');
      expect(alongside, device).toEqual(started);
    }
  });

  it('is refused as use_device is: by another holder, off the allow list, and as it is on a --locked server', async () => {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    const pid = must(child.pid, "the child's pid");
    /** B held by the child, A free. */
    const claimed = () => {
      const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
        encoding: 'utf8',
      }).trim();
      const dir = join(must(process.env.APPDYNO_STATE_DIR, 'APPDYNO_STATE_DIR'), 'claims');
      mkdirSync(dir, { recursive: true });
      const since = '2026-11-03T00:00:00Z';
      writeFileSync(
        join(dir, 'B.json'),
        JSON.stringify({ pid, started, tool: 'other agent', since }),
      );
    };
    const cases: [Partial<Policy>, string | false][] = [
      [{}, 'DEVICE_CLAIMED'],
      [{ devices: /^A$/ }, 'POLICY_DENIED'],
      [{ locked: true }, false],
    ];
    try {
      claimed();
      for (const [policy, code] of cases) {
        /** What B answers on a server of its own that selected A: to use_device, or to a tool's device. */
        const answer = async (first: boolean) => {
          const claims = code === 'DEVICE_CLAIMED' ? { claims: { share: false } } : {};
          const { ctx, call } = devicesOf(['A', 'B'], policy, claims);
          await call('use_device', { device: 'A' });
          const r = first
            ? await call('read_screen', { device: 'B' })
            : await call('use_device', { device: 'B', as: 'b' });
          ctx.close();
          return [r.error && r.data.code, r.error && r.text];
        };
        const [byUse, byTool] = [await answer(false), await answer(true)];
        expect([byTool[0], byTool]).toEqual([code, byUse]);
      }
    } finally {
      child.kill('SIGKILL');
    }
  });

  it('is one of four at most, sent at once or not, and two sent at once each act on their own device', async () => {
    const { call, device, opened } = devicesOf(['A', 'B', 'C', 'D', 'E']);
    await Promise.all([
      call('tap_screen', { selector: { text: 'Form' }, device: 'A' }),
      call('tap_screen', { selector: { text: 'Form' }, device: 'B' }),
    ]);
    expect([device('A').screen, device('B').screen]).toEqual(['form', 'form']);
    await call('read_screen', { device: 'C' });
    const [d, e] = await Promise.all([
      call('read_screen', { device: 'D' }),
      call('read_screen', { device: 'E' }),
    ]);
    expect([d.error, e.text.split('\n')[0]]).toEqual([
      false,
      expect.stringMatching(/^INVALID_ARGUMENT: this session holds 4 devices, the most it may: /),
    ]);
    expect(opened).not.toContain('E');
  });

  it('is let go at the session end as a device use_device held: what it changed goes back, and its claim', async () => {
    const { ctx, call, device } = devicesOf(['A', 'B'], {}, { claims: { share: false } });
    const kept: Record<string, string> = { dark_mode: 'no' };
    Object.assign(device('B'), {
      settings: {
        get: (name: string) => Promise.resolve(must(kept[name], name)),
        set: (name: string, value: string) => ((kept[name] = value), Promise.resolve(undefined)),
      },
    });
    await call('use_device', { device: 'A' });
    await call('set_device', { name: 'dark_mode', value: 'on', device: 'B' });
    expect([kept.dark_mode, holder('B')?.pid]).toEqual(['on', process.pid]);
    expect(await ctx.end()).toEqual([]);
    ctx.close();
    expect([kept.dark_mode, holder('B')]).toEqual(['no', undefined]);
  });

  it("holds a step's device before any step acts, and holds none where a step names one not connected", async () => {
    const { call, device, opened } = devicesOf(['A', 'B', 'C']);
    await call('use_device', { device: 'A' });
    const refused = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'B' },
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'web' },
      ],
    });
    expect(refused.text.split('\n')[0]).toBe(
      'NOT_FOUND: step 2: no device here is held as web; held: A (default)',
    );
    expect(opened).toEqual(['A']);
    const r = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' }, device: 'B' },
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'check_element', selector: { text: 'Form' }, device: 'C' },
      ],
    });
    expect(r.error).toBe(false);
    expect([device('A').screen, device('B').screen, device('C').screen]).toEqual([
      'form',
      'form',
      'home',
    ]);
    expect(
      r.text
        .split('\n')
        .filter((l) => /^\d\. /.test(l))
        .map((l) => l.split(':')[0]),
    ).toEqual(['1. B', '2. A', '3. C']);
    expect((await call('list_devices', { selected: true })).text).toMatch(/^A: /);
  });
});
