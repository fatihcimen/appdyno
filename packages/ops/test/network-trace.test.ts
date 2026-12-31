import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall, must, type NetworkEntry, type NetworkSource } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerContext } from '../src/context.js';
import { captures } from '../src/network-capture.js';
import { DEFAULT_POLICY } from '../src/policy.js';
import { textOf, ToolError } from '../src/tool.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { checkedOps } from '@appdyno/testing/calls.js';

const POST: NetworkEntry = {
  id: 0,
  at: '2026-11-20T20:50:08.000Z',
  method: 'POST',
  url: 'https://api.fixture.test/login?token=abc',
  status: 405,
  ms: 167,
};

/**
 * An iPhone's trace as the operations see it: read only once it has ended, by `end` or its stop, which its tool takes
 * `saving` to save.
 */
function traced() {
  const way = { started: [] as unknown[], ended: 0, stopped: 0 };
  let over = false;
  let saveMs = 0;
  let saved: Promise<void> | undefined;
  const read = () =>
    over
      ? Promise.resolve({ entries: [POST] })
      : Promise.reject(new DeviceError('UNSUPPORTED', 'a trace is read when its recording ends'));
  const network: NetworkSource = {
    paths: () => Promise.resolve([{ via: 'trace', sees: 'the requests of an app' }]),
    start: (via, app, bodies) => {
      way.started.push({ via, app, bodies });
      over = false;
      saved = undefined;
      return Promise.resolve({ via, dir: 'd' });
    },
    end: () => {
      if (!saved) {
        way.ended++;
        saved = new Promise<void>((resolve) => setTimeout(resolve, saveMs)).then(() => {
          over = true;
        });
      }
      return saved;
    },
    read,
    detail: () =>
      Promise.resolve({
        requestHeaders: { Authorization: 'Bearer s3cr3t-token' },
        responseHeaders: { 'Content-Type': 'text/html' },
        requestBody: '{"password":"s3cr3t"}',
        responseBody: '<title>Fixture</title>',
      }),
    stop: async () => {
      way.stopped++;
      await network.end?.({});
      return { ...(await read()), note: 'dev.app ended with the recording, which launched it' };
    },
  };
  return { network, way, saving: (ms: number) => void (saveMs = ms) };
}

describe('capture_network by a trace', () => {
  let dir: string;
  let device: FakeDevice;
  const op = (cli = false) =>
    must(
      checkedOps(
        new ServerContext(
          { ...DEFAULT_POLICY, secrets: ['s3cr3t'], writeDirs: [dir] },
          [
            {
              list: () =>
                Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
              handles: () => true,
              open: () => device,
            },
          ],
          { app: 'dev.app', ...(cli && { storage: { remember: join(dir, 'remember') } }) },
        ),
      ).capture_network,
      'capture_network',
    );
  const call = (args: Record<string, unknown>, cli = false) => {
    const o = op(cli);
    return o.handler(o.input.parse(args)).then((r) => textOf(r.blocks));
  };
  const refusal = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(ToolError);
    return e as ToolError;
  };
  let way: ReturnType<typeof traced>['way'];
  let saving: ReturnType<typeof traced>['saving'];

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'appdyno-trace-op-')));
    vi.stubEnv('APPDYNO_STATE_DIR', join(dir, 'state'));
    // a HAR named with no folder goes under the folder the server runs in
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    device = new FakeDevice();
    const t = traced();
    way = t.way;
    saving = t.saving;
    Object.assign(device, { network: t.network });
  });

  it("is a way of the server's process, which a command line's is not", async () => {
    expect(await call({ action: 'paths' })).toMatch(
      /^trace \(best here, as no other way here lists requests and leaves the device's settings alone\): the requests of an app/,
    );
    expect(await call({ action: 'paths' }, true)).toContain(
      "trace: no: a trace records in the server's process, and a command line's ends with its command",
    );
    const e = await refusal(call({ action: 'start', via: 'trace' }, true));
    expect(e).toMatchObject({ code: 'UNSUPPORTED', hint: 'run it through appdyno mcp' });
    expect(way.started).toEqual([]);
  });

  it('is read at stop alone: read and check say so, and mock and throttle say it only reads', async () => {
    expect(await call({ action: 'start', via: 'trace', bodies: true })).toBe(
      'capturing by trace: dev.app was launched again under the recording; stop ends both and lists its requests, in about a minute',
    );
    expect(way.started).toEqual([{ via: 'trace', app: 'dev.app', bodies: true }]);
    for (const action of ['read', 'check'])
      expect((await refusal(call({ action }))).message).toMatch(
        /^a trace is read when its recording ends/,
      );
    for (const [action, what] of [
      ['mock', 'a rule'],
      ['throttle', 'a throttle'],
    ] as const) {
      const e = await refusal(
        call({
          action,
          ...(action === 'mock' ? { rules: ['a.test/x status=503'] } : { throttle: '3g' }),
        }),
      );
      expect(e.message).toBe(
        `${what} goes by the probe or appdyno's proxy, and a trace only reads`,
      );
      expect(e.hint).toContain('set_device network slow');
    }
    expect([way.ended, way.stopped]).toEqual([0, 0]);
  });

  it('writes a HAR at stop from what it ended first, its bodies there and its credentials hidden', async () => {
    await call({ action: 'start', via: 'trace', bodies: true });
    const t = await call({ action: 'stop', save: 'login' });
    expect([way.ended, way.stopped]).toEqual([1, 1]);
    expect(t).toContain('bodies: in the HAR');
    expect(t).toContain('dev.app ended with the recording, which launched it');
    const file = must(/in (\S+\.har)/.exec(t)?.[1], 'the HAR');
    const har = readFileSync(file, 'utf8');
    expect(har).toContain('<title>Fixture</title>');
    expect(har).not.toContain('s3cr3t');
    await call({ action: 'start', via: 'trace', bodies: true });
    expect(await call({ action: 'stop' })).toContain(
      'bodies: gone with the capture: stop with save keeps them in a HAR',
    );
    // a trace keeps them where asked, as the probe does
    await call({ action: 'start', via: 'trace' });
    expect(await call({ action: 'stop' })).toContain(
      'bodies: not kept: start with bodies keeps them',
    );
  });
  it("answers a stop within a client's call while the trace is saved, and the same stop made again lists it", async () => {
    saving(55_000);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      await call({ action: 'start', via: 'trace' });
      const asClient = <T>(work: () => Promise<T>) =>
        inCall({ deadline: Date.now() + 45_000 }, work);
      const first = refusal(asClient(() => call({ action: 'stop' })));
      await vi.advanceTimersByTimeAsync(45_000);
      expect(await first).toMatchObject({
        code: 'TIMEOUT',
        message: expect.stringMatching(/^the trace on .* is still being saved/) as unknown,
        hint: expect.stringMatching(/^capture_network stop again lists its requests/) as unknown,
      });
      expect(captures.read(device.serial)?.via).toBe('trace');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await asClient(() => call({ action: 'stop' }))).toMatch(/^1 of 1 from trace/);
      expect([way.ended, way.stopped]).toEqual([1, 1]);
      // a command line and the library wait for it whole
      await call({ action: 'start', via: 'trace' });
      const whole = call({ action: 'stop' });
      await vi.advanceTimersByTimeAsync(55_000);
      expect(await whole).toMatch(/^1 of 1 from trace/);
    } finally {
      vi.useRealTimers();
    }
  });
});
