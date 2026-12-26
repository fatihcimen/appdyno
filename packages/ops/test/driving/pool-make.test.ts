import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  joinLine,
  must,
  poolDevices,
  poolFile,
  type DeviceProvider,
  type VirtualDevices,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import {
  claim,
  DEFAULT_POLICY,
  holder,
  poolDown,
  poolRemove,
  poolStatus,
  poolUp,
  release,
  ServerContext,
  ToolError,
  type Policy,
} from '../../src/index.js';
import { checkRoom } from '../../src/pool-room.js';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

// this Mac's free memory and cores are no test's: the check itself is pool-room.test.ts's
vi.mock('../../src/pool-room.js', async (actual) => ({
  ...(await actual<typeof import('../../src/pool-room.js')>()),
  checkRoom: vi.fn(),
}));

const was = process.env.APPDYNO_STATE_DIR;
beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-pool-make-'));
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
});

const BASE = '0A000000-0000-4000-8000-000000000001';
const udid = (n: number) => `0C000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let sims: Map<string, { name: string; state: 'running' | 'stopped' }>;
let copies: number;
/** Each running emulator's AVD, by its serial. */
let emulators: Map<string, string>;

/** Simulators as `simctl` would have them: a clone is made shut down, and one deleted by hand is not found. */
const simulators: VirtualDevices = {
  kind: 'simulator',
  platform: 'ios',
  startable: () =>
    Promise.resolve(
      [...sims].map(([id, s]) => ({
        id,
        name: s.name,
        state: s.state,
        ...(s.state === 'running' && { serial: id }),
      })),
    ),
  boot: (id) => {
    must(sims.get(id), id).state = 'running';
    return Promise.resolve(id);
  },
  shutdown: (id) => {
    must(sims.get(id), id).state = 'stopped';
    return Promise.resolve();
  },
  copy: (_from, name) => {
    const id = udid(++copies);
    sims.set(id, { name, state: 'stopped' });
    return Promise.resolve(id);
  },
  remove: (id) =>
    sims.delete(id)
      ? Promise.resolve()
      : Promise.reject(new DeviceError('NOT_FOUND', `Invalid device: ${id}`)),
};

/**
 * An AVD whose copies are instances that keep nothing: running once made, gone once shut down. As the emulator's own
 * list has it, an AVD that runs is no longer among the stopped ones.
 */
const avds: VirtualDevices = {
  kind: 'emulator',
  platform: 'android',
  startable: () =>
    Promise.resolve([
      ...([...emulators.values()].includes('Pixel_9')
        ? []
        : [{ id: 'Pixel_9', name: 'Pixel_9', state: 'stopped' as const }]),
      ...[...emulators].map(([serial, avd]) => ({
        id: serial,
        name: avd,
        state: 'running' as const,
        serial,
      })),
    ]),
  boot: (id) => Promise.resolve(id),
  shutdown: (id) => {
    emulators.delete(id);
    return Promise.resolve();
  },
  copy: (from) => {
    let port = 5560;
    while (emulators.has(`emulator-${String(port)}`)) port += 2;
    emulators.set(`emulator-${String(port)}`, from);
    return Promise.resolve(`emulator-${String(port)}`);
  },
};

const providers: DeviceProvider[] = [
  {
    list: () =>
      Promise.resolve(
        [...sims]
          .filter(([, s]) => s.state === 'running')
          .map(([serial]) => ({ serial, state: 'booted', ready: true })),
      ),
    handles: (serial) => /^[0-9A-F-]{36}$/.test(serial),
    open: (serial) => new FakeDevice(serial),
    virtual: simulators,
  },
  {
    list: () =>
      Promise.resolve(
        [...emulators.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
      ),
    handles: (serial) => serial.startsWith('emulator-'),
    open: (serial) => new FakeDevice(serial),
    virtual: avds,
  },
];

const contexts: ServerContext[] = [];
const children: ChildProcess[] = [];

beforeEach(() => {
  sims = new Map([[BASE, { name: 'iPhone 17 (iOS 27.2)', state: 'stopped' }]]);
  copies = 0;
  emulators = new Map();
  rmSync(dirname(poolFile()), { recursive: true, force: true });
  vi.mocked(checkRoom).mockReset();
});

afterEach(async () => {
  for (const ctx of contexts.splice(0)) ctx.close();
  await Promise.all(
    children.splice(0).map(
      (c) =>
        new Promise((r) => {
          if (c.exitCode !== null || c.signalCode !== null) r(undefined);
          else c.once('exit', r).kill();
        }),
    ),
  );
});

function server(o: { policy?: Partial<Policy>; waitMs?: number } = {}) {
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...o.policy }, providers, {
    claims: { share: false },
    tool: 'appdyno mcp',
    defaultWaitMs: o.waitMs ?? 1_500,
  });
  contexts.push(ctx);
  return { ctx, call: opCaller(checkedOps(ctx)) };
}

/** A claim on `serial` by a live process of this test's, as a lane's would be. */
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
}

const running = () => [...sims].filter(([, s]) => s.state === 'running').map(([id]) => id);

describe('pool up', () => {
  it('makes clones of --from named appdyno-pool-N in pool.json, and boots its stopped ones before it makes more', async () => {
    const { ctx } = server();
    expect(await poolUp(ctx, { ios: { n: 2, from: 'iPhone 17' } }, false)).toEqual([
      expect.stringMatching(new RegExp(`^made ${udid(1)} from ${BASE}, up in \\d+ s$`)),
      expect.stringMatching(new RegExp(`^made ${udid(2)} from ${BASE}, up in \\d+ s$`)),
      'ios: 2 up',
    ]);
    const made = { platform: 'ios', from: BASE, made: expect.any(String) as unknown };
    expect(poolDevices()).toEqual([
      { serial: udid(1), name: 'appdyno-pool-1', ...made },
      { serial: udid(2), name: 'appdyno-pool-2', ...made },
    ]);
    expect(vi.mocked(checkRoom)).toHaveBeenLastCalledWith({ ios: 2 }, 0, '--force');
    expect(await poolDown(ctx)).toBe('shut down appdyno-pool-1, appdyno-pool-2');
    expect(running()).toEqual([]);
    // the clones were kept: up again boots them, and makes one more like the others
    expect(await poolUp(ctx, { ios: { n: 3 } }, false)).toEqual([
      expect.stringMatching(new RegExp(`^appdyno-pool-1 \\(${udid(1)}\\) booted in \\d+ s$`)),
      expect.stringMatching(/^appdyno-pool-2 \(.+\) booted in \d+ s$/),
      expect.stringMatching(new RegExp(`^made ${udid(3)} from ${BASE}`)),
      'ios: 3 up',
    ]);
    vi.mocked(checkRoom).mockClear();
    expect(await poolUp(ctx, { ios: { n: 2 } }, false)).toEqual(['ios: 3 up']);
    expect(vi.mocked(checkRoom)).not.toHaveBeenCalled();
  });

  it('makes nothing past the room check, unless forced', async () => {
    const { ctx } = server();
    vi.mocked(checkRoom).mockImplementationOnce(() => {
      throw new ToolError('2 more need about 4.0 GB', 'INVALID_ARGUMENT', '--force goes past it');
    });
    await expect(poolUp(ctx, { ios: { n: 2, from: BASE } }, false)).rejects.toThrow(
      '2 more need about 4.0 GB',
    );
    expect([poolDevices(), sims.size]).toEqual([[], 1]);
    expect(await poolUp(ctx, { ios: { n: 2, from: BASE } }, true)).toContain('ios: 2 up');
    expect(vi.mocked(checkRoom)).toHaveBeenCalledTimes(1);
  });

  it('refuses a base that runs, a base of another platform, and more with nothing to copy', async () => {
    const { ctx } = server();
    await expect(poolUp(ctx, { ios: { n: 1 } }, false)).rejects.toMatchObject({
      message: 'the pool has no ios device to make more like',
      hint: '--from names the simulator to copy',
    });
    await expect(poolUp(ctx, { android: { n: 1, from: BASE } }, false)).rejects.toThrow(
      'iPhone 17 (iOS 27.2) is no android device',
    );
    must(sims.get(BASE), 'the base').state = 'running';
    await expect(poolUp(ctx, { ios: { n: 1, from: BASE } }, false)).rejects.toThrow(
      'iPhone 17 (iOS 27.2) runs: a device is copied shut down',
    );
    expect(poolDevices()).toEqual([]);
  });

  it('copies the device of the platform asked for, where a simulator and an AVD share its name', async () => {
    const { ctx } = server();
    sims.set(udid(99), { name: 'Pixel_9', state: 'stopped' });
    expect(await poolUp(ctx, { android: { n: 1, from: 'Pixel_9' } }, false)).toEqual([
      expect.stringMatching(/^made emulator-5560 from Pixel_9/),
      'android: 1 up',
    ]);
    // and refused, by its name, where it names none of that platform
    await expect(poolUp(ctx, { android: { n: 2, from: BASE } }, false)).rejects.toThrow(
      'iPhone 17 (iOS 27.2) is no android device',
    );
  });

  it("makes an AVD's instances that keep nothing, which down forgets", async () => {
    const { ctx } = server();
    expect(await poolUp(ctx, { android: { n: 2, from: 'Pixel_9' } }, false)).toEqual([
      expect.stringMatching(/^made emulator-5560 from Pixel_9, up in \d+ s$/),
      expect.stringMatching(/^made emulator-5562 from Pixel_9/),
      'android: 2 up',
    ]);
    expect(poolDevices().map((d) => [d.serial, d.platform, d.name, d.from])).toEqual([
      ['emulator-5560', 'android', 'appdyno-pool-1', 'Pixel_9'],
      ['emulator-5562', 'android', 'appdyno-pool-2', 'Pixel_9'],
    ]);
    // the AVD runs while its instances do, and is what the pool's others were made of all the same
    expect(await poolUp(ctx, { android: { n: 3, from: 'Pixel_9' } }, false)).toEqual([
      expect.stringMatching(/^made emulator-5564 from Pixel_9/),
      'android: 3 up',
    ]);
    expect(await poolDown(ctx)).toBe('shut down appdyno-pool-1, appdyno-pool-2, appdyno-pool-3');
    expect([poolDevices(), emulators.size]).toEqual([[], 0]);
  });

  it("takes an instance whose port another AVD's emulator took since for gone, and shuts that one down never", async () => {
    const { ctx } = server();
    await poolUp(ctx, { android: { n: 1, from: 'Pixel_9' } }, false);
    emulators.set('emulator-5560', 'Their_AVD');
    expect(await poolDown(ctx)).toBe('none of the pool is up');
    expect([poolDevices(), [...emulators]]).toEqual([[], [['emulator-5560', 'Their_AVD']]]);
  });
});

describe('pool up of stopped ones', () => {
  it('boots none another process holds, and says it apart from those up', async () => {
    const { ctx } = server();
    await poolUp(ctx, { ios: { n: 2, from: BASE } }, false);
    await poolDown(ctx);
    heldElsewhere(udid(1));
    expect(await poolUp(ctx, { ios: { n: 2 } }, false)).toEqual([
      expect.stringMatching(new RegExp(`^appdyno-pool-2 \\(${udid(2)}\\) booted in \\d+ s$`)),
      'ios: 1 up, 1 held by a lease',
    ]);
    expect(running()).toEqual([udid(2)]);
  });
});

describe('pool down and remove', () => {
  it('pull no device from under another process, and remove deletes only what pool.json lists', async () => {
    const { ctx } = server();
    await poolUp(ctx, { ios: { n: 2, from: BASE } }, false);
    heldElsewhere(udid(1));
    for (const command of [poolDown, poolRemove])
      await expect(command(ctx)).rejects.toMatchObject({
        code: 'DEVICE_CLAIMED',
        message: expect.stringMatching(
          /^held: appdyno-pool-1 by pid \d+ \(appdyno test\)$/,
        ) as unknown,
      });
    expect(running()).toEqual([udid(1), udid(2)]);
    for (const c of children) c.kill('SIGKILL');
    await new Promise((r) => children[0]?.once('exit', r));
    // one a person deleted by hand is gone all the same
    sims.delete(udid(2));
    expect(await poolRemove(ctx)).toBe('removed appdyno-pool-1, appdyno-pool-2');
    expect([[...sims.keys()], poolDevices()]).toEqual([[BASE], []]);
    expect(await poolRemove(ctx)).toBe('the pool has no device');
  });
});

describe('pool status', () => {
  it('says each device, who holds it, who waits in line, and this Mac', async () => {
    const { ctx } = server();
    await poolUp(ctx, { ios: { n: 2, from: BASE } }, false);
    await poolDown(ctx);
    await poolUp(ctx, { ios: { n: 1 } }, false);
    await claim(udid(1), 'appdyno test');
    const place = joinLine('pool:ios', 'appdyno mcp');
    try {
      const status = await poolStatus(ctx);
      expect(status.devices.map((d) => [d.name, d.state, d.heldBy?.pid, d.heldBy?.tool])).toEqual([
        ['appdyno-pool-1', 'running', process.pid, 'appdyno test'],
        ['appdyno-pool-2', 'stopped', undefined, undefined],
      ]);
      expect(status.waiting).toEqual([
        {
          for: 'pool:ios',
          pid: process.pid,
          tool: 'appdyno mcp',
          since: expect.any(String) as unknown,
        },
      ]);
      expect(status.host).toMatchObject({
        freeMb: expect.any(Number) as unknown,
        cores: expect.any(Number) as unknown,
      });
    } finally {
      place.leave();
      release(udid(1));
    }
  });
});

describe('a lease of a pool name', () => {
  it('boots a stopped clone, claimed as it boots, and keeps how long that took', async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await poolDown(server().ctx);
    const { ctx, call } = server();
    expect((await call('use_device', { device: 'pool:ios' })).data.serial).toBe(udid(1));
    expect([running(), holder(udid(1))?.pid]).toEqual([[udid(1)], process.pid]);
    expect(ctx.holdings.booted.get(udid(1))).toEqual(expect.any(Number));
  });

  it('makes one more like the others within --pool-max, none without it, and none under --locked', async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await server().call('use_device', { device: 'pool:ios' });
    const none = await server({ waitMs: 600 }).call('use_device', { device: 'pool:ios' });
    expect([none.data.code, sims.size]).toEqual(['DEVICE_CLAIMED', 2]);
    const locked = await server({
      policy: { poolMax: 2, locked: true, devices: /^pool/ },
    }).call('use_device', { device: 'pool:ios' });
    expect(locked.text).toContain(
      'POLICY_DENIED: making a device of the pool is off on this server: it was started with --locked',
    );
    const grown = await server({ policy: { poolMax: 2 } }).call('use_device', {
      device: 'pool:ios',
    });
    expect(grown.data.serial).toBe(udid(2));
    expect(poolDevices().map((d) => [d.name, d.from])).toEqual([
      ['appdyno-pool-1', BASE],
      ['appdyno-pool-2', BASE],
    ]);
    const most = await server({ policy: { poolMax: 2 }, waitMs: 600 }).call('use_device', {
      device: 'pool:ios',
    });
    expect([most.data.code, sims.size]).toEqual(['DEVICE_CLAIMED', 3]);
  });

  it('makes no more than --pool-max for two leases at once in two lines', async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await server().call('use_device', { device: 'pool:ios' });
    const asked = { policy: { poolMax: 2 }, waitMs: 1_000 };
    const got = await Promise.all(
      ['pool', 'pool:ios'].map((device) => server(asked).call('use_device', { device })),
    );
    expect(got.map((g) => (g.error ? g.data.code : g.data.serial)).sort()).toEqual([
      udid(2),
      'DEVICE_CLAIMED',
    ]);
    expect([sims.size, poolDevices().length]).toEqual([3, 2]);
  });
});

describe('a device of the pool named by its serial', () => {
  it('is booted where it was shut down, within the room, as a lane’s file run again names it', async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await poolDown(server().ctx);
    vi.mocked(checkRoom).mockClear();
    const { ctx, call } = server();
    expect((await call('use_device', { device: udid(1) })).data.serial).toBe(udid(1));
    expect([running(), holder(udid(1))?.pid]).toEqual([[udid(1)], process.pid]);
    expect(ctx.holdings.booted.get(udid(1))).toEqual(expect.any(Number));
    expect(vi.mocked(checkRoom)).toHaveBeenCalledWith({ ios: 1 }, 0, 'appdyno pool up --force');
  });

  it('is booted past no room, and let go; a device the pool no longer has is not booted', async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await poolDown(server().ctx);
    vi.mocked(checkRoom).mockImplementationOnce(() => {
      throw new ToolError('1 more need about 4.0 GB', 'INVALID_ARGUMENT', 'goes past it');
    });
    const refused = await server().call('use_device', { device: udid(1) });
    expect([refused.text, running(), holder(udid(1))]).toEqual([
      expect.stringContaining('1 more need about 4.0 GB') as unknown,
      [],
      undefined,
    ]);
    await poolRemove(server().ctx);
    sims.set(udid(1), { name: 'appdyno-pool-1', state: 'stopped' });
    await server().call('use_device', { device: udid(1) });
    expect(running()).toEqual([]);
  });
});

it('manage_simulator list shows the pool apart, after a person’s own', async () => {
  const { ctx, call } = server();
  await poolUp(ctx, { ios: { n: 1, from: BASE }, android: { n: 1, from: 'Pixel_9' } }, false);
  const listed = await call('manage_simulator', { action: 'list' });
  expect(listed.text.split('\n')).toEqual([
    `${BASE} "iPhone 17 (iOS 27.2)" stopped`,
    "appdyno's pool, for lanes (appdyno pool status):",
    // the platforms in their order: the emulator's instance was made first
    `${udid(1)} "appdyno-pool-2" running`,
    'emulator-5560 "Pixel_9" running',
  ]);
  expect(listed.data.devices?.map((d) => d.pool)).toEqual([undefined, true, true]);
});

describe('a copy is up once its apps are its own', () => {
  /** Each copy the driver was asked to look at, as it stood then: its state, and who held it. */
  let settles: [string, string | undefined, number | undefined][];
  /** The copies whose apps the driver finds in their base's folder, and makes their own. */
  let repairs: Set<string>;
  const look = (id: string) => {
    settles.push([id, sims.get(id)?.state, holder(id)?.pid]);
    return Promise.resolve(repairs.delete(id));
  };
  beforeEach(() => {
    settles = [];
    repairs = new Set();
    simulators.settled = look;
  });
  afterEach(() => {
    delete simulators.settled;
  });
  const madeOwn = (n: number) =>
    `appdyno-pool-${String(n)} ran its base's app and data; it was made its own`;

  it("looks at each copy at every boot, held meanwhile, and at no emulator's instance", async () => {
    const { ctx } = server();
    expect(
      await poolUp(ctx, { ios: { n: 2, from: BASE }, android: { n: 1, from: 'Pixel_9' } }, false),
    ).toEqual([
      expect.stringMatching(/^made emulator-5560 from Pixel_9/),
      'android: 1 up',
      expect.stringMatching(new RegExp(`^made ${udid(1)} from ${BASE}, up in \\d+ s$`)),
      expect.stringMatching(new RegExp(`^made ${udid(2)} from ${BASE}, up in \\d+ s$`)),
      'ios: 2 up',
    ]);
    expect([holder(udid(1)), holder(udid(2))]).toEqual([undefined, undefined]);
    // booted again by pool up, by a file run again naming it, and by a lease of the pool's name
    await poolDown(ctx);
    repairs.add(udid(1));
    // the emulator's instance was made first, as appdyno-pool-1
    expect(await poolUp(ctx, { ios: { n: 1 } }, false)).toEqual([
      expect.stringMatching(new RegExp(`^appdyno-pool-2 \\(${udid(1)}\\) booted in \\d+ s$`)),
      madeOwn(2),
      'ios: 1 up',
    ]);
    await poolDown(ctx);
    expect((await server().call('use_device', { device: udid(2) })).data.serial).toBe(udid(2));
    expect((await server().call('use_device', { device: 'pool:ios' })).data.serial).toBe(udid(1));
    expect(settles).toEqual([1, 2, 1, 2, 1].map((n) => [udid(n), 'running', process.pid]));
  });

  it('looks once at a copy that runs as it is leased or named, as one an older appdyno booted', async () => {
    delete simulators.settled;
    await poolUp(server().ctx, { ios: { n: 2, from: BASE } }, false);
    simulators.settled = look;
    repairs.add(udid(1));
    const leased = server();
    const first = await leased.call('use_device', { device: 'pool:ios' });
    expect([first.data.serial, first.text]).toEqual([
      udid(1),
      expect.stringContaining(madeOwn(1)) as unknown,
    ]);
    expect((await server().call('use_device', { device: udid(2) })).data.serial).toBe(udid(2));
    leased.ctx.close();
    const again = await server().call('use_device', { device: 'pool:ios' });
    expect([again.data.serial, again.text]).toEqual([
      udid(1),
      expect.not.stringContaining(madeOwn(1)) as unknown,
    ]);
    expect(settles).toEqual([1, 2].map((n) => [udid(n), 'running', process.pid]));
  });

  it("holds a lease's copy, and refuses one whose apps stay elsewhere, deleted and handed out to none", async () => {
    await poolUp(server().ctx, { ios: { n: 1, from: BASE } }, false);
    await server().call('use_device', { device: 'pool:ios' });
    const grown = await server({ policy: { poolMax: 2 } }).call('use_device', {
      device: 'pool:ios',
    });
    expect([grown.data.serial, settles.at(-1)]).toEqual([
      udid(2),
      [udid(2), 'running', process.pid],
    ]);
    const elsewhere = `${udid(3)} still lists dev.appdyno.fixture at /Devices/${BASE}/data, not in its own folder`;
    simulators.settled = () => Promise.reject(new DeviceError('TIMEOUT', elsewhere));
    const refused = await server({ policy: { poolMax: 3 } }).call('use_device', {
      device: 'pool:ios',
    });
    expect([refused.data.code, refused.text]).toEqual([
      'TIMEOUT',
      expect.stringContaining(`appdyno-pool-3 is deleted: ${elsewhere}`) as unknown,
    ]);
    expect([holder(udid(3)), sims.has(udid(3)), poolDevices().map((d) => d.serial)]).toEqual([
      undefined,
      false,
      [udid(1), udid(2)],
    ]);
    // the next lease is given a copy made anew, not the one refused
    delete simulators.settled;
    const next = await server({ policy: { poolMax: 3 } }).call('use_device', {
      device: 'pool:ios',
    });
    expect(next.data.serial).toBe(udid(4));
  });
});
