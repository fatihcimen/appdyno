import { execFileSync, spawn } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  must,
  type AddedMedia,
  type Device,
  type DeviceProvider,
  type DeviceRecord,
  type DeviceSettings,
  type Owner,
  type SettingName,
} from '@appdyno/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeldLaunches } from '@appdyno/driver-apple';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { callerOf } from '@appdyno/testing/calls.js';

const tick = () => new Promise((r) => setTimeout(r, 1));

class Settings implements DeviceSettings {
  values: Record<string, string> = { dark_mode: 'no', text_size: '1.0', reduce_motion: 'off' };
  failNext = false;
  get = async (name: SettingName) => {
    await tick();
    return must(this.values[name], name);
  };
  set = async (name: SettingName, value: string): Promise<undefined> => {
    await tick();
    if (this.failNext) {
      this.failNext = false;
      throw new Error('broke');
    }
    this.values[name] = value;
  };
}

/** What a device added to its library, as a driver keeps it: whose it is, and each file out again but one that changed. */
class Added implements AddedMedia {
  owner: Owner | undefined;
  files: string[] = [];
  changed: string[] = [];
  private held: { owner?: Owner | undefined } | undefined;

  add(...files: string[]) {
    this.files.push(...files);
    this.held = { owner: this.owner };
  }

  holder() {
    return this.held;
  }

  takeOut() {
    const removed = this.files.filter((f) => !this.changed.includes(f));
    const left = this.files.filter((f) => this.changed.includes(f));
    this.files = [];
    this.held = undefined;
    return Promise.resolve({ removed, left });
  }
}

const withSettings = () => {
  const settings = new Settings();
  return { settings, device: Object.assign(new FakeDevice(), { settings }) };
};

function connect(device: Device, defaults: ConstructorParameters<typeof ServerContext>[2] = {}) {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, writeDirs: [tmpdir()] }, [provider], {
    app: 'dev.app',
    ...defaults,
  });
  return { ctx, call: callerOf(ctx) };
}

const startedOf = (pid: number) =>
  execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).trim();

/** A process that runs until killed, as an owner in a state file. */
function liveProcess() {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  const pid = must(child.pid, "the child's pid");
  const owner = {
    pid,
    started: startedOf(pid),
    tool: 'other agent',
    since: '2026-11-03T00:00:00Z',
  };
  const kill = async () => {
    child.kill('SIGKILL');
    await new Promise((r) => child.once('exit', r));
  };
  return { owner, kill };
}

/** An owner that is gone: what a server killed outright leaves behind. */
async function killedProcess() {
  const p = liveProcess();
  await p.kill();
  return p.owner;
}

const stateFile = (folder: string, serial: string) =>
  join(must(process.env.APPDYNO_STATE_DIR, 'APPDYNO_STATE_DIR'), folder, `${serial}.json`);

function leave(folder: string, serial: string, value: unknown) {
  const file = stateFile(folder, serial);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return file;
}

beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-lifetime-')));
});

describe('whose conditions go back', () => {
  it('leaves what a live process set: at the start of a session, at its end and on restore', async () => {
    const { settings, device } = withSettings();
    const other = liveProcess();
    try {
      settings.values.dark_mode = 'yes';
      leave('conditions', device.serial, { dark_mode: { was: 'no', owner: other.owner } });
      const { ctx, call } = connect(device, { claims: { share: false } });
      const used = await call('use_device', { device: device.serial });
      expect(used.text).not.toContain('restored');
      expect(settings.values.dark_mode).toBe('yes');
      const asked = await call('set_device', { name: 'restore' });
      expect(asked.text).toContain(`dark_mode (pid ${other.owner.pid})`);
      expect(settings.values.dark_mode).toBe('yes');
      expect(await ctx.end()).toEqual([]);
      expect(settings.values.dark_mode).toBe('yes');
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it('puts back only a dead owner’s, and says so', async () => {
    const { settings, device } = withSettings();
    const other = liveProcess();
    try {
      settings.values = { dark_mode: 'yes', text_size: '1.3', reduce_motion: 'on' };
      leave('conditions', device.serial, {
        dark_mode: { was: 'no', owner: other.owner },
        text_size: { was: '1.0', owner: await killedProcess() },
        reduce_motion: { was: 'off' },
      });
      const { ctx, call } = connect(device, { claims: { share: false } });
      const used = await call('use_device', { device: device.serial });
      expect(used.text).toContain('restored what an ended session left changed: text_size: 1.0');
      expect(settings.values).toEqual({
        dark_mode: 'yes',
        text_size: '1.0',
        reduce_motion: 'on',
      });
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it('puts back a dead owner’s for a session that shares the device too', async () => {
    const { settings, device } = withSettings();
    settings.values.dark_mode = 'yes';
    leave('conditions', device.serial, {
      dark_mode: { was: 'no', owner: await killedProcess() },
    });
    const { ctx, call } = connect(device, { claims: { share: true } });
    await call('use_device', { device: device.serial });
    expect(settings.values.dark_mode).toBe('no');
    ctx.close();
  });

  it('a command line’s change outlives a later session, and goes when asked', async () => {
    const { settings, device } = withSettings();
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 's');
    const cli = connect(device, { storage: { remember } });
    expect((await cli.call('set_device', { name: 'dark_mode', value: 'yes' })).text).toBe(
      'dark_mode: yes; it stays until restore',
    );
    expect(await cli.ctx.end()).toEqual([]);
    cli.ctx.close();
    const next = connect(device, { claims: { share: false } });
    await next.call('use_device', { device: device.serial });
    expect(settings.values.dark_mode).toBe('yes');
    expect(await next.ctx.end()).toEqual([]);
    expect(settings.values.dark_mode).toBe('yes');
    next.ctx.close();
    const later = connect(device, { storage: { remember } });
    expect((await later.call('set_device', { name: 'restore' })).text).toContain(
      'restored dark_mode: off',
    );
    expect(settings.values.dark_mode).toBe('no');
    later.ctx.close();
  });

  it('a session’s end puts back its own', async () => {
    const { settings, device } = withSettings();
    const { ctx, call } = connect(device);
    await call('set_device', { name: 'dark_mode', value: 'yes' });
    expect(await ctx.end()).toEqual([]);
    expect(settings.values.dark_mode).toBe('no');
    expect(existsSync(stateFile('conditions', device.serial))).toBe(false);
  });

  it('leaves a phone with nothing of this tool last, and only where nothing is handed on', async () => {
    const { settings, device } = withSettings();
    const seen: string[] = [];
    Object.assign(device, {
      leaves: true,
      leave: () => {
        seen.push(`left, dark_mode ${String(settings.values.dark_mode)}`);
        return Promise.resolve('the agent and its files taken off the phone');
      },
    });
    const { ctx, call } = connect(device);
    await call('read_screen');
    // a killed server would take nothing off: a phone is handed on, changed or not
    expect(ctx.leftBehind()).toEqual([device.serial]);
    await call('set_device', { name: 'dark_mode', value: 'yes' });
    expect(await ctx.end([device.serial])).toEqual([]);
    expect(seen).toEqual([]);
    expect(await ctx.end()).toEqual([]);
    expect(seen).toEqual(['left, dark_mode no']);
  });
});

/** A device's own record of what this tool changed, as a driver keeps it on the device: an entry a name. */
class Kept implements DeviceRecord {
  entries: Record<string, string> = {};
  /** Those taken off once a setting put back would be on the device's disk. */
  waited: string[] = [];
  /** How often a session's end waited for them. */
  ends = 0;
  read = () => Promise.resolve({ ...this.entries });
  write = (name: string, entry: string | undefined, settle = false) => {
    if (entry === undefined)
      this.entries = Object.fromEntries(Object.entries(this.entries).filter(([n]) => n !== name));
    else this.entries[name] = entry;
    if (entry === undefined && settle) this.waited.push(name);
    return Promise.resolve();
  };
  settled = () => {
    this.ends++;
    return Promise.resolve();
  };
}

/**
 * A device that keeps a record, on which a session set `name` and ended with no end of its own: its process killed, and
 * this Mac's state folder another one's.
 */
async function leftBehind(name: SettingName, value: string) {
  const { settings, device } = withSettings();
  const kept = new Kept();
  Object.assign(settings, { record: kept });
  const killed = connect(device, { claims: { share: false } });
  await killed.call('set_device', { name, value });
  killed.ctx.close();
  const entry = JSON.parse(must(kept.entries[name], 'its entry')) as object;
  kept.entries[name] = JSON.stringify({ ...entry, owner: await killedProcess() });
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-other-state-')));
  return { settings, device, kept, entry };
}

describe("a device's own record", () => {
  it('is written before a change, with what the device read once set, and goes once put back', async () => {
    const { settings, device } = withSettings();
    const kept = new Kept();
    const seen: string[] = [];
    const set = settings.set;
    Object.assign(settings, {
      record: kept,
      set: (name: SettingName, value: string) => {
        seen.push(...Object.keys(kept.entries));
        return set(name, value);
      },
    });
    const { ctx, call } = connect(device);
    await call('set_device', { name: 'text_size', value: '1.3' });
    expect(seen).toEqual(['text_size']);
    expect(JSON.parse(must(kept.entries.text_size, 'its entry'))).toMatchObject({
      was: '1.0',
      set: '1.3',
      owner: { pid: process.pid },
    });
    expect(await ctx.end()).toEqual([]);
    expect(kept.entries).toEqual({});
    expect(kept).toMatchObject({ waited: ['text_size'], ends: 1 });
  });

  it('puts back what a killed process of another state folder left, and says so once', async () => {
    const { settings, device, kept } = await leftBehind('text_size', '1.3');
    const { ctx, call } = connect(device, { claims: { share: false } });
    expect((await call('set_device', { name: 'text_size' })).text).toBe(
      'text_size: 1.0\nrestored what an ended session left changed: text_size: 1.0',
    );
    expect((await call('set_device', { name: 'text_size' })).text).toBe('text_size: 1.0');
    expect(settings.values.text_size).toBe('1.0');
    expect(kept.entries).toEqual({});
    expect(existsSync(stateFile('conditions', device.serial))).toBe(false);
    ctx.close();
  });

  it('leaves a value another hand changed since, and forgets it', async () => {
    const { settings, device, kept } = await leftBehind('text_size', '1.3');
    settings.values.text_size = '1.15';
    const { ctx, call } = connect(device, { claims: { share: false } });
    expect((await call('use_device', { device: device.serial })).text).not.toContain('restored');
    expect(settings.values.text_size).toBe('1.15');
    expect(kept.entries).toEqual({});
    // nothing put back: it goes at once
    expect(kept.waited).toEqual([]);
    expect(existsSync(stateFile('conditions', device.serial))).toBe(false);
    ctx.close();
  });

  it("leaves a live process's, and a command line's until restore", async () => {
    const { settings, device, kept, entry } = await leftBehind('text_size', '1.3');
    const other = liveProcess();
    try {
      kept.entries.text_size = JSON.stringify({ ...entry, owner: other.owner });
      kept.entries.dark_mode = JSON.stringify({ was: 'no' });
      settings.values.dark_mode = 'yes';
      const { ctx, call } = connect(device, { claims: { share: false } });
      expect((await call('use_device', { device: device.serial })).text).not.toContain('restored');
      expect(settings.values).toMatchObject({ text_size: '1.3', dark_mode: 'yes' });
      expect((await call('set_device', { name: 'restore' })).text).toBe('restored dark_mode: off');
      expect(Object.keys(kept.entries)).toEqual(['text_size']);
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it('touches nothing where the device holds none', async () => {
    const { settings, device } = withSettings();
    Object.assign(settings, { record: new Kept() });
    const set = vi.spyOn(settings, 'set');
    const { ctx, call } = connect(device, { claims: { share: false } });
    expect((await call('set_device', { name: 'text_size' })).text).toBe('text_size: 1.0');
    expect(set).not.toHaveBeenCalled();
    ctx.close();
  });

  it("leaves what another hand changed since a dead process's change in this Mac's record", async () => {
    const { settings, device } = withSettings();
    settings.values.text_size = '1.15';
    leave('conditions', device.serial, {
      text_size: { was: '1.0', set: '1.3', owner: await killedProcess() },
    });
    const { ctx, call } = connect(device, { claims: { share: false } });
    expect((await call('use_device', { device: device.serial })).text).not.toContain('restored');
    expect(settings.values.text_size).toBe('1.15');
    expect(existsSync(stateFile('conditions', device.serial))).toBe(false);
    ctx.close();
  });
});

describe('a conditions file', () => {
  it.each([
    ['cut short', '{"dark_mode":{"was":"n'],
    ['of another shape', '["x"]'],
    ['with no old value', '{"dark_mode":{}}'],
  ])('that is %s is said at the start, touches nothing and is kept', async (_, text) => {
    const { settings, device } = withSettings();
    const set = vi.spyOn(settings, 'set');
    const file = leave('conditions', device.serial, text);
    const { ctx, call } = connect(device, { claims: { share: false } });
    const used = await call('use_device', { device: device.serial });
    expect(used.text).toContain('could not restore');
    expect(used.text).toContain(`${file}.bad`);
    expect(readFileSync(`${file}.bad`, 'utf8')).toBe(text);
    expect(set).not.toHaveBeenCalled();
    await call('set_device', { name: 'dark_mode', value: 'yes' });
    expect(readFileSync(`${file}.bad`, 'utf8')).toBe(text);
    expect(await ctx.end()).toEqual([]);
    expect(settings.values.dark_mode).toBe('no');
    ctx.close();
  });

  it('is never written in place, so a process killed midway cannot cut it short', async () => {
    const { device } = withSettings();
    const { call } = connect(device);
    await call('set_device', { name: 'dark_mode', value: 'yes' });
    const file = stateFile('conditions', device.serial);
    const earlier = join(dirname(file), 'earlier');
    linkSync(file, earlier);
    const before = readFileSync(earlier, 'utf8');
    await call('set_device', { name: 'text_size', value: '1.3' });
    expect(readFileSync(earlier, 'utf8')).toBe(before);
    expect(readFileSync(file, 'utf8')).toContain('text_size');
  });
});

describe('tool calls in parallel', () => {
  it('keep every old value', async () => {
    const { settings, device } = withSettings();
    const { ctx, call } = connect(device);
    await Promise.all([
      call('set_device', { name: 'dark_mode', value: 'yes' }),
      call('set_device', { name: 'text_size', value: '1.3' }),
      call('set_device', { name: 'reduce_motion', value: 'on' }),
    ]);
    expect(await ctx.end()).toEqual([]);
    expect(settings.values).toEqual({ dark_mode: 'no', text_size: '1.0', reduce_motion: 'off' });
  });

  it('keep the old value when one of two changes to it fails', async () => {
    const { settings, device } = withSettings();
    const { ctx, call } = connect(device);
    settings.failNext = true;
    await Promise.allSettled([
      call('set_device', { name: 'dark_mode', value: 'yes' }),
      call('set_device', { name: 'dark_mode', value: 'on' }),
    ]);
    expect(settings.values.dark_mode).toBe('on');
    expect(await ctx.end()).toEqual([]);
    expect(settings.values.dark_mode).toBe('no');
  });

  it('open a device once, and clean up after it once', async () => {
    const { settings, device } = withSettings();
    const open = vi.spyOn(device, 'open');
    const set = vi.spyOn(settings, 'set');
    settings.values.dark_mode = 'yes';
    leave('conditions', device.serial, {
      dark_mode: { was: 'no', owner: await killedProcess() },
    });
    const { ctx, call } = connect(device, { claims: { share: false } });
    await Promise.all([
      call('list_devices', { selected: true }),
      call('list_devices', { selected: true }),
      call('list_devices', { selected: true }),
    ]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledTimes(1);
    ctx.close();
  });
});

describe('what a process leaves running', () => {
  const stops = { recording: vi.fn(), network: vi.fn() };
  beforeEach(() => {
    stops.recording.mockReset().mockResolvedValue({ files: [] });
    stops.network.mockReset().mockResolvedValue({ entries: [] });
  });

  const equipped = () =>
    Object.assign(new FakeDevice(), {
      holds: new HeldLaunches('emulator-5580'),
      recorder: {
        extension: 'mp4' as const,
        start: () => Promise.resolve({ id: 'r' }),
        stop: stops.recording,
      },
      network: {
        paths: () => Promise.resolve([{ via: 'bytes' as const, sees: 'bytes' }]),
        start: () => Promise.resolve({ id: 'n' }),
        read: () => Promise.resolve({ entries: [] }),
        stop: stops.network,
      },
    });

  const KINDS = [
    {
      kind: 'a recording',
      folder: 'video',
      left: { handle: { id: 'r' }, since: 'then', file: '/nowhere/a.mp4' },
      says: 'recording stopped',
      stop: () => stops.recording,
    },
    {
      kind: 'a network capture',
      folder: 'network',
      left: { via: 'bytes', since: 1, handle: { id: 'n' } },
      says: 'network capture stopped',
      stop: () => stops.network,
    },
    {
      kind: 'an open report',
      folder: 'reports',
      left: { since: 1 },
      says: 'report written',
      stop: undefined,
    },
    {
      kind: "a probe held in an app's launches",
      folder: 'sim-held',
      left: { apps: { 'dev.app': { frames: { lib: '/nowhere/SimProbe', env: {} } } } },
      says: "probes let go of this tool's launches",
      stop: undefined,
    },
  ];

  const held = (k: (typeof KINDS)[number], owner?: unknown) => ({
    ...k.left,
    ...(k.folder === 'reports' && { dir: mkdtempSync(join(tmpdir(), 'appdyno-report-')) }),
    ...(owner !== undefined && { owner }),
  });

  it.each(KINDS)('ends $kind a dead process left, and says so', async (k) => {
    const device = equipped();
    const left = held(k, await killedProcess());
    const file = leave(k.folder, device.serial, left);
    const { ctx, call } = connect(device);
    const used = await call('use_device', { device: device.serial });
    expect(used.text).toContain(k.says);
    expect(existsSync(file)).toBe(false);
    if (k.stop) expect(k.stop()).toHaveBeenCalledWith({ id: k.folder === 'video' ? 'r' : 'n' });
    if (k.folder === 'reports')
      expect(existsSync(join((left as { dir: string }).dir, 'index.html'))).toBe(true);
    ctx.close();
  });

  it.each(KINDS)('leaves $kind a live process runs, through a session and its end', async (k) => {
    const device = equipped();
    const other = liveProcess();
    try {
      const file = leave(k.folder, device.serial, held(k, other.owner));
      const { ctx, call } = connect(device);
      expect((await call('use_device', { device: device.serial })).text).not.toContain(k.says);
      expect(await ctx.end()).toEqual([]);
      expect(existsSync(file)).toBe(true);
      if (k.stop) expect(k.stop()).not.toHaveBeenCalled();
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it.each(KINDS)('leaves $kind a command line started, for its next command', async (k) => {
    const device = equipped();
    const file = leave(k.folder, device.serial, held(k));
    const { ctx, call } = connect(device);
    expect((await call('use_device', { device: device.serial })).text).not.toContain(k.says);
    expect(await ctx.end()).toEqual([]);
    expect(existsSync(file)).toBe(true);
    ctx.close();
  });

  it("lets go of a session's probes at its end, and of a command line's at restore", async () => {
    const device = equipped();
    const probe = { lib: '/nowhere/SimProbe', env: {} };
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    device.holds.hold('dev.app', 'frames', probe);
    expect(device.holds.holder()?.owner?.pid).toBe(process.pid);
    expect(await ctx.end()).toEqual([]);
    expect(device.holds.holder()).toBeUndefined();
    leave('sim-held', device.serial, { apps: { 'dev.app': { frames: probe } } });
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'let go of the frames probe in dev.app: a probe stays in its app until the app next starts',
    );
    expect(device.holds.holder()).toBeUndefined();
    ctx.close();
  });

  it('keeps the probe of a capture that still runs at restore, and lets the others go', async () => {
    const device = equipped();
    const probe = { lib: '/nowhere/NetProbe', env: {} };
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    leave('network', device.serial, { via: 'probe', since: 1, handle: { app: 'dev.app' } });
    leave('sim-held', device.serial, {
      apps: { 'dev.app': { frames: probe, network: probe }, 'dev.other': { network: probe } },
    });
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'let go of the frames probe in dev.app; the network probe in dev.other: a probe stays in its app until the app next starts\nkept the network probe in dev.app, whose capture still runs: appdyno capture-network stop ends it',
    );
    expect(device.holds.appsWith('network')).toEqual(['dev.app']);
    expect(device.holds.appsWith('frames')).toEqual([]);
    ctx.close();
  });

  it("keeps at a session's end the probe of a capture it leaves running, as a command line's", async () => {
    const device = equipped();
    const probe = { lib: '/nowhere/NetProbe', env: {} };
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    // a command line's capture: no owner, so the session's end leaves it
    leave('network', device.serial, { via: 'probe', since: 1, handle: { app: 'dev.app' } });
    device.holds.hold('dev.app', 'frames', probe);
    device.holds.hold('dev.app', 'network', probe);
    expect(device.holds.holder()?.owner?.pid).toBe(process.pid);
    expect(await ctx.end()).toEqual([]);
    expect(device.holds.appsWith('frames')).toEqual([]);
    expect(device.holds.appsWith('network')).toEqual(['dev.app']);
    // no session answers for it now: the capture's stop, or a restore once it has stopped, lets it go
    expect(device.holds.holder()?.owner).toBeUndefined();
    ctx.close();
  });

  it("takes out a session's photos and videos at its end, and a command line's at restore", async () => {
    const media = new Added();
    const device = Object.assign(new FakeDevice(), { addedMedia: media });
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    media.add('/sdcard/Pictures/appdyno/a.png');
    expect(media.holder()?.owner?.pid).toBe(process.pid);
    expect(await ctx.end()).toEqual([]);
    expect(media.files).toEqual([]);
    media.owner = undefined;
    media.add('/sdcard/Pictures/appdyno/b.png', '/sdcard/Pictures/appdyno/c.mp4');
    expect((await call('set_device', { name: 'restore' })).text).toBe(
      'took out the 2 photos and videos it added',
    );
    expect(media.holder()).toBeUndefined();
    ctx.close();
  });

  it('leaves a photo that changed since it was added, and says so at restore and at the end', async () => {
    const media = new Added();
    const device = Object.assign(new FakeDevice(), { addedMedia: media });
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    media.add('/p/a.png', '/p/b.png');
    media.changed = ['/p/b.png'];
    const r = await call('set_device', { name: 'restore' });
    const left = 'media: left /p/b.png in the library: changed since it was added';
    expect(r.text).toBe(`took out the 1 photo or video it added\ncould not restore ${left}`);
    expect(r.data.notRestored).toEqual([left]);
    media.add('/p/c.png');
    media.changed = ['/p/c.png'];
    expect(await ctx.end()).toEqual([left.replace('/p/b.png', '/p/c.png')]);
    ctx.close();
  });

  it.each([
    ['video', 'recording'],
    ['network', 'network'],
    ['reports', 'report'],
    ['recordings', 'flow recording'],
  ])('says a %s file that cannot be read, and keeps it', async (folder, what) => {
    const device = equipped();
    const file = leave(folder, device.serial, '{"cut":');
    const { ctx, call } = connect(device);
    const { text } = await call('use_device', { device: device.serial });
    expect(text).toContain(`could not restore ${what}: unreadable, kept as ${file}.bad`);
    expect(existsSync(file)).toBe(false);
    ctx.close();
  });

  it('puts the proxy of a dead process’s capture back', async () => {
    const { settings, device } = withSettings();
    settings.values.proxy = 'localhost:9090';
    const owner = await killedProcess();
    leave('network', device.serial, { via: 'proxy', since: 1, proxy: 'localhost:9090', owner });
    leave('conditions', device.serial, { proxy: { was: 'none', owner } });
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    expect(settings.values.proxy).toBe('none');
    ctx.close();
  });

  it('does not put a proxy back that a live process set', async () => {
    const { settings, device } = withSettings();
    settings.values.proxy = 'localhost:9090';
    const other = liveProcess();
    try {
      leave('network', device.serial, {
        via: 'proxy',
        since: 1,
        proxy: 'localhost:9090',
        owner: await killedProcess(),
      });
      leave('conditions', device.serial, { proxy: { was: 'none', owner: other.owner } });
      const { ctx, call } = connect(device);
      await call('use_device', { device: device.serial });
      expect(settings.values.proxy).toBe('localhost:9090');
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it('a session’s end stops its own recording and capture', async () => {
    const device = equipped();
    const { ctx, call } = connect(device);
    await call('record_session', {
      kind: 'video',
      action: 'start',
      file: join(tmpdir(), 'appdyno-own.mp4'),
    });
    await call('capture_network', { action: 'start', via: 'bytes' });
    expect(await ctx.end()).toEqual([]);
    expect(stops.recording).toHaveBeenCalledOnce();
    expect(stops.network).toHaveBeenCalledOnce();
  });

  it('a command line’s recording outlives a session, and its next command stops it', async () => {
    const device = equipped();
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 's');
    const start = connect(device, { storage: { remember } });
    await start.call('record_session', {
      kind: 'video',
      action: 'start',
      file: join(tmpdir(), 'appdyno-cli.mp4'),
    });
    start.ctx.close();
    const session = connect(device);
    await session.call('use_device', { device: device.serial });
    expect(await session.ctx.end()).toEqual([]);
    expect(stops.recording).not.toHaveBeenCalled();
    const stop = connect(device, { storage: { remember } });
    await stop.call('record_session', { kind: 'video', action: 'stop' });
    expect(stops.recording).toHaveBeenCalledOnce();
  });
});

describe('a flow recording', () => {
  const recording = (serial: string) =>
    JSON.parse(readFileSync(stateFile('recordings', serial), 'utf8')) as {
      running: boolean;
      steps: unknown[];
      owner?: { pid: number };
    };

  it('a dead process left is stopped with its steps kept', async () => {
    const device = new FakeDevice();
    await connect(device).call('run_flow', { action: 'record' });
    expect(recording(device.serial).owner?.pid).toBe(process.pid);
    const left = {
      ...recording(device.serial),
      steps: [{ action: 'launch', line: 0, args: {}, flags: [] }],
      owner: await killedProcess(),
    };
    leave('recordings', device.serial, left);
    const { ctx, call } = connect(device);
    const used = await call('use_device', { device: device.serial });
    expect(used.text).toContain('flow recording stopped');
    expect(recording(device.serial)).toMatchObject({ running: false, steps: left.steps });
    ctx.close();
  });

  it('a live process runs is left going', async () => {
    const device = new FakeDevice();
    const other = liveProcess();
    try {
      await connect(device).call('run_flow', { action: 'record' });
      leave('recordings', device.serial, { ...recording(device.serial), owner: other.owner });
      const { ctx, call } = connect(device);
      await call('use_device', { device: device.serial });
      expect(recording(device.serial).running).toBe(true);
      ctx.close();
    } finally {
      await other.kill();
    }
  });

  it('a command line started has no owner, and goes on across its commands', async () => {
    const device = new FakeDevice();
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 's');
    await connect(device, { storage: { remember } }).call('run_flow', { action: 'record' });
    expect(recording(device.serial).owner).toBeUndefined();
    const { ctx, call } = connect(device);
    await call('use_device', { device: device.serial });
    expect(recording(device.serial).running).toBe(true);
    ctx.close();
  });
});

it('closes its devices for good as it ends, or as one goes: a call still under way opens none of them again', async () => {
  const closed: string[] = [];
  const device = (serial: string) =>
    Object.assign(new FakeDevice(), {
      serial,
      close: (forGood?: boolean) => void closed.push(`${serial} ${String(forGood)}`),
    });
  const provider: DeviceProvider = {
    list: () =>
      Promise.resolve(['A', 'B'].map((serial) => ({ serial, state: 'device', ready: true }))),
    handles: () => true,
    open: device,
  };
  const ctx = new ServerContext(DEFAULT_POLICY, [provider]);
  await ctx.session('A');
  await ctx.session('B');
  await ctx.forget('A');
  expect(closed).toEqual(['A true']);
  ctx.close();
  expect(closed).toEqual(['A true', 'B true']);
});
