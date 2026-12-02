import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert, beforeAll, describe, expect, it } from 'vitest';
import {
  buildScreen,
  Devicectl,
  sleep as pause,
  type IosPhoneDevice,
  type Screen,
} from './workspace.js';
import { DeviceError } from '@appdyno/protocol';
import { loadRefusals } from '@appdyno/perf';
import { opsOn, runnerPhones } from './helpers.js';

/**
 * What a phone gives on an app signed for development, against a known cost (APPDYNO_IPHONE_UDID,
 * APPDYNO_IPHONE_FIXTURE_APP): a slow start named in its phase, retain cycles, a download, a busy core, a frozen frame.
 */
const udid = process.env.APPDYNO_IPHONE_UDID ?? '';
const fixture = process.env.APPDYNO_IPHONE_FIXTURE_APP ?? '';
const APP = 'dev.appdyno.fixture';
const SETTINGS = 'com.apple.Preferences';
const within = (read: number, known: number, share: number) => {
  expect(read).toBeGreaterThan(known * (1 - share));
  expect(read).toBeLessThan(known * (1 + share));
};

describe.skipIf(!udid || !fixture)('measures on an iPhone, on the signed fixture', () => {
  const t = opsOn(runnerPhones(), udid, APP);
  let d: IosPhoneDevice;
  const ctl = new Devicectl(udid);
  const open = async (screen: string, env?: Record<string, string>): Promise<Screen> => {
    await d.terminate(APP);
    if (env) await ctl.launch(APP, undefined, env);
    else await d.launch(APP);
    await d.openUrl(`appdyno-fixture://open/${screen}`, APP);
    await pause(1_000);
    await allowLocalNetwork();
    return buildScreen(await d.tree(), { port: d.platformScreen, appId: APP });
  };
  /**
   * The fixture's own ask for its local network, answered Allow, as the download from this Mac needs it: on iOS 27.2.1,
   * once the phone had restarted, a fixture installed anew asked within seconds of the runner's first look at it, or at
   * its first request to this Mac, and the alert took every touch after. Looked for until `withinMs` is up, else once.
   */
  const allowLocalNetwork = async (withinMs = 0) => {
    const end = Date.now() + withinMs;
    do {
      const asked = (await t.call('answer_alert', {})).text;
      if (asked.includes('appdyno fixture')) {
        console.log('allowed:', asked.slice(0, 120));
        return t.call('answer_alert', { answer: 'allow', read: 'none' });
      }
      await pause(500);
    } while (Date.now() < end);
  };
  const byId = (s: Screen, id: string) => {
    const e = s.list.find((x) => x.id === id);
    if (!e) throw new Error(`no ${id}`);
    return e;
  };

  beforeAll(async () => {
    await ctl.install(fixture);
    d = (await t.ctx.session()).device as IosPhoneDevice;
    return async () => {
      await d.terminate(APP).catch(() => undefined);
      await d.stopAgent();
      t.ctx.close();
    };
  }, 240_000);
  beforeAll(() => d.tree(), 240_000);

  it('frames: measure_performance scroll with no argument records around its swipes', async () => {
    await open('list');
    const r = await t.call('measure_performance', { metric: 'scroll', repeats: 1 });
    console.log(r.text);
    expect(r.error).toBe(false);
    const [round] = r.data.rounds;
    assert(round);
    expect(round.frames).toBeGreaterThan(30);
    expect(r.data.frozen).toBe(0);
  }, 240_000);

  it('frozen: a 1 s stall during a scroll reads as one', async () => {
    await open('list_stall');
    const r = await t.call('measure_performance', { metric: 'scroll', repeats: 1 });
    console.log(r.text);
    expect(r.error).toBe(false);
    expect(r.data.frozen).toBe(1);
  }, 240_000);

  it('frozen: measure_performance frames says it too, with how long the main thread stalled', async () => {
    await open('list_stall');
    const r = await t.call('measure_performance', {
      metric: 'frames',
      direction: 'up',
      seconds: 8,
    });
    console.log(r.text);
    expect(r.data.frozen).toBe(1);
    within(
      Number(/main thread stalled \d+ times, worst ([\d.]+) ms/.exec(r.text)?.[1]),
      1_000,
      0.25,
    );
  }, 240_000);

  it('hangs: a sleep reads blocked and a loop busy, in its function given the build’s dSYM', async () => {
    const dsym = process.env.APPDYNO_IPHONE_FIXTURE_DSYM;
    const hang = async (id: string) => {
      const s = await open('stall');
      const h = await d.measure.hangsOf(
        APP,
        5,
        async () => {
          await pause(1_000);
          await d.tap(byId(s, id), { settle: false });
        },
        dsym ? { dsym } : undefined,
      );
      console.log(id, JSON.stringify(h.causes));
      const [cause] = h.causes;
      assert(cause, 'a cause');
      return cause;
    };
    const blocked = await hang('stall_500');
    expect(blocked.kind).toBe('blocked');
    within(blocked.ms, 500, 0.15);
    const busy = await hang('stall_busy');
    expect(busy.kind).toBe('busy');
    expect(busy.cpuPercent).toBeGreaterThan(80);
    within(busy.ms, 500, 0.15);
    if (dsym) expect(busy.function).toContain('busyMainThread');
  }, 240_000);

  it('why slow: a 500 ms slow start is named in `main`, within 15 %', async () => {
    const phases = async (env?: Record<string, string>) => {
      const { startup } = (
        await d.measure.launch(APP, { mode: 'cold', repeats: 1, trace: true, ...(env && { env }) })
      ).value;
      console.log(JSON.stringify(startup));
      assert(startup);
      return startup.breakdown;
    };
    const ms = (b: Awaited<ReturnType<typeof phases>>, name: string) => {
      const phase = b.find((p) => p.reason === name);
      assert(phase, name);
      return phase.ms;
    };
    const base = await phases();
    const slow = await phases({ APPDYNO_FIXTURE_STARTUP_MS: '500' });
    within(ms(slow, 'main') - ms(base, 'main'), 500, 0.15);
    expect(slow.toSorted((a, b) => b.ms - a.ms)[0]?.reason).toBe('main');
  }, 300_000);

  it('a launch that shows no screen in 20 s refuses by name', async () => {
    await expect(
      d.measure.launch(APP, {
        mode: 'cold',
        repeats: 1,
        env: { APPDYNO_FIXTURE_STARTUP_MS: '25000' },
      }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    await d.terminate(APP).catch(() => undefined);
  }, 120_000);

  it('why slow: a system app refuses, says why, and the refusal is kept', async () => {
    const r = await t.call('measure_performance', {
      metric: 'launch',
      app: SETTINGS,
      repeats: 1,
      trace: true,
    });
    console.log(r.text);
    expect(r.error).toBe(true);
    expect(r.data.code).toBe('UNSUPPORTED');
    expect(r.text).toMatch(/get-task-allow/);
    const kept = await loadRefusals(t.measurements);
    expect(kept.find((k) => k.measure === 'launch-why')?.reason).toMatch(/get-task-allow/);
  }, 180_000);

  it('leaks: 10 retain cycles of two objects read as 20 objects, a screen with none as 0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-leaks-'));
    const s = await open('leak');
    const none = (await d.measure.heap(APP, dir)).value;
    console.log('leaks at rest', JSON.stringify(none));
    expect(none.leaks).toBe(0);
    await d.inFront(APP);
    for (let i = 0; i < 10; i++) await d.tap(byId(s, 'leak_make'), { settle: false });
    const ten = (await d.measure.heap(APP, dir)).value;
    console.log('leaks of 10 cycles', JSON.stringify(ten));
    expect(ten.leaks).toBe(20);
    expect(ten.note).toMatch(/two objects counts as two/);
  }, 240_000);

  it('leaks: a system app refuses and says what would work', async () => {
    await d.launch(SETTINGS);
    const e = await d.measure.heap(SETTINGS, tmpdir()).catch((x: unknown) => x);
    console.log(e instanceof Error ? `${e.message} / ${String((e as DeviceError).hint)}` : e);
    expect(e).toBeInstanceOf(DeviceError);
    expect((e as DeviceError).code).toBe('UNSUPPORTED');
    expect((e as DeviceError).message).toMatch(/task port/);
    expect((e as DeviceError).hint).toMatch(/signed for development/);
  }, 180_000);

  it('network: 5 MB fetched reads within 15 %, or the phone could not reach this Mac', async (ctx) => {
    const bytes = 5_000_000;
    // the first download, before the recording, is a thousand bytes: what is read is the one recorded
    let size = 1_000;
    const server = createServer((_, res) => {
      res.writeHead(200, { 'Content-Length': size, Connection: 'close' });
      res.end(Buffer.alloc(size, 7));
    });
    await new Promise<void>((r) => server.listen(0, '0.0.0.0', r));
    const lan = Object.values(networkInterfaces())
      .flat()
      .find((a) => a?.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254'));
    try {
      const port = (server.address() as AddressInfo).port;
      assert(lan, 'an address on the network');
      const s = await open('network', {
        APPDYNO_FIXTURE_FETCH_URL: `http://${lan.address}:${port}/`,
        APPDYNO_FIXTURE_NO_PROXY: '1',
      });
      // a first download, unmeasured, for the ask its request may bring
      await d.tap(byId(s, 'fetch'), { settle: false }).catch(() => undefined);
      await allowLocalNetwork(5_000);
      size = bytes;
      const n = (
        await d.measure.network(APP, 3_000, async () => {
          await d.inFront(APP);
          await d.tap(byId(s, 'fetch'), { settle: false });
        })
      ).value;
      const shown = buildScreen(await d.tree(), { port: d.platformScreen, appId: APP });
      const said = shown.list.find((e) => /^(fetched|failed)/.test(e.label))?.label ?? '';
      console.log('network', JSON.stringify(n), said);
      if (!said.startsWith('fetched')) return ctx.skip();
      expect(said).toContain(` ${bytes} `);
      within(n.rxBytes, bytes, 0.15);
      expect(n.txBytes).toBeGreaterThan(0);
    } finally {
      server.close();
    }
  }, 300_000);

  it('network: a system app is read too, attached with no debugger, or refused at once where the tool finds no process', async () => {
    // on iOS 27.2.1 with Xcode 27.2 the trace tool found no process by Power Profiler, SpringBoard by its name neither,
    // and Settings gives no task port for Leaks to find it by: refused in seconds, where it waited 240 s
    await d.terminate(SETTINGS);
    await d.launch(SETTINGS);
    const began = Date.now();
    const read = await d.measure.network(SETTINGS, 1_000).catch((e: unknown) => e);
    if (read instanceof DeviceError) {
      console.log('network of Settings refused', Date.now() - began, 'ms:', read.message);
      expect(read.code).toBe('UNSUPPORTED');
      expect(read.message).toContain('nor SpringBoard by its name');
      expect(Date.now() - began).toBeLessThan(60_000);
      return;
    }
    const n = (read as Awaited<ReturnType<typeof d.measure.network>>).value;
    console.log('network of Settings', JSON.stringify(n));
    expect(n.rxBytes).toBeGreaterThanOrEqual(0);
    expect(n.windowMs).toBeGreaterThan(0);
  }, 300_000);

  it('energy: a busy core reads clearly above an idle app, and is a reading', async () => {
    const s = await open('cpu');
    const idle = await t.call('measure_performance', {
      metric: 'snapshot',
      also: ['energy'],
      cpuWindowMs: 8_000,
    });
    // set to false below, which the compiler does not follow into the loop
    let on = true as boolean;
    await d.inFront(APP);
    await allowLocalNetwork();
    const loop = (async () => {
      while (on) {
        await d.tap(byId(s, 'cpu_load'), { settle: false }).catch(async (e: unknown) => {
          console.log('the load was not tapped:', String(e));
          await allowLocalNetwork();
        });
        await pause(3_000);
      }
    })();
    const busy = await t.call('measure_performance', {
      metric: 'snapshot',
      also: ['energy'],
      cpuWindowMs: 8_000,
    });
    on = false;
    await loop;
    console.log('energy', idle.text, '\n', busy.text);
    // a busy core that did not run says so, rather than as an energy that did not rise
    expect(busy.data.cpuPercent).toBeGreaterThan(50);
    expect(busy.data.energyModelled).toBe(false);
    expect(busy.text).toMatch(/power impact/);
    assert(idle.data.energyImpact !== undefined);
    expect(busy.data.energyImpact).toBeGreaterThan(idle.data.energyImpact * 2);
  }, 600_000);
});
