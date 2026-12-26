import { must, noteInAnswer, reportProgress, type ActOptions } from '@appdyno/core';
import { DeviceError, type ActParams } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { busyReasons } from '../src/answer-summary.js';
import { ActionOut } from '../src/schemas.js';
import { defineOp, READ, reply, ToolError } from '../src/tool.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';
import { onFakeTime } from '@appdyno/testing/fake-time.js';
import { connect } from './truth-client.js';

// a settle's wait and a deadline are the code's: the clock is faked, and runs on under a call
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const refOf = (screen: string, label: string) =>
  must(new RegExp(`(@[a-z0-9-]+) \\w+ "${label}"`).exec(screen)?.[1], `the ref of ${label}`);

describe('changed', () => {
  it('is true when the screen differs from before the action, on either read', async () => {
    for (const read of ['diff', 'full']) {
      const { call } = await connect();
      const home = await call('read_screen');
      const r = await call('tap_screen', { ref: refOf(home.text, 'Form'), read });
      expect(r.structuredContent).toMatchObject({ changed: true, settled: true });
      expect(r.text).not.toContain('no change seen');
      // what was done is the text's first line, and said there only, as a warning is: none here
      ActionOut.omit({ done: true, warnings: true }).parse(r.structuredContent);
    }
  });

  it('says a device watched for a system alert and none came, where one did', async () => {
    const device = new FakeDevice();
    device.idleMs = 912;
    const { call } = await connect(device);
    await call('read_screen');
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.text).toMatch(/no change seen in \d+ ms, and no system alert in 0\.9 s; if a slow/);
  });

  it('sees a reaction that comes after the settle, to a tap on what reacts, where the device watched for none', async () => {
    // an app that moves only once its keyboard has gone: the device's answer still shows the screen before
    class Late extends FakeDevice {
      override act(action: ActParams, opts: ActOptions = {}) {
        const was = this.current();
        return super.act(action, opts).then((r) => (r.tree ? { ...r, tree: was } : r));
      }
    }
    const { call } = await connect(new Late());
    const home = await call('read_screen');
    const r = await call('tap_screen', { ref: refOf(home.text, 'Form') });
    expect(r.structuredContent).toMatchObject({ changed: true });
    expect(r.text).not.toContain('no change seen');
  });

  it('is false with its plain sentence when nothing changed', async () => {
    const { call } = await connect();
    await call('read_screen');
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.structuredContent).toMatchObject({ changed: false });
    expect(r.text).toMatch(
      /no change seen in \d+ ms; if a slow reaction is expected, use check_element with timeoutMs/,
    );
    // once: in the text the structured content holds, and not again beside it
    expect(r.structuredContent).not.toHaveProperty('warnings');
  });

  it('says a change it lists came before the action, where the action changed nothing', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    // the app adds a row by itself after that answer, and the touch's own look sees it
    const shown = device.current.bind(device);
    device.current = () => {
      const t = shown();
      t.nodes.push({
        p: -1,
        w: 0,
        c: 'android.widget.TextView',
        t: 'Late row',
        b: [0, 900, 1080, 1000],
        f: 17,
      });
      t.hash = `${t.hash}+late`;
      return t;
    };
    await vi.advanceTimersByTimeAsync(30_000);
    const r = await call('tap_screen', { x: 5, y: 2390 });
    expect(r.structuredContent).toMatchObject({ changed: false, screen: 'diff' });
    expect(r.text).toMatch(
      /no change seen in \d+ ms after the action: the screen changed before it; if a slow reaction is expected, use check_element with timeoutMs\nscreen changed: \+1 -0 ~0/,
    );
  });

  it('is unknown when the action asked for no read', async () => {
    const { call } = await connect();
    await call('read_screen');
    const r = await call('tap_screen', { x: 5, y: 2390, read: 'none' });
    expect(r.structuredContent).not.toHaveProperty('changed');
  });

  it('holds for an action settled on the host, too', async () => {
    const { call } = await connect();
    await call('read_screen');
    const r = await call('open_link', { url: 'https://example.test/' });
    expect(r.structuredContent).toMatchObject({ changed: false, settled: true });
    expect(r.text).toContain('no change seen');
    // a launch often finds what the last read showed: it says the screen is unchanged, and no more
    const launch = await call('launch_app');
    expect(launch.structuredContent).toMatchObject({ changed: false, settled: true });
    expect(launch.text).not.toContain('no change seen');
  });

  it("waits up to 5 s for a link's screen to hold still, as an app it starts goes on drawing, and says so past that", async () => {
    /** A screen that changes every read for `ms` after the link, then holds. */
    const drawing = (ms: number) => {
      const device = new FakeDevice();
      let linkedAt = 0;
      const shown = device.current.bind(device);
      device.openUrl = () => Promise.resolve(void (linkedAt = Date.now()));
      device.current = () => {
        const t = shown();
        const since = Date.now() - linkedAt;
        if (!linkedAt || since > ms) return t;
        t.nodes.push({
          p: 0,
          w: 0,
          c: 'android.widget.TextView',
          t: `${since}`,
          b: [0, 0, 9, 9],
          f: 17,
        });
        return { ...t, hash: `${t.hash}+${since}` };
      };
      return device;
    };
    const late = await (
      await connect(drawing(3_600))
    ).call('open_link', { url: 'https://example.test/' });
    expect(late.structuredContent).toMatchObject({ settled: true });
    expect(late.text).not.toContain('the screen may still be changing');
    const never = await (
      await connect(drawing(60_000))
    ).call('open_link', { url: 'https://example.test/' });
    expect(never.structuredContent).toMatchObject({ settled: false });
  }, 20_000);

  it('settles a link beside a part its platform says moves by itself, and names the part', async () => {
    const device = new FakeDevice();
    const shown = device.current.bind(device);
    let reads = 0;
    // a banner that is elsewhere at every read, which the platform knows from the third read on
    device.current = () => {
      const t = shown();
      return { ...t, hash: `${t.hash}+${String(reads++)}` };
    };
    Object.assign(device, {
      platformScreen: {
        ...device.platformScreen,
        settling: () => ({
          turning: () => undefined,
          moving: () => (reads > 3 ? 'banner at y 100-300' : undefined),
        }),
      },
    });
    const r = await (await connect(device)).call('open_link', { url: 'https://example.test/' });
    expect(r.structuredContent).toMatchObject({ settled: true });
    // the link changed nothing the list reads, so it was sent, not opened
    expect(r.text.split('\n')[0]).toMatch(/^sent .* \(moving: banner at y 100-300\)$/);
    expect(r.text).not.toContain('the screen may still be changing');
  });

  it('says sent for a link onto a carousel the app did not take, and opened for one it took', async () => {
    /** Slides at y 150-190, elsewhere at every read, which the platform knows to move from the fourth read on. */
    const carousel = (taken: boolean) => {
      const device = new FakeDevice();
      const shown = device.current.bind(device);
      let reads = 0;
      let linked = false;
      device.openUrl = () => Promise.resolve(void (linked = taken));
      device.current = () => {
        const t = shown();
        const x = (reads++ * 37) % 600;
        t.nodes.push({
          p: 0,
          w: 0,
          c: 'android.widget.Button',
          id: 'promo',
          t: 'Kampanya',
          b: [x, 150, x + 180, 190],
          f: 17,
        });
        if (linked)
          t.nodes.push({
            p: 0,
            w: 0,
            c: 'android.widget.TextView',
            t: 'Sipariş 42',
            b: [0, 900, 1080, 1000],
            f: 17,
          });
        return { ...t, hash: `${t.hash}+${String(reads)}` };
      };
      Object.assign(device, {
        platformScreen: {
          ...device.platformScreen,
          settling: () => ({
            turning: () => undefined,
            moving: () => (reads > 3 ? 'promo at y 150-190' : undefined),
            band: () => [150, 190],
          }),
        },
      });
      return connect(device);
    };
    const sent = await (await carousel(false)).call('open_link', { url: 'https://example.test/' });
    // the slides moved, and are listed with the screen: the link changed nothing beside them
    const screen = [
      'foreground: dev.app',
      '4 elements: ref role "label" x,y flags',
      '@qnpy text "Ana sayfa" 540,150',
      '@34wz button "Form" 540,350 clickable',
      '@ytc6 button "İzin" 540,550 clickable',
      '@lr71 button "Kampanya" 349,170',
    ];
    expect(sent.text).toBe(
      ['sent https://example.test/ (moving: promo at y 150-190)', ...screen].join('\n'),
    );
    expect(sent.structuredContent).toMatchObject({ settled: true, changed: true });
    const opened = await (await carousel(true)).call('open_link', { url: 'https://example.test/' });
    expect(opened.text.split('\n')).toEqual([
      'opened https://example.test/ (moving: promo at y 150-190)',
      'foreground: dev.app',
      '5 elements: ref role "label" x,y flags',
      ...screen.slice(2),
      '@j1ib text "Sipariş 42" 540,950',
    ]);
  });

  it('says the spinner that kept a launch from settling, in no more words than it said before', async () => {
    /** A launch whose screen shows a spinner that never stops, as the platform tells it, or as it did not. */
    const turning = async (said: string | undefined) => {
      const device = new FakeDevice();
      if (said !== undefined)
        Object.assign(device, {
          platformScreen: {
            ...device.platformScreen,
            settling: () => ({ turning: () => said, moving: () => undefined }),
          },
        });
      const shown = device.current.bind(device);
      let reads = 0;
      // where the platform says nothing, the screen changes at every read: no settle either way
      if (said === undefined)
        device.current = () => {
          const t = shown();
          return { ...t, hash: `${t.hash}+${String(reads++)}` };
        };
      return (await connect(device)).call('launch_app', { app: 'dev.appdyno.fixture' });
    };
    const named = await turning('activity_indicator');
    expect(named.structuredContent).toMatchObject({ settled: false });
    expect(named.text.split('\n')[0]).toMatch(/ \(a spinner kept turning: activity_indicator\)$/);
    expect(named.text).not.toContain('the screen may still be changing');
    const nameless = await turning('');
    expect(nameless.text.split('\n')[0]).toMatch(/ \(a spinner kept turning\)$/);
    const before = await turning(undefined);
    expect(before.text.split('\n')[0]).toMatch(/ \(the screen may still be changing\)$/);
    // the whole answer, as a client gets it, text and structured alike
    const size = (r: typeof before) => r.text.length + JSON.stringify(r.structuredContent).length;
    expect(size(nameless)).toBeLessThan(size(before));
  });

  it('names what kept the screen busy, where known', () => {
    const screen = {
      list: [{ ref: '@a', role: 'progressbar', label: 'Loading', x: 1, y: 1, flags: [] }],
    } as unknown as Parameters<typeof busyReasons>[1];
    const reasons = busyReasons(
      { settle: { settled: false, ms: 3000, reads: 9, quietMs: 800 }, animationWaitMs: 240 },
      screen,
    );
    // the wait for animations was before the touch: nothing of the screen after it
    expect(reasons).toEqual([
      'the device is loaded (quiet window stretched to 800 ms)',
      'a progress indicator is showing (Loading)',
    ]);
    expect(busyReasons(undefined, { ...screen, list: [] })).toEqual([]);
  });

  it('calls a device loaded only for a window stretched past the few ms a calm one wakes late by', () => {
    const empty = { list: [] } as unknown as Parameters<typeof busyReasons>[1];
    const at = (quietMs: number) =>
      busyReasons({ settle: { settled: false, ms: 3000, reads: 9, quietMs } }, empty);
    for (const calm of [200, 201, 203, 205, 219]) expect(at(calm)).toEqual([]);
    expect(at(220)).toEqual(['the device is loaded (quiet window stretched to 220 ms)']);
  });
});

describe('failed answers', () => {
  it('carry code and hint in structured output, through a validating client', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    device.fail = new DeviceError('TIMEOUT', 'tree.get did not answer');
    const r = await call('read_screen');
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toEqual({
      text: 'TIMEOUT: tree.get did not answer\nhint: the device did not answer; read the screen and try again',
      code: 'TIMEOUT',
      hint: 'the device did not answer; read the screen and try again',
    });
    expect(r.text).toBe(r.structuredContent?.text);
  });

  it.each(['TIMEOUT', 'DEVICE_GONE', 'AGENT_UNAVAILABLE'] as const)(
    "of %s keep the driver's hint over the general one",
    async (code) => {
      const device = new FakeDevice();
      device.openError = new DeviceError(code, 'xcodebuild ended', 'the last lines of its log');
      const { call } = await connect(device);
      const r = await call('read_screen');
      expect(r.structuredContent).toEqual({
        text: `${code}: xcodebuild ended\nhint: the last lines of its log`,
        code,
        hint: 'the last lines of its log',
      });
      expect(r.text).toBe(r.structuredContent?.text);
    },
  );

  it('are refusals from anywhere in an op, with nothing written for it there', async () => {
    const op = defineOp({
      name: 'x',
      title: 'x',
      description: 'x',
      input: z.object({}),
      output: z.object({}),
      annotations: READ,
      run: () => Promise.reject(new DeviceError('DEVICE_GONE', 'it left')),
    });
    const e = await op.handler({}).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ToolError);
    expect(e).toMatchObject({
      code: 'DEVICE_GONE',
      message: expect.stringContaining('it left') as unknown,
    });
    // what is no device's failure stays what it is: the server logs it as an internal error
    const bug = defineOp({ ...op, run: () => Promise.reject(new TypeError('a bug')) });
    await expect(bug.handler({})).rejects.toBeInstanceOf(TypeError);
  });

  it('an answer says what its call fetched on the way, once', async () => {
    const op = defineOp({
      name: 'x',
      title: 'x',
      description: 'x',
      input: z.object({}),
      output: z.object({}),
      annotations: READ,
      run: () => {
        noteInAnswer('fetched a tool');
        noteInAnswer('fetched a tool');
        return Promise.resolve(reply('measured', {}));
      },
    });
    expect((await op.handler({})).blocks).toEqual([
      { type: 'text', text: 'measured' },
      { type: 'text', text: 'fetched a tool' },
    ]);
    expect(
      (await defineOp({ ...op, run: () => Promise.resolve(reply('a', {})) }).handler({})).blocks,
    ).toHaveLength(1);
  });

  it('what a step fetched on the way is said once, at the end of the answer of the steps', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    const real = device.screenshot.bind(device);
    device.screenshot = () => {
      noteInAnswer('fetched a tool');
      return real();
    };
    const r = await call('run_steps', {
      steps: [{ tool: 'take_screenshot' }, { tool: 'take_screenshot' }],
    });
    expect(r.isError).toBeUndefined();
    expect(r.text.match(/fetched a tool/g)).toHaveLength(1);
    expect(r.text.endsWith('fetched a tool')).toBe(true);
  });

  it('of the last of several steps still say which step it was and show the screen', async () => {
    const device = new FakeDevice();
    const { call } = await connect(device);
    await call('read_screen');
    const real = device.act.bind(device);
    let acts = 0;
    device.act = async (action, opts) => {
      if (++acts === 2) throw new DeviceError('TIMEOUT', 'act did not answer');
      return real(action, opts);
    };
    const r = await call('run_steps', {
      steps: [
        { tool: 'tap_screen', x: 5, y: 2390 },
        { tool: 'tap_screen', x: 6, y: 2390 },
      ],
    });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(
      /^TIMEOUT: 1\. tapped 5,2390\n2\. tap_screen failed, the rest were not run: act did not answer \(the touch may/,
    );
    expect(r.text).toMatch(/\nhint: the device did not answer; read the screen and try again$/);
    // against the screen shown last, as an action's answer is
    expect(r.text).toContain('\nscreen unchanged (3 elements)\n');
    // and whole where the call asked for the whole screen
    acts = 1;
    const whole = await call('run_steps', {
      steps: [{ tool: 'tap_screen', x: 6, y: 2390 }],
      read: 'full',
    });
    expect(whole.text).toMatch(
      /^TIMEOUT: 1\. tap_screen failed[^\n]+\nforeground: dev\.app\n3 elements: [^\n]+\n[^]*"Form"/,
    );
    expect(r.structuredContent).toMatchObject({ code: 'TIMEOUT' });
  });

  it('name a conflict at open, not "internal error"', async () => {
    const device = new FakeDevice();
    device.openError = new DeviceError(
      'AGENT_CONFLICT',
      'the Android agent could not start: UI automation is taken',
      'uiautomator (pid 7): stop it with `adb -s e shell kill 7`',
    );
    const { call } = await connect(device);
    const r = await call('read_screen');
    expect(r.isError).toBe(true);
    expect(r.text).toContain('adb -s e shell kill 7');
    expect(r.structuredContent).toMatchObject({ code: 'AGENT_CONFLICT' });
    expect(r.structuredContent?.hint).toContain('uiautomator (pid 7)');
  });

  it('carry a code for refusals of the server itself', async () => {
    const { call } = await connect(new FakeDevice(), { apps: ['dev.only'] });
    const denied = await call('launch_app', { app: 'dev.else' });
    expect(denied.structuredContent).toMatchObject({ code: 'POLICY_DENIED' });
    const words = await call('tap_screen', {});
    expect(words.structuredContent).toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it('say a policy as one, and what a device lacks as that, not as a wrong argument', async () => {
    const lacks = (): Promise<never> =>
      Promise.reject(new DeviceError('UNSUPPORTED', 'no such thing here'));
    const device = Object.assign(new FakeDevice(), { logs: lacks, crashes: lacks });
    const { call } = await connect(device, { allowHome: false, secrets: ['s3cr3t'] });
    const code = async (name: string, args: Record<string, unknown> = {}) =>
      (await call(name, args)).structuredContent?.code;
    expect(await code('press_key', { key: 'home' })).toBe('POLICY_DENIED');
    expect(await code('set_device', { name: 'clipboard', value: 'a s3cr3t b' })).toBe(
      'POLICY_DENIED',
    );
    expect(await code('read_logs')).toBe('UNSUPPORTED');
    expect(await code('read_logs', { source: 'crashes' })).toBe('UNSUPPORTED');
    expect(await code('run_flow', { action: 'stop' })).toBe('NOT_FOUND');
  });
});

describe('an answer', () => {
  it('is known by its op’s name to what calls it', async () => {
    const { ctx } = await connect();
    const call = callerOf(ctx, onFakeTime);
    const { data } = await call('read_screen', { selector: { text: 'Form' } });
    expect(data.matches[0]?.label).toBe('Form');
    // @ts-expect-error: no such key in the schema of find
    expect(data.settled).toBeUndefined();
    // @ts-expect-error: no such op
    await expect(call('nothing')).rejects.toThrow();
  });

  it('of screen holds the raw elements, with rects, parents and the refs a tap takes, only when asked', async () => {
    const { ctx } = await connect();
    const call = callerOf(ctx, onFakeTime);
    expect((await call('read_screen')).data.nodes).toBeUndefined();
    const { data } = await call('read_screen', { raw: true });
    const nodes = data.nodes ?? [];
    const form = nodes.find((n) => n.label === 'Form' || n.text === 'Form');
    expect(form?.rect).toMatchObject({
      x: expect.any(Number) as unknown,
      width: expect.any(Number) as unknown,
    });
    expect(nodes.some((n) => n.parent !== undefined && nodes[n.parent] !== undefined)).toBe(true);
    const listed = (await call('read_screen', { selector: { text: 'Form' } })).data.matches[0]?.ref;
    expect(nodes.some((n) => n.ref === listed)).toBe(true);
  });

  it('of screen raw and find hides a secret in an element id as in its words', async () => {
    const device = new FakeDevice();
    const shown = device.current.bind(device);
    device.current = () => {
      const t = shown();
      const form = t.nodes.find((n) => n.t === 'Form' || n.d === 'Form');
      if (form) form.id = 'account-user@example.test';
      return t;
    };
    const { ctx } = await connect(device, { secrets: ['user@example.test'] });
    const call = callerOf(ctx, onFakeTime);
    const raw = JSON.stringify((await call('read_screen', { raw: true })).data);
    const found = JSON.stringify((await call('read_screen', { selector: { text: 'Form' } })).data);
    for (const answer of [raw, found]) {
      expect(answer).not.toContain('user@example.test');
      expect(answer).toContain('account-•••');
    }
  });

  it('that leaves out what its schema asks for does not compile', () => {
    const op = defineOp({
      name: 'x',
      title: 'x',
      description: 'x',
      input: z.object({}),
      output: z.object({ done: z.string() }),
      annotations: READ,
      // @ts-expect-error: `done` is what the schema asks for
      run: () => Promise.resolve(reply('x', { other: 1 })),
    });
    expect(op.name).toBe('x');
  });
});

describe('a launch', () => {
  const launching = (until?: string) => {
    const device = new FakeDevice();
    const launch = vi.fn(() =>
      Promise.resolve({
        value: {
          mode: 'cold' as const,
          samples: [{ totalMs: 6_000 }],
          medianMs: 6_000,
          ...(until && { until }),
        },
        raw: '6000',
        at: '2026-11-03T00:00:00.000Z',
      }),
    );
    Object.defineProperty(device, 'measure', { value: { ...device.measure, launch } });
    return { device, launch };
  };

  it("past the system's limit is excessive, in its text and its data alike", async () => {
    const { call } = await connect(launching().device);
    const r = await call('measure_performance', { metric: 'launch' });
    expect(r.text).toContain('this session would count as a slow cold start');
    expect(r.text).toContain("the day's longest cold start 6000 ms, the limit 5000 ms");
    expect(r.structuredContent).toMatchObject({ excessive: true });
  });

  it("counted to a tool's own mark is judged by no such limit, in its text or its data", async () => {
    const { call } = await connect(launching('the first screen is read').device);
    const r = await call('measure_performance', { metric: 'launch' });
    expect(r.text).toContain('median: 6000 ms');
    expect(r.text).not.toContain('excessive');
    expect(r.structuredContent).not.toHaveProperty('excessive');
  });

  it('is asked for as many times as it is done', async () => {
    const { device, launch } = launching();
    const { call } = await connect(device);
    await call('measure_performance', { metric: 'launch', repeats: 10 });
    expect(launch.mock.calls.at(-1)).toMatchObject([expect.any(String), { repeats: 10 }]);
    // Android and a simulator do at most 10, so more is refused rather than quietly not done
    expect((await call('measure_performance', { metric: 'launch', repeats: 11 })).isError).toBe(
      true,
    );
    expect(launch).toHaveBeenCalledTimes(1);
  });
});

describe('cancellation and progress', () => {
  it('stops a long call when the client cancels, and the device hears no more of it', async () => {
    const device = new FakeDevice();
    const { client, call } = await connect(device);
    await call('read_screen');
    const abort = new AbortController();
    const waiting = client.callTool(
      { name: 'check_element', arguments: { selector: { text: 'never' }, timeoutMs: 15_000 } },
      { signal: abort.signal },
    );
    setTimeout(() => abort.abort(), 50);
    const t = Date.now();
    await expect(onFakeTime(waiting)).rejects.toThrow();
    expect(Date.now() - t).toBeLessThan(5_000);
    await vi.advanceTimersByTimeAsync(400);
    const reads = device.calls.length;
    await vi.advanceTimersByTimeAsync(700);
    expect(device.calls.length).toBe(reads);
  });

  it('tells a client that asked, and only that one', async () => {
    const device = new FakeDevice();
    const real = device.launch.bind(device);
    device.launch = async (pkg: string) => {
      reportProgress('deep in the driver');
      return real(pkg);
    };
    const { client } = await connect(device);
    const seen: (string | undefined)[] = [];
    await onFakeTime(
      client.callTool(
        { name: 'launch_app', arguments: {} },
        {
          onprogress: (p) => seen.push(p.message),
        },
      ),
    );
    expect(seen).toEqual(
      expect.arrayContaining([
        expect.stringContaining('connecting to'),
        expect.stringContaining('launching dev.app'),
        'deep in the driver',
      ]),
    );
    await expect(
      onFakeTime(client.callTool({ name: 'launch_app', arguments: {} })),
    ).resolves.toBeDefined();
  });
});
