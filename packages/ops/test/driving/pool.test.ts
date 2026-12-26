import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { inCall, must, poolFile, waitersFor, type DeviceProvider } from '@appdyno/core';
import { calledOn } from '../../src/claims.js';
import { CALL_MS, WAIT_MS } from '../../src/context-options.js';
import { STANDS_MS } from '../../src/pool.js';
import { DEFAULT_POLICY, holder, ServerContext, type Policy } from '../../src/index.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';

const was = process.env.APPDYNO_STATE_DIR;
// claims and lines of their own: another test's devices are not this one's
beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-lease-'));
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
});

/** Pool devices by serial, each with its name, the booted ones listed by the fake driver beside one of no pool's. */
const POOL = { 'emulator-5560': 'pool-a', 'emulator-5562': 'pool-b', 'emulator-5564': 'pool-c' };
let booted = ['emulator-5560', 'emulator-5562'];

const provider: DeviceProvider = {
  list: () =>
    Promise.resolve(
      [...booted, 'emulator-5554'].map((serial) => ({ serial, state: 'device', ready: true })),
    ),
  handles: () => true,
  open: (serial) => new FakeDevice(serial),
};

const contexts: ServerContext[] = [];
const children: ChildProcess[] = [];

beforeEach(() => {
  booted = ['emulator-5560', 'emulator-5562'];
  mkdirSync(dirname(poolFile()), { recursive: true });
  writeFileSync(
    poolFile(),
    JSON.stringify({
      devices: Object.entries(POOL).map(([serial, name]) => ({
        serial,
        platform: 'android',
        name,
        from: 'Pixel_9',
        made: '2026-11-18T10:00:00.000Z',
      })),
    }),
  );
});

afterEach(async () => {
  for (const ctx of contexts.splice(0)) ctx.close();
  // gone before the next test: a killed process is listed for a moment more, and its claim with it
  await Promise.all(
    children.splice(0).map(
      (c) =>
        new Promise((r) => {
          if (c.exitCode !== null || c.signalCode !== null) r(undefined);
          else c.once('exit', r).kill('SIGKILL');
        }),
    ),
  );
});

function server(o: { policy?: Partial<Policy>; said?: string[]; waitMs?: number } = {}) {
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...o.policy }, [provider], {
    claims: { share: false },
    tool: 'appdyno mcp',
    defaultWaitMs: o.waitMs ?? 1_500,
    ...(o.waitMs !== undefined && { waitMs: o.waitMs }),
    ...(o.said && { say: (line: string) => o.said?.push(line) }),
  });
  contexts.push(ctx);
  return { ctx, call: opCaller(checkedOps(ctx)) };
}

/** A claim on `serial` by a live process of this test's, as another server's would be. */
function heldElsewhere(serial: string) {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  children.push(child);
  const pid = must(child.pid, "the child's pid");
  const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
  }).trim();
  const file = join(must(process.env.APPDYNO_STATE_DIR, 'the state'), 'claims', `${serial}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ pid, started, tool: 'appdyno test', since: '10:02' }));
  return child;
}

const until = async (met: () => boolean) => {
  for (let i = 0; i < 400 && !met(); i++) await new Promise((r) => setTimeout(r, 50));
  expect(met()).toBe(true);
};

describe('a pool name', () => {
  it('leases a free booted device, the same one asked again, another for a second lease here, and lists them', async () => {
    const a = server();
    const first = await a.call('use_device', { device: 'pool:android' });
    expect(first.text).toContain('selected pool:android (emulator-5560)');
    expect(first.data).toMatchObject({
      serial: 'emulator-5560',
      queuedMs: expect.any(Number) as unknown,
    });
    expect(holder('emulator-5560')).toMatchObject({ pid: process.pid, tool: 'appdyno mcp' });
    expect((await a.call('use_device', { device: 'pool:android' })).data.serial).toBe(
      'emulator-5560',
    );
    // another holder in this process is a holder all the same: a lease never takes what this one holds
    const b = server();
    expect((await b.call('use_device', { device: 'pool' })).data.serial).toBe('emulator-5562');
    const listed = await a.call('list_devices');
    expect(listed.data.devices.map((d) => [d.serial, d.pool])).toEqual([
      ['emulator-5560', { waiting: 0 }],
      ['emulator-5562', { waiting: 0 }],
      ['emulator-5554', undefined],
    ]);
    expect(listed.text).toContain('emulator-5560 device  (emulator, pool) ← selected');
  });

  it('leases a device of its own for each name given with as, the same one for a name asked again', async () => {
    const { call } = server();
    const one = await call('use_device', { device: 'pool:android', as: 'one' });
    const two = await call('use_device', { device: 'pool:android', as: 'two' });
    expect([one.data.serial, two.data.serial]).toEqual(['emulator-5560', 'emulator-5562']);
    expect((await call('use_device', { device: 'pool:android', as: 'one' })).data.serial).toBe(
      'emulator-5560',
    );
    expect((await call('use_device', { device: 'pool', as: 'two' })).text.split('\n')[0]).toBe(
      'INVALID_ARGUMENT: two holds emulator-5562 already',
    );
    expect([holder('emulator-5560')?.pid, holder('emulator-5562')?.pid]).toEqual([
      process.pid,
      process.pid,
    ]);
  });

  it('waits in line with every pool device held, first come first, saying its place', async () => {
    heldElsewhere('emulator-5560');
    const other = heldElsewhere('emulator-5562');
    const one: string[] = [];
    const two: string[] = [];
    const a = server({ said: one, waitMs: 60_000 });
    const first = a.call('use_device', { device: 'pool:android' });
    await until(() => one.length > 0);
    const second = server({ said: two, waitMs: 60_000 }).call('use_device', {
      device: 'pool:android',
    });
    await until(() => two.length > 0);
    expect(one[0]).toBe(
      'queued: 1st of 1 for pool:android; held: pool-a by pid ' +
        `${String(children[0]?.pid)} (appdyno test) since 10:02, pool-b by pid ${String(other.pid)} (appdyno test) since 10:02`,
    );
    expect(two[0]).toMatch(/^queued: 2nd of 2 for pool:android; held: pool-a by pid \d+/);
    other.kill('SIGKILL');
    const got = await first;
    expect(got.data).toMatchObject({ serial: 'emulator-5562' });
    expect(got.data.queuedMs).toBeGreaterThan(0);
    // the first has left the line: the second is first now, and takes what the first lets go
    await until(() => two.some((l) => l.startsWith('queued: 1st of 1 for pool:android')));
    a.ctx.close();
    expect((await second).data.serial).toBe('emulator-5562');
  });

  it('is refused at the end of its wait, saying the line it waited in', async () => {
    const a = server();
    // both held here, by another holder in this process
    expect([await a.ctx.lease('pool:android'), await a.ctx.lease('pool:android')].sort()).toEqual([
      'emulator-5560',
      'emulator-5562',
    ]);
    // a holder that made a call on one says when, as a refusal of a device by its serial does
    calledOn('emulator-5560');
    const late = await server({ waitMs: 600 }).call('use_device', { device: 'pool:android' });
    expect(late).toMatchObject({ error: true, data: { code: 'DEVICE_CLAIMED' } });
    expect(late.text).toContain(
      `queued: 1st of 1 for pool:android; held: pool-a by pid ${process.pid} (appdyno mcp) since `,
    );
    expect(late.text).toMatch(
      /pool-a by pid \d+ \(appdyno mcp\) since \S+, its last call \d+ seconds? ago, pool-b/,
    );
    expect(late.text).toContain(`pool-b by pid ${process.pid} (appdyno mcp)`);
    expect(late.text).toContain('ask again, or name a device');
  });

  it('says its line again only when its place or who holds what changes, not as a holder calls', async () => {
    const a = server();
    expect([await a.ctx.lease('pool:android'), await a.ctx.lease('pool:android')].sort()).toEqual([
      'emulator-5560',
      'emulator-5562',
    ]);
    // a holder's last call grows older each second, and is said once, as the line is
    calledOn('emulator-5560');
    const said: string[] = [];
    const late = await server({ said, waitMs: 2_600 }).call('use_device', {
      device: 'pool:android',
    });
    expect(late.data.code).toBe('DEVICE_CLAIMED');
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(
      /pool-a by pid \d+ \(appdyno mcp\) since \S+, its last call \d+ seconds? ago/,
    );
  });

  it('says a waiter behind one taking a device waits for it, where none is held yet', async () => {
    // the first in line is slow to list the devices, as a boot is: the second waits behind it, with nothing held
    let slow = true;
    const list = provider.list.bind(provider);
    const slowed = vi.spyOn(provider, 'list').mockImplementation(async () => {
      if (slow) await new Promise((r) => setTimeout(r, 1_200));
      return list();
    });
    try {
      const one = server({ waitMs: 20_000 });
      const first = one.call('use_device', { device: 'pool:android' });
      await new Promise((r) => setTimeout(r, 300));
      const said: string[] = [];
      const second = server({ said, waitMs: 20_000 }).call('use_device', {
        device: 'pool:android',
      });
      await until(() => said.length > 0);
      slow = false;
      // both leased before a word is judged, as a lease left waiting would hold the next test up
      const got = await Promise.all([first, second]);
      expect(got.map((r) => r.data.serial).sort()).toEqual(['emulator-5560', 'emulator-5562']);
      expect(said[0]).toBe(
        'queued: 2nd of 2 for pool:android; held: none yet, as the one ahead takes a device',
      );
    } finally {
      slowed.mockRestore();
    }
  });

  it('is refused at once with no pool, with none of it booted, with share, and off the allow list, --locked or not', async () => {
    const { call } = server();
    booted = [];
    expect((await call('use_device', { device: 'pool:android' })).text).toContain(
      'no android device of the pool is booted',
    );
    expect((await call('use_device', { device: 'pool:ios' })).text).toMatch(
      /NOT_FOUND.*the pool has no ios device.*appdyno pool up makes them/s,
    );
    booted = ['emulator-5560'];
    expect((await call('use_device', { device: 'pool', share: true })).data.code).toBe(
      'INVALID_ARGUMENT',
    );
    for (const locked of [false, true]) {
      const off = server({ policy: { devices: /^emulator-5554$/, locked } });
      expect((await off.call('use_device', { device: 'pool:android' })).data.code).toBe(
        'POLICY_DENIED',
      );
    }
    // a list that names the pool lets in the device it leases, by its serial
    const named = server({ policy: { devices: /^pool|^emulator-5554$/ } });
    expect((await named.call('use_device', { device: 'pool' })).data.serial).toBe('emulator-5560');
  });

  it('is leased once by calls at once, where it is the default device', async () => {
    const ctx = new ServerContext(DEFAULT_POLICY, [provider], {
      claims: { share: false },
      device: 'pool:android',
    });
    contexts.push(ctx);
    expect(ctx.selected).toBeUndefined();
    const sessions = await Promise.all([ctx.session(), ctx.session(), ctx.defaultSerial()]);
    expect(sessions.map((s) => (typeof s === 'string' ? s : s.device.serial))).toEqual([
      'emulator-5560',
      'emulator-5560',
      'emulator-5560',
    ]);
    expect(ctx.selected).toBe('emulator-5560');
    expect(holder('emulator-5562')).toBeUndefined();
    ctx.close();
    expect(holder('emulator-5560')).toBeUndefined();
  });
});

describe('a device named by its serial', () => {
  it('is waited for in line where a wait is given, and refused at once where none is', async () => {
    const child = heldElsewhere('emulator-5554');
    const said: string[] = [];
    const now = await server({}).call('use_device', { device: 'emulator-5554' });
    expect(now.data.code).toBe('DEVICE_CLAIMED');
    const waiting = server({ said, waitMs: 20_000 }).call('use_device', {
      device: 'emulator-5554',
    });
    await until(() => said.length > 0);
    expect(said[0]).toMatch(/^queued: 1st of 1 for emulator-5554; held: emulator-5554 by pid \d+/);
    child.kill('SIGKILL');
    expect((await waiting).data).toMatchObject({
      serial: 'emulator-5554',
      queuedMs: expect.any(Number) as unknown,
    });
  });

  /** A client's call, to be answered within its time, as a server makes one. */
  const asClient = <T>(work: () => Promise<T>) => inCall({ deadline: Date.now() + CALL_MS }, work);

  it(
    'answers a client within its time, its place in line standing for the same call made again, which takes the device',
    fakeTimed(async () => {
      const a = server();
      await a.ctx.lease('pool:android');
      await a.ctx.lease('pool:android');
      const b = server({ waitMs: 60_000 });
      const ask = () => asClient(() => b.call('use_device', { device: 'pool:android' }));
      const from = Date.now();
      const first = await ask();
      expect(Date.now() - from).toBeLessThan(60_000);
      expect(first).toMatchObject({ error: true, data: { code: 'DEVICE_CLAIMED' } });
      expect(first.text).toMatch(
        /^DEVICE_CLAIMED: queued: 1st of 1 for pool:android; held: pool-a .*; still waiting after 45 s, its place standing 15 s\nhint: make the same call again: it goes on waiting in this place$/,
      );
      const [place] = waitersFor('pool:android');
      expect(place?.owner.pid).toBe(process.pid);
      a.ctx.close();
      const second = await ask();
      expect(second.data).toMatchObject({ serial: 'emulator-5560' });
      expect(second.data.queuedMs).toBeGreaterThanOrEqual(45_000);
      expect(waitersFor('pool:android')).toEqual([]);
    }),
  );

  it(
    "waits two minutes over a client's calls where no wait is given, each call answered within its time",
    fakeTimed(async () => {
      const a = server();
      await a.ctx.lease('pool:android');
      await a.ctx.lease('pool:android');
      const ctx = new ServerContext(DEFAULT_POLICY, [provider], {
        claims: { share: false },
        tool: 'appdyno mcp',
      });
      contexts.push(ctx);
      const call = opCaller(checkedOps(ctx));
      const from = Date.now();
      const said: string[] = [];
      for (let i = 0; i < 3; i++)
        said.push((await asClient(() => call('use_device', { device: 'pool:android' }))).text);
      expect(WAIT_MS).toBe(120_000);
      expect(said[0]).toContain('still waiting after 45 s, its place standing 30 s');
      expect(said[1]).toContain('still waiting after 90 s, its place standing 30 s');
      expect(said[2]).toMatch(
        /^DEVICE_CLAIMED: queued: 1st of 1 for pool:android; held: pool-a .*\nhint: ask again, or name a device$/,
      );
      expect(Date.now() - from).toBeGreaterThanOrEqual(WAIT_MS);
      expect(Date.now() - from).toBeLessThan(WAIT_MS + CALL_MS);
    }),
  );

  it(
    'gives up a place no call comes back for, as it would hold up those behind it',
    fakeTimed(async () => {
      const a = server();
      await a.ctx.lease('pool:android');
      await a.ctx.lease('pool:android');
      const b = server({ waitMs: 600_000 });
      const late = await asClient(() => b.call('use_device', { device: 'pool:android' }));
      expect(late.text).toContain(`its place standing ${String(STANDS_MS / 1000)} s`);
      expect(waitersFor('pool:android')).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(STANDS_MS);
      expect(waitersFor('pool:android')).toEqual([]);
    }),
  );
});
