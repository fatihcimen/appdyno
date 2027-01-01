import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  must,
  PUSH_NOT_ALLOWED_HINT,
  reportProgress,
  startOf,
  type AppManager,
  type DeviceEvents,
} from '@appdyno/core';
import { Adb, AndroidDevice } from '@appdyno/driver-android';
import { IosSimulatorDevice } from '@appdyno/driver-apple';
import { DeviceError } from '@appdyno/protocol';
import { DEFAULT_POLICY, readRun, ServerContext, writeMirrorFile } from '@appdyno/ops';
import { goalSends } from '../src/window-goals.js';
import { windowSends } from '../src/window-sends.js';
import { answerOf, followDevice } from '../src/follow.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

/** Why a simulator takes a type only from APNs, as the Push pane says it. */
const APNS_ONLY =
  "A simulator takes this only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal.";

describe('what a window sends to its device', () => {
  let state: string;
  beforeEach(() => {
    state = mkdtempSync(join(tmpdir(), 'appdyno-state-'));
    process.env.APPDYNO_STATE_DIR = state;
  });
  afterEach(() => rmSync(state, { recursive: true, force: true }));

  const sendsOn = (device: FakeDevice, policy = DEFAULT_POLICY) => {
    const told: Record<string, unknown>[] = [];
    const ctx = new ServerContext(policy, []);
    const sends = windowSends(ctx, device, () => ({
      tell: (m) => void told.push(m),
    }));
    /** What the window is told last of a link: its answer, once the op has given one. */
    const answer = async () => {
      // a web link no app holds waits for the browser to come in front, which this device has none of
      await expect.poll(() => told.some((m) => 'ok' in m), { timeout: 6_000 }).toBe(true);
      return must(
        told.find((m) => 'ok' in m),
        'an answer',
      );
    };
    const open = (url: string) => {
      told.length = 0;
      expect(sends.onWindow({ op: 'control', name: 'openLink', url })).toBe(true);
      return answer();
    };
    return { sends, goal: goalSends(ctx, device, sends.call), told, open, answer };
  };

  it("names the device in what an op says as it goes by its name, as the window's title does, not by its id", async () => {
    const device = Object.assign(new FakeDevice(), {
      views: () => {
        reportProgress(`connecting to ${device.serial}`);
        return Promise.resolve({ truncated: false, views: [] });
      },
    });
    const told: Record<string, unknown>[] = [];
    const sends = windowSends(
      new ServerContext(DEFAULT_POLICY, []),
      device,
      () => ({ tell: (m) => void told.push(m) }),
      undefined,
      'iPhone 17 Pro',
    );
    await sends.call('views', 'read_screen', { views: true, raw: true });
    const lines = told.map((m) => m.line).filter((l) => typeof l === 'string');
    expect(lines).toContain('Connecting to iPhone 17 Pro');
    expect(lines.join(' ')).not.toContain(device.serial);
  });

  it("opens a link by the agent's own op, and remembers it for this device", async () => {
    const device = new FakeDevice();
    const { open, sends, told } = sendsOn(device);
    expect(await open(' app://screen/form ')).toEqual({
      op: 'answer',
      name: 'openLink',
      ok: true,
      text: 'Opened app://screen/form',
      recent: ['app://screen/form'],
    });
    expect(device.calls.find((c) => c.name === 'openUrl')?.args[0]).toBe('app://screen/form');
    await open('https://example.test/item/7');
    await open('app://screen/form');
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'links' });
    await expect
      .poll(() => told)
      .toEqual([
        {
          op: 'answer',
          name: 'openLink',
          recent: ['app://screen/form', 'https://example.test/item/7'],
          apps: [],
        },
      ]);
  });

  it('starts the app fresh for a link where a person asks it to, by the same op', async () => {
    const device = new FakeDevice();
    const { sends, told, answer } = sendsOn(device);
    told.length = 0;
    const url = 'app://screen/form';
    sends.onWindow({ op: 'control', name: 'openLink', url, app: 'dev.app', restart: true });
    expect(await answer()).toMatchObject({ ok: true });
    const names = device.calls.map((c) => c.name);
    expect(names).toContain('terminate');
    expect(names.indexOf('terminate')).toBeLessThan(names.indexOf('openUrl'));
  });

  it("opens a call's link a person chose, as theirs, where an agent's asks them first", async () => {
    const device = new FakeDevice();
    const { open } = sendsOn(device);
    expect(await open('tel:5551234')).toMatchObject({ ok: true, text: 'Opened tel:5551234' });
    expect(device.calls.find((c) => c.name === 'openUrl')?.args[0]).toBe('tel:5551234');
  });

  it("says a refusal as the op does, with what to do in a person's words, and opens nothing", async () => {
    const device = new FakeDevice();
    const { open } = sendsOn(device, { ...DEFAULT_POLICY, urls: /^https:\/\/example\.test\// });
    expect(await open('https://elsewhere.test/')).toMatchObject({
      ok: false,
      text: "this link is not on this server's allow list",
      hint: 'The hub was started with a list of allowed links that leaves this one out.',
      recent: [],
    });
    expect(await open('ab')).toMatchObject({
      ok: false,
      text: expect.stringContaining('url') as unknown,
      hint: 'Nothing was done. Change it and try again.',
    });
    expect(device.calls.some((c) => c.name === 'openUrl')).toBe(false);
  });

  it("lists the pushes the device takes, with the app in front, and sends one by the agent's op", async () => {
    const device = new FakeDevice();
    const pushed: unknown[] = [];
    const routes = [
      { type: 'alert', route: 'by hand', fields: ['title', 'data'], template: '{"aps":{}}' },
      { type: 'tapped', why: 'no hand' },
    ];
    const listedFor: (string | undefined)[] = [];
    device.events = {
      pushRoutes: (app?: string) => {
        listedFor.push(app);
        return Promise.resolve(routes);
      },
      push: (app: string, push: unknown) => {
        pushed.push([app, push]);
        return Promise.resolve(`pushed to ${app}`);
      },
    } as unknown as DeviceEvents;
    const front = await device.foreground();
    const own = [{ id: front, name: 'Shop' }];
    // a UI test's runner is installed as a person's app is: it is none of theirs to push to
    const runner = { id: 'dev.appdyno.runner.xctrunner', name: 'appdyno' };
    device.apps = { listApps: () => Promise.resolve([...own, runner]) } as unknown as AppManager;
    const { sends, told, answer } = sendsOn(device);
    sends.onWindow({ op: 'control', name: 'pushes' });
    // the person's own apps come with it, for the pane to offer, and what it asked for, which none named here
    await expect
      .poll(() => told.find((m) => 'types' in m))
      .toEqual({
        op: 'answer',
        name: 'push',
        types: routes,
        // the pane names a type as the platform does: Android has no Live Activity
        platform: 'android',
        app: front,
        apps: own,
        asked: '',
      });
    told.length = 0;
    // another app named in the pane: its build may take other routes, and the pane still starts from the one in front
    sends.onWindow({ op: 'control', name: 'pushes', app: 'dev.other' });
    await expect
      .poll(() => told.find((m) => 'types' in m))
      .toMatchObject({ types: routes, app: front, asked: 'dev.other' });
    expect(listedFor).toEqual([front, 'dev.other']);
    told.length = 0;
    const args = { app: 'dev.app', type: 'alert', title: 'Order 42', data: { order: '42' } };
    expect(sends.onWindow({ op: 'control', name: 'push', args })).toBe(true);
    expect(await answer()).toMatchObject({ name: 'push', ok: true, text: 'Pushed to dev.app' });
    expect(pushed).toEqual([
      ['dev.app', { type: 'alert', title: 'Order 42', data: { order: '42' } }],
    ]);
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'push', args: { ...args, payload: '{"aps":{}}' } });
    expect(await answer()).toMatchObject({
      ok: false,
      text: 'payload replaces the fields: give one or the other',
    });
    // what the op tells an agent to do, where the pane has no words for it, is not shown
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'push', args: { app: 'dev.app', type: 'tapped' } });
    expect(await answer()).toEqual({ op: 'answer', name: 'push', ok: false, text: 'no hand' });
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'push', args: { type: 'alert', title: 'Order 42' } });
    expect(await answer()).toMatchObject({
      ok: false,
      hint: "Give the app's id, as the Apps pane lists it.",
    });
    expect(pushed).toHaveLength(1);
  });

  it('says of a push to an app not allowed notifications that none shows, as a caution', async () => {
    const device = new FakeDevice();
    device.events = {
      pushRoutes: () => Promise.resolve([{ type: 'alert', route: 'by hand', fields: [] }]),
      push: (app: string) =>
        Promise.resolve(
          `pushed to ${app} by simctl, which shows none, as it is not allowed notifications`,
        ),
    } as unknown as DeviceEvents;
    const { sends, answer } = sendsOn(device);
    sends.onWindow({ op: 'control', name: 'push', args: { app: 'dev.app', type: 'alert' } });
    expect(await answer()).toMatchObject({
      ok: true,
      caution: true,
      text: 'Sent, but no notification shows: the app has not allowed notifications',
    });
  });

  it("never offers the runner in front as the person's app, where it stands over the home screen", async () => {
    const device = new FakeDevice();
    const listedFor: (string | undefined)[] = [];
    device.events = {
      pushRoutes: (app?: string) => {
        listedFor.push(app);
        return Promise.resolve([]);
      },
    } as unknown as DeviceEvents;
    device.foreground = () => Promise.resolve('dev.appdyno.runner.xctrunner');
    const runner = { id: 'dev.appdyno.runner.xctrunner', name: 'appdyno' };
    device.apps = { listApps: () => Promise.resolve([runner]) } as unknown as AppManager;
    const { sends, told } = sendsOn(device);
    sends.onWindow({ op: 'control', name: 'pushes' });
    await expect
      .poll(() => told.find((m) => 'types' in m))
      .toEqual({
        op: 'answer',
        name: 'push',
        types: [],
        platform: 'android',
        apps: [],
        asked: '',
      });
    expect(listedFor).toEqual([undefined]);
  });

  it("says why an iPhone takes no push in a person's words, and the driver's where it has none", async () => {
    const device = new FakeDevice();
    const routes = [
      {
        type: 'alert',
        why: "a real iPhone takes a push only from Apple's servers, once a person sets APNs up with `appdyno push setup apns`: else open the app's deep link, or push to a simulator",
      },
      { type: 'tapped', why: 'nothing taps a push on an iPhone but a person: push an alert' },
      { type: 'voip', why: 'no words of ours' },
    ];
    device.events = {
      pushRoutes: () => Promise.resolve(routes),
    } as unknown as DeviceEvents;
    const { sends, told } = sendsOn(device);
    sends.onWindow({ op: 'control', name: 'pushes' });
    await expect
      .poll(
        () => (told.find((m) => 'types' in m) as { types?: { why: string }[] } | undefined)?.types,
      )
      .toEqual([
        {
          type: 'alert',
          why: "An iPhone takes a push only from Apple's servers, once APNs is set up with appdyno push setup apns in Terminal. Until then, open the app's link in Links, or send the push to a simulator.",
        },
        {
          type: 'tapped',
          why: 'Only a person taps a push on an iPhone: send an alert, then tap it on the phone.',
        },
        { type: 'voip', why: 'no words of ours' },
      ]);
  });

  it(
    "says why each type cannot go by the drivers' own reasons, in a person's words and with no tool's name, and none " +
      'a platform never has',
    async () => {
      // an emulator's routes, as its driver reads them: one app with no Firebase Messaging, and one not installed
      const adb = new Adb();
      vi.spyOn(adb, 'exec').mockImplementation((_serial: string, command: string) =>
        Promise.resolve(
          command.includes('pm path dev.shop') ? 'package:/data/app/shop/base.apk' : '',
        ),
      );
      const device = new FakeDevice();
      device.events = new AndroidDevice('emulator-5999', adb).events;
      device.apps = {
        listApps: () => Promise.resolve([{ id: 'dev.shop', name: 'Shop' }]),
      } as unknown as AppManager;
      const { sends, told } = sendsOn(device);
      const typesFor = async (app: string, on = sends) => {
        told.length = 0;
        on.onWindow({ op: 'control', name: 'pushes', app });
        await expect.poll(() => told.find((m) => 'types' in m)).toBeDefined();
        return must(
          told.find((m) => 'types' in m),
          'the types',
        ).types as {
          type: string;
          why?: string;
        }[];
      };
      const shop = await typesFor('dev.shop');
      expect(shop.map((t) => t.type)).toEqual([
        'alert',
        'background',
        'rich',
        'live_activity',
        'tapped',
      ]);
      expect(shop.find((t) => t.type === 'alert')?.why).toBe(
        'This app has no Firebase Messaging, and an Android push reaches an app only through it.',
      );
      expect((await typesFor('dev.gone')).find((t) => t.type === 'rich')?.why).toBe(
        'This app is not installed on this device.',
      );
      // a simulator's, as its driver gives them with no APNs set up
      const simulator = new FakeDevice();
      simulator.events = new IosSimulatorDevice('00000000-0000-4000-8000-000000000001').events;
      simulator.apps = device.apps;
      const onSimulator = sendsOn(simulator);
      onSimulator.sends.onWindow({ op: 'control', name: 'pushes', app: 'dev.shop' });
      await expect.poll(() => onSimulator.told.find((m) => 'types' in m)).toBeDefined();
      const sim = must(
        onSimulator.told.find((m) => 'types' in m),
        'the types',
      ).types as {
        type: string;
        why?: string;
      }[];
      expect(Object.fromEntries(sim.map((t) => [t.type, t.why ?? 'sent']))).toEqual({
        alert: 'sent',
        background: APNS_ONLY,
        rich: APNS_ONLY,
        live_activity: APNS_ONLY,
        tapped: 'A simulator taps no push itself: send an alert, then tap its banner.',
        voip: APNS_ONLY,
        widgets: APNS_ONLY,
      });
    },
  );

  it("says what a person does where a push reached nothing, in a person's words", async () => {
    const device = new FakeDevice();
    device.apps = { listApps: () => Promise.resolve([]) } as unknown as AppManager;
    device.events = {
      pushRoutes: () =>
        Promise.resolve([{ type: 'alert', route: 'by simctl', fields: ['title'], template: '{}' }]),
      push: (app: string) =>
        Promise.reject(
          new DeviceError(
            'UNSUPPORTED',
            `${app} is not allowed notifications, and is not in front: the push reached nothing`,
            PUSH_NOT_ALLOWED_HINT,
          ),
        ),
    } as unknown as DeviceEvents;
    const { sends, answer } = sendsOn(device);
    sends.onWindow({
      op: 'control',
      name: 'push',
      args: { app: 'dev.shop', type: 'alert', title: 'T' },
    });
    expect(await answer()).toMatchObject({
      ok: false,
      hint: 'Open the app and allow its notifications when it asks, then send again. Nothing can allow them on a simulator for it, and an app in front gets a push in its code all the same.',
    });
  });

  it('says where the links of an app would stand why a device cannot tell them', async () => {
    const device = new FakeDevice();
    const front = await device.foreground();
    device.apps = {
      listApps: () => Promise.resolve([{ id: front }]),
      links: () => Promise.reject(new Error("an iPhone's installed app is not read from here")),
    } as unknown as AppManager;
    const { sends, told } = sendsOn(device, DEFAULT_POLICY);
    sends.onWindow({ op: 'control', name: 'links' });
    await expect
      .poll(() => told.find((m) => 'recent' in m))
      .toMatchObject({
        suggested: [],
        linksWhy: "an iPhone's installed app is not read from here",
      });
  });

  it('says of a web link the app chosen does not open, which another app took, as a caution', async () => {
    const device = new FakeDevice();
    const front = must(await device.foreground(), 'the app in front');
    device.apps = { listApps: () => Promise.resolve([{ id: front }]) } as unknown as AppManager;
    const opens = device.openUrl.bind(device);
    device.openUrl = (url, pkg) =>
      pkg ? Promise.reject(new DeviceError('NOT_FOUND', 'no app holds it')) : opens(url);
    const { sends, answer } = sendsOn(device);
    sends.onWindow({ op: 'control', name: 'openLink', url: 'https://example.test/7', app: front });
    expect(await answer()).toMatchObject({
      ok: true,
      caution: true,
      text: expect.stringContaining('in another app') as unknown,
    });
  });

  it('opens a link in the app the pane names, the app in front first, through the policy', async () => {
    const device = new FakeDevice();
    const front = await device.foreground();
    const opens = [{ url: 'app://', kind: 'scheme' }];
    device.apps = {
      listApps: () => Promise.resolve([{ id: front }]),
      links: () => Promise.resolve(opens),
      opener: (_url: string, app?: string) => Promise.resolve(app),
    } as unknown as AppManager;
    const { sends, told, answer } = sendsOn(device, {
      ...DEFAULT_POLICY,
      apps: [must(front, 'the app in front')],
    });
    sends.onWindow({ op: 'control', name: 'links' });
    // and what that app opens, as open_link lists it, and the person's apps for the field's menu
    await expect
      .poll(() => told.find((m) => 'recent' in m))
      .toMatchObject({ app: front, suggested: opens, apps: [{ id: front }] });
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'openLink', url: 'app://screen', app: front });
    expect(await answer()).toMatchObject({ ok: true });
    expect(device.calls.find((c) => c.name === 'openUrl')?.args).toEqual(['app://screen', front]);
    told.length = 0;
    sends.onWindow({ op: 'control', name: 'openLink', url: 'app://screen', app: 'com.other' });
    expect(await answer()).toMatchObject({
      ok: false,
      text: expect.stringContaining('com.other') as unknown,
    });
    expect(device.calls.filter((c) => c.name === 'openUrl')).toHaveLength(1);
  });

  it(
    "keeps a person's push token for the app in the pane, by no op, and says it back nowhere",
    fakeTimed(async () => {
      const token = 'c0ffee'.repeat(11);
      const device = new FakeDevice();
      const kept: unknown[][] = [];
      device.events = {
        pushToken: (...args: unknown[]) => {
          if (args[1] === 'short') throw new DeviceError('INVALID_ARGUMENT', 'a token is hex');
          kept.push(args);
        },
      } as unknown as DeviceEvents;
      const seen: Record<string, unknown>[] = [];
      const off = followDevice(device.serial, { tell: (m) => seen.push(m) });
      const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
        vi.spyOn(console, level),
      );
      const { sends, told, answer } = sendsOn(device, { ...DEFAULT_POLICY, apps: ['dev.app'] });
      const keep = (m: Record<string, unknown>) => {
        told.length = 0;
        expect(sends.onWindow({ op: 'control', name: 'pushToken', ...m })).toBe(true);
        return answer();
      };
      try {
        expect(await keep({ app: ' dev.app ', token: ` ${token} `, kind: 'start' })).toEqual({
          op: 'answer',
          name: 'push',
          ok: true,
          text: "Kept dev.app's start token for this session only",
        });
        expect(kept).toEqual([['dev.app', token, 'start']]);
        // each refused, with nothing kept and the token in no answer
        const refusals = [
          await keep({ app: 'com.other', token, kind: 'device' }),
          await keep({ app: '', token, kind: 'device' }),
          await keep({ app: 'dev.app', token, kind: 'session' }),
          await keep({ app: 'dev.app', token: 'short', kind: 'device' }),
        ];
        expect(refusals.map((r) => [r.ok, r.text])).toEqual([
          [false, expect.stringContaining('com.other is not an allowed app')],
          [false, 'give the app the token is for'],
          [false, 'kind: device, activity, start, voip, widget'],
          [false, 'a token is hex'],
        ]);
        expect(kept).toHaveLength(1);
        device.events = {} as DeviceEvents;
        expect(await keep({ app: 'dev.app', token, kind: 'device' })).toMatchObject({
          ok: false,
          text: 'this device takes no token a person types',
        });
        await new Promise((r) => setTimeout(r, 600));
        expect(seen.filter((m) => m.op === 'agent' || m.op === 'activity')).toEqual([]);
        const files = readdirSync(state, { recursive: true, withFileTypes: true }).filter((f) =>
          f.isFile(),
        );
        const written = files.map((f) => readFileSync(join(f.parentPath, f.name), 'utf8'));
        const logs = logged.flatMap((spy) => spy.mock.calls.flat().map(String));
        for (const said of [JSON.stringify(told), JSON.stringify(seen), ...written, ...logs])
          expect(said).not.toContain(token);
        expect(device.calls).toEqual([]);
      } finally {
        off();
        logged.forEach((spy) => spy.mockRestore());
      }
    }),
  );

  describe("a goal's step", () => {
    /** A flow whose `fresh clear` empties the app's data, run by a step's button as Run It Again runs it. */
    const clearing = (device: FakeDevice) => {
      (device.apps as { clearData?: unknown }).clearData = (app: string) => {
        device.calls.push({ name: 'clearData', args: [app] });
        return Promise.resolve();
      };
      writeMirrorFile({
        pid: process.pid,
        started: startOf(process.pid),
        session: 's',
        serial: device.serial,
        status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
      });
      // where a goal keeps its flow: the state folder's for what tools make
      const file = join(state, 'appdyno-repro', 'repro.flow');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'app dev.app\nfresh clear\nassert text="Ana sayfa" timeoutMs=200\n');
      const { goal } = sendsOn(device, { ...DEFAULT_POLICY, asks: 'person', writeDirs: [state] });
      return () =>
        goal.call('run_flow', {
          action: 'test',
          file,
          to: join(state, 'appdyno-repro', 'replay'),
          retries: 0,
        });
    };
    /** The window's sheet, as a person answers it: `allow`, or never. */
    const sheet = (serial: string, allow?: boolean) => {
      const asked: string[] = [];
      const off = followDevice(serial, {
        tell: (m) => {
          if (m.op !== 'approval' || typeof m.id !== 'string') return;
          asked.push(String(m.doing));
          if (allow !== undefined) answerOf(serial)(m.id, allow);
        },
      });
      return { asked, off };
    };
    const cleared = (device: FakeDevice) => device.calls.some((c) => c.name === 'clearData');
    /** What the step says, and what its run kept: a run the person said no to stops the step, refused. */
    const refusal = (answer: { ok: boolean; text: string }) => {
      expect(answer).toMatchObject({
        ok: false,
        text: expect.stringMatching(/got no yes/) as unknown,
      });
      const failure = readRun(join(state, 'appdyno-repro', 'replay')).cases[0]?.attempts.at(
        -1,
      )?.failure;
      expect(failure?.code).toBe('PERMISSION_REQUIRED');
      return failure?.message;
    };

    it('asks the person in the window what it would lose, and does it on their yes alone', async () => {
      for (const allow of [false, true]) {
        const device = new FakeDevice(`emulator-${allow ? 5590 : 5592}`);
        const step = clearing(device);
        const { asked, off } = sheet(device.serial, allow);
        try {
          const answer = await step();
          expect(cleared(device)).toBe(allow);
          expect(asked).toEqual(['Clear the data of dev.app']);
          if (!allow) expect(refusal(answer)).toMatch(/was not allowed/);
        } finally {
          off();
        }
      }
    });

    it(
      'clears nothing where nobody answers',
      fakeTimed(async () => {
        const device = new FakeDevice('emulator-5594');
        const step = clearing(device);
        const { asked, off } = sheet(device.serial);
        try {
          const answer = await step();
          expect(cleared(device)).toBe(false);
          expect(asked).toEqual(['Clear the data of dev.app']);
          expect(refusal(answer)).toMatch(/was not allowed/);
        } finally {
          off();
        }
      }),
    );
  });

  it("says what an op did by the first line of its answer where it gives no word of its own, as a goal's Compare", async () => {
    const { sends } = sendsOn(new FakeDevice());
    const { answer } = await sends.call('', 'read_screen', {});
    expect(answer.ok).toBe(true);
    expect(answer.text).not.toBe('Undefined');
    expect(answer.text).toMatch(/\S/);
  });

  it('leaves a phone with nothing of this tool when its window only showed its picture', async () => {
    // no pane called an op, so no session of the window's opened: its end is the phone's all the same
    const phone = Object.assign(new FakeDevice('R58M00EXAMPLE'), {
      leaves: true,
      leave: vi.fn(() => Promise.resolve('the agent and its files taken off the phone')),
    });
    expect(await sendsOn(phone).sends.end()).toEqual([]);
    expect(phone.leave).toHaveBeenCalledTimes(1);
    // an emulator keeps its agent
    const emulator = Object.assign(new FakeDevice(), { leaves: false, leave: vi.fn() });
    await sendsOn(emulator).sends.end();
    expect(emulator.leave).not.toHaveBeenCalled();
  });

  it('leaves what is not its own to the rest of the window', () => {
    const { sends } = sendsOn(new FakeDevice());
    expect(sends.onWindow({ op: 'control', name: 'record' })).toBe(false);
    expect(sends.onWindow({ op: 'app', action: 'list' })).toBe(false);
  });

  it(
    "keeps a person's own link out of what an agent is said to do",
    fakeTimed(async () => {
      const device = new FakeDevice();
      const seen: Record<string, unknown>[] = [];
      const off = followDevice(device.serial, { tell: (m) => seen.push(m) });
      try {
        await sendsOn(device).open('app://screen/form');
        await new Promise((r) => setTimeout(r, 600));
        expect(seen.filter((m) => m.op === 'agent' || m.op === 'activity')).toEqual([]);
      } finally {
        off();
      }
    }),
  );
});
