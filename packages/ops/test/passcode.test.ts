import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  inCall,
  keptDir,
  must,
  passcodeDir,
  pastPasscode,
  PASSCODE_CAPPED,
  PASSCODE_WRONG,
  type Device,
  type DeviceProvider,
} from '@appdyno/core';
import { DeviceError, LOCKED_HINT } from '@appdyno/protocol';
import { opCaller } from '@appdyno/testing/calls.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { fakeSecretTool as fakeTool } from '@appdyno/testing/fake-secrets.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POLICY,
  flowsFor,
  opsFor,
  ServerContext,
  WINDOW,
  type Policy,
} from '../src/index.js';
import { OPENED, passcodeTool, UNLOCKED } from '../src/passcode.js';
import { ANYWHERE } from './flow/harness.js';
import { readFlow, refuseHeldSecret } from '../src/flow/shared.js';
import { laneEnv } from '../src/flow/test-lanes.js';
import { parseFlow } from '@appdyno/flows';
import { toolStep } from '../src/flow/tool-steps.js';
import { inside, readInside } from '../src/writes.js';
import { z } from 'zod';

// the store's fakes speak the Mac's commands: on Linux the store would take its secret service's
asHost('darwin');

/** A passcode of this test's own making: a search for it finds what this test left, and nothing else. */
const random = () => `pc-${randomBytes(9).toString('base64url')}`;

type Lock = {
  locked: boolean;
  /** The passcode that opens it. */
  right: string;
  /** Keys typed on its lock screen, of every try. */
  keys: number;
  /** The driver dies after the keys. */
  crash?: boolean;
  /** Its lock screen shows a wait. */
  wait?: boolean;
};

const lockedError = (serial: string) =>
  new DeviceError('DEVICE_LOCKED', `${serial} is locked behind its passcode`, LOCKED_HINT);

/** A device with a lock; `types` is one whose driver types a passcode, by the contract of `Device.typePasscode`. */
function lockable(serial: string, right: string, types = true) {
  const device = new FakeDevice(serial);
  const lock: Lock = { locked: true, right, keys: 0 };
  const tree = device.tree.bind(device);
  Object.assign(device, {
    tree: (o?: { asItIs?: boolean }) =>
      lock.locked && !o?.asItIs ? Promise.reject(lockedError(serial)) : tree(),
  });
  if (types)
    Object.assign(device, {
      typePasscode: async (secret: () => Promise<string>) => {
        if (!lock.locked) return 'not locked';
        if (lock.wait) throw new DeviceError('DEVICE_LOCKED', 'its lock screen says to wait');
        const typed = await secret();
        lock.keys += typed.length;
        if (lock.crash) throw new DeviceError('INTERNAL', 'the agent went away');
        lock.locked = typed !== lock.right;
        return lock.locked ? 'still locked' : 'unlocked';
      },
    });
  return { device, lock };
}

function serverOf(device: FakeDevice, policy: Partial<Policy> = {}) {
  const provider: DeviceProvider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  const ctx = new ServerContext({ ...DEFAULT_POLICY, ...policy }, [provider], { app: 'dev.app' });
  return { ctx, call: opCaller(opsFor(ctx)) };
}

/** Every file under `dir`, as one text. */
const everythingIn = (dir: string): string =>
  existsSync(dir)
    ? readdirSync(dir)
        .map((f) => {
          const p = join(dir, f);
          return statSync(p).isDirectory() ? everythingIn(p) : `${p}\n${readFileSync(p, 'utf8')}`;
        })
        .join('\n')
    : '';

/**
 * The value as itself, not as a part of a longer number: the time in milliseconds kept on every Activity line holds a
 * PIN's four digits about once in a thousand runs.
 */
const itself = (value: string) =>
  new RegExp(`(?<![0-9])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9])`);

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-passcode-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
  passcodeTool(fakeTool(), join(state, 'passcode'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  passcodeTool(() => Promise.reject(new Error('no store outside a test')));
});

const SERIAL = 'phone-1';

describe('set_device passcode', () => {
  it('saves, replaces, says whether one is saved and forgets, the value in no answer', async () => {
    const right = random();
    const { call } = serverOf(lockable(SERIAL, right).device);
    const said = [
      await call('set_device', { name: 'passcode' }),
      await call('set_device', { name: 'passcode', value: right }),
      await call('set_device', { name: 'passcode', value: right }),
      await call('set_device', { name: 'passcode' }),
      await call('list_devices'),
      await call('set_device', { name: 'passcode', value: '' }),
      await call('set_device', { name: 'passcode' }),
    ];
    expect(said.map((a) => a.text.split('\n')[0])).toEqual([
      'none saved',
      `a passcode is saved for ${SERIAL}`,
      `a passcode is saved for ${SERIAL}: it replaced the one saved`,
      'saved',
      expect.stringContaining('passcode saved'),
      `the passcode of ${SERIAL} is forgotten`,
      'none saved',
    ]);
    expect(said[4]?.data).toMatchObject({ devices: [{ serial: SERIAL, passcode: true }] });
    expect(JSON.stringify(said)).not.toContain(right);
  });

  it('refuses a save and both unlocks with it off, and with --locked', async () => {
    for (const policy of [{ passcode: false }, { locked: true }]) {
      const right = random();
      const { device, lock } = lockable(SERIAL, right);
      const on = serverOf(device);
      await on.call('set_device', { name: 'passcode', value: right });
      const off = serverOf(device, policy);
      const save = await off.call('set_device', { name: 'passcode', value: random() });
      expect(save).toMatchObject({ error: true, data: { code: 'POLICY_DENIED' } });
      expect(save.text).toContain(policy.locked ? '--locked' : '--no-passcode');
      expect(await off.call('set_device', { name: 'unlock' })).toMatchObject({
        error: true,
        data: { code: 'POLICY_DENIED' },
      });
      // the lock is refused as with nothing saved, and its hint names no save and no unlock this server refuses
      const refused = await off.call('read_screen');
      expect(refused).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
      expect(refused.text).toContain(`${SERIAL} is locked behind its passcode`);
      expect(refused.text).toContain('a saved passcode is off on this server');
      expect(refused.text).not.toMatch(/set_device (passcode|unlock)/);
      // Activity keeps the hint the client read, and not the one that names a save
      const kept = everythingIn(join(state, 'activity'));
      expect(kept).toContain('a saved passcode is off on this server');
      expect(kept).not.toContain('save that with set_device passcode');
      expect(lock.keys).toBe(0);
      await on.call('set_device', { name: 'passcode', value: '' });
    }
  });
});

describe('unlocking with the saved passcode', () => {
  it('answers the explicit unlock in its four words', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    const unlock = async () => (await call('set_device', { name: 'unlock' })).text;
    expect(await unlock()).toBe('no passcode is saved for this device');
    await call('set_device', { name: 'passcode', value: right });
    expect(await unlock()).toBe(UNLOCKED);
    expect(await unlock()).toBe('not locked');
    expect(lock.keys).toBe(right.length);
  });

  it('unlocks inside the call the lock would have refused, and says so once', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    const first = await call('read_screen');
    expect(first.error).toBe(false);
    expect(first.text.split(UNLOCKED)).toHaveLength(2);
    expect((await call('read_screen')).text).not.toContain(UNLOCKED);
    // it locked itself again with no new save: the next call opens it again
    lock.locked = true;
    expect((await call('read_screen')).text.split(UNLOCKED)).toHaveLength(2);
    expect(lock.locked).toBe(false);
  });

  it('holds every picture of the device from before the driver begins until the try has ended', async () => {
    const right = random();
    const { device } = lockable(SERIAL, right);
    const typed = (device as Device).typePasscode?.bind(device);
    const seen: string[] = [];
    Object.assign(device, {
      typePasscode: async (secret: () => Promise<string>) => {
        // a picture asked for as the driver begins waits for the end of the try, a refused one too
        void pastPasscode(SERIAL).then(() => seen.push('picture'));
        await new Promise((resolve) => setTimeout(resolve, 10));
        seen.push('typed');
        return must(typed, 'the lock')(secret);
      },
    });
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    expect((await call('set_device', { name: 'unlock' })).text).toBe(UNLOCKED);
    await pastPasscode(SERIAL);
    expect(seen).toEqual(['typed', 'picture']);
  });

  it('opens it once for two calls that met the lock together', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    const both = await Promise.all([call('read_screen'), call('read_screen')]);
    expect(both.map((a) => a.error)).toEqual([false, false]);
    expect(lock.keys).toBe(right.length);
  });

  it('never unlocks for a read that is no call of a client: a watcher, a window, an audit', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { ctx, call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    const s = await ctx.session();
    await expect(s.read()).rejects.toMatchObject({ code: 'DEVICE_LOCKED' });
    await expect(s.look()).resolves.toBeDefined();
    await call('list_devices');
    expect(lock).toMatchObject({ locked: true, keys: 0 });
  });

  it('never unlocks for what a call left running once the call has answered', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { ctx, call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    lock.locked = false;
    // a watcher a call starts, as a recording's source is, reads on after the call
    let late: Promise<unknown> | undefined;
    let over: () => void = () => undefined;
    const answered = new Promise<void>((r) => (over = r));
    const tree = device.tree.bind(device);
    Object.assign(device, {
      tree: () => {
        late ??= answered.then(async () => (await ctx.session()).read());
        return tree();
      },
    });
    await call('read_screen');
    lock.locked = true;
    over();
    await expect(late).rejects.toMatchObject({ code: 'DEVICE_LOCKED' });
    expect(lock).toMatchObject({ locked: true, keys: 0 });
  });

  it("never unlocks for the Mac app's window, by its own context or by its name on a call", async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    const provider: DeviceProvider = {
      list: () => Promise.resolve([{ serial: SERIAL, state: 'device', ready: true }]),
      handles: () => true,
      open: () => device,
    };
    // a pane's action, as the window sends one: an op of the window's own context
    const window = new ServerContext(DEFAULT_POLICY, [provider], { app: 'dev.app', tool: WINDOW });
    const pane = await opCaller(opsFor(window))('read_screen');
    expect(pane).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    // and a call that says it is the window's, on any context
    const named = await inCall({ client: WINDOW }, () => call('read_screen'));
    expect(named).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    expect(lock).toMatchObject({ locked: true, keys: 0 });
    // a client's call still opens it
    expect((await call('read_screen')).text).toContain(UNLOCKED);
  });

  it('keeps the passcode and its tries for the device behind a serial, not for the serial', async () => {
    const right = random();
    const phone = (serial: string, identity: string) => {
      const made = lockable(serial, right);
      Object.assign(made.device, { identity: () => Promise.resolve(identity) });
      return { ...made, ...serverOf(made.device) };
    };
    // one phone, on its cable and over Wi-Fi
    const usb = phone('R58N123', 'R58N123XYZ');
    const wifi = phone('adb-R58N123._adb-tls-connect._tcp', 'R58N123XYZ');
    const wrong = (on: typeof usb) => on.call('set_device', { name: 'passcode', value: random() });
    await wrong(usb);
    expect((await usb.call('read_screen')).text).toContain(PASSCODE_WRONG);
    expect((await wifi.call('set_device', { name: 'passcode' })).text).toBe(
      'saved, and it did not open the device',
    );
    expect((await wifi.call('list_devices')).text).toContain('passcode saved');
    // three wrong in a row over both names, and not three for each
    await wrong(wifi);
    expect((await wifi.call('read_screen')).text).toContain(PASSCODE_WRONG);
    await wrong(usb);
    expect((await usb.call('read_screen')).text).toContain(PASSCODE_CAPPED);
    expect((await wrong(wifi)).text).toContain(PASSCODE_CAPPED);
    expect(usb.lock.keys + wifi.lock.keys).toBeGreaterThan(0);
    expect(everythingIn(join(state, 'passcode'))).toContain('"wrong":3');
    // another device on a serial that one had: it finds no passcode, and nothing is typed on it
    const next = phone('R58N123', 'ANOTHER-ONE');
    expect((await next.call('set_device', { name: 'passcode' })).text).toBe('none saved');
    expect((await next.call('list_devices')).text).not.toContain('passcode saved');
    expect((await next.call('read_screen')).text).toContain(
      'R58N123 is locked behind its passcode',
    );
    expect(next.lock.keys).toBe(0);
  });

  it('tries nothing on a device whose driver types no passcode yet', async () => {
    const right = random();
    const { call } = serverOf(lockable(SERIAL, right, false).device);
    await call('set_device', { name: 'passcode', value: right });
    const unlock = await call('set_device', { name: 'unlock' });
    expect(unlock).toMatchObject({ error: true, data: { code: 'UNSUPPORTED' } });
    expect(unlock.text).toContain('cannot type a passcode yet');
    expect((await call('read_screen')).text).toContain(`${SERIAL} is locked behind its passcode`);
    expect((await call('set_device', { name: 'passcode' })).text).toBe('saved');
    expect(everythingIn(join(state, 'passcode'))).toContain('"wrong":0');
  });

  it('tries a wrong one once, refuses at three in a row, and is cleared only by the device seen unlocked', async () => {
    const { device, lock } = lockable(SERIAL, random());
    const { call } = serverOf(device);
    const save = () => call('set_device', { name: 'passcode', value: random() });
    await save();
    const first = await call('read_screen');
    expect(first).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    expect(first.text).toContain(PASSCODE_WRONG);
    const typed = lock.keys;
    expect(typed).toBeGreaterThan(0);
    // the mark stands: neither unlock sends a key
    expect((await call('set_device', { name: 'unlock' })).text).toContain(PASSCODE_WRONG);
    expect((await call('read_screen')).text).toContain(PASSCODE_WRONG);
    expect((await call('set_device', { name: 'passcode' })).text).toBe(
      'saved, and it did not open the device',
    );
    expect(lock.keys).toBe(typed);
    // a save lifts the mark, and never the count
    await save();
    expect((await call('read_screen')).text).toContain(PASSCODE_WRONG);
    await save();
    const capped = await call('set_device', { name: 'unlock' });
    expect(capped.text).toContain(PASSCODE_CAPPED);
    // what lifts it is said with it
    expect(capped.text).toContain('set_device unlock sees it open and lifts this');
    expect(lock.keys).toBe(typed * 3);
    for (const refused of [
      await save(),
      await call('read_screen'),
      await call('set_device', { name: 'unlock' }),
    ]) {
      expect(refused).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
      expect(refused.text).toContain(PASSCODE_CAPPED);
    }
    // forgetting it lifts nothing
    await call('set_device', { name: 'passcode', value: '' });
    expect((await save()).text).toContain(PASSCODE_CAPPED);
    expect(lock.keys).toBe(typed * 3);
    expect(lock.keys).toBe(typed * 3);
    // locked still, with none saved: nothing is typed, and nothing lifted
    expect((await call('set_device', { name: 'unlock' })).error).toBe(true);
    expect((await save()).text).toContain(PASSCODE_CAPPED);
    // a person opened it by hand, and an unlock sees it so, though none is saved
    lock.locked = false;
    expect((await call('set_device', { name: 'unlock' })).text).toBe('not locked');
    expect((await save()).error).toBe(false);
    expect((await call('set_device', { name: 'passcode', value: '' })).error).toBe(false);
    expect((await call('set_device', { name: 'unlock' })).text).toBe(
      'no passcode is saved for this device',
    );
  });

  it('lifts the cap once an unlock sees the device open', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    for (let n = 0; n < 3; n++) {
      await call('set_device', { name: 'passcode', value: random() });
      await call('read_screen');
    }
    expect((await call('read_screen')).text).toContain(PASSCODE_CAPPED);
    lock.locked = false;
    expect((await call('set_device', { name: 'unlock' })).text).toBe('not locked');
    expect((await call('set_device', { name: 'passcode', value: right })).error).toBe(false);
    lock.locked = true;
    expect((await call('read_screen')).text).toContain(UNLOCKED);
  });

  it('does not try again a passcode that did not open it after a person opened the device by hand', async () => {
    const { device, lock } = lockable(SERIAL, random());
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: random() });
    expect((await call('read_screen')).text).toContain(PASSCODE_WRONG);
    const typed = lock.keys;
    lock.locked = false;
    expect((await call('set_device', { name: 'unlock' })).text).toBe('not locked');
    // the count is lifted, and the mark of the wrong one stands
    expect(everythingIn(join(state, 'passcode'))).toContain('"wrong":0');
    expect((await call('set_device', { name: 'passcode' })).text).toBe(
      'saved, and it did not open the device',
    );
    lock.locked = true;
    expect((await call('read_screen')).text).toContain(PASSCODE_WRONG);
    expect((await call('set_device', { name: 'unlock' })).text).toContain(PASSCODE_WRONG);
    expect(lock.keys).toBe(typed);
  });

  it('counts a crash between the keys as the try', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    lock.crash = true;
    expect((await call('read_screen')).error).toBe(true);
    lock.crash = false;
    const typed = lock.keys;
    // a new server finds the mark: the right passcode is not typed a second time
    const again = serverOf(device);
    expect((await again.call('read_screen')).text).toContain(PASSCODE_WRONG);
    expect((await again.call('set_device', { name: 'unlock' })).text).toContain(PASSCODE_WRONG);
    expect(lock.keys).toBe(typed);
    // saved again, it is tried again
    await again.call('set_device', { name: 'passcode', value: right });
    expect((await again.call('read_screen')).text).toContain(UNLOCKED);
  });

  it('refuses a lock screen that shows a wait without a try', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    lock.wait = true;
    expect((await call('read_screen')).text).toContain('says to wait');
    expect(lock.keys).toBe(0);
    expect((await call('set_device', { name: 'passcode' })).text).toBe('saved');
    lock.wait = false;
    expect((await call('read_screen')).text).toContain(UNLOCKED);
  });
});

describe('the value stays out of everything', () => {
  it('is in no answer, no Activity line and no file of the state folder, a driver that echoes it included', async () => {
    const right = random();
    const { device } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    const said: { error: boolean; text: string; data: unknown }[] = [
      await call('set_device', { name: 'passcode', value: right }),
    ];
    // a driver that says the value back once it has it, as a broken one could: its words are said by nobody
    Object.assign(device, {
      typePasscode: async (secret: () => Promise<string>) => {
        throw new DeviceError('INTERNAL', `could not type ${await secret()}`);
      },
    });
    said.push(await call('set_device', { name: 'unlock' }), await call('read_screen'));
    expect(said[1]).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    expect(said[1]?.text).toContain('the saved passcode could not be typed: it counts as its try');
    expect(said[2]?.text).toContain(PASSCODE_WRONG);
    said.push(await call('set_device', { name: 'preset', value: `passcode=${right}`, title: 'p' }));
    expect(said[3]).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
    expect(JSON.stringify(said)).not.toContain(right);
    const files = everythingIn(state);
    expect(files).toContain('"tool":"set_device"');
    expect(files).toContain('"args":{"name":"passcode","value":"•••"');
    expect(files).not.toContain(right);
    expect(files).not.toContain(`(${right.length} characters)`);
    expect(files).not.toContain(Buffer.from(right).toString('hex'));
  });

  it('shows a refused preset line that holds one as the same fixed text, whatever its length', async () => {
    const lines = [];
    // a PIN of 4 and a password of 10, each in its own state folder: what Activity and a report keep of the call
    for (const value of ['4821', 'pc-Xy7Qw2z']) {
      const own = mkdtempSync(join(tmpdir(), 'appdyno-preset-'));
      vi.stubEnv('APPDYNO_STATE_DIR', own);
      const { call } = serverOf(lockable(SERIAL, random()).device);
      const refused = await call('set_device', {
        name: 'preset',
        value: `dark_mode=on passcode=${value}`,
      });
      expect(refused).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
      const kept = everythingIn(join(own, 'activity'));
      expect(kept).toContain('"args":{"name":"preset","value":"passcode=•••"');
      expect(kept).not.toMatch(itself(value));
      expect(kept).not.toMatch(/\(\d+ characters\)/);
      // the line as kept, but for its time and how long it took
      lines.push(kept.replace(/^.*\n/, '').replace(/"(at|ms)":\d+/g, '"$1":0'));
    }
    expect(lines[0]).toBe(lines[1]);
    expect(lines[0]).toContain('passcode=•••');
  });

  it('refuses and masks a preset line that holds one after a comma, saves no preset of it, and reads no such flow', async () => {
    const value = 'pc4821zz';
    const { call } = serverOf(lockable(SERIAL, random()).device);
    const refused = await call('set_device', {
      name: 'preset',
      value: `dark_mode=on,passcode=${value}`,
      title: 'night',
    });
    expect(refused).toMatchObject({ error: true, data: { code: 'INVALID_ARGUMENT' } });
    expect(refused.text).toContain('a preset holds no passcode');
    // what the Mac app's Activity pane reads, and the presets' file
    const kept = everythingIn(state);
    expect(kept).toContain('"value":"passcode=•••"');
    expect(kept).not.toContain(value);
    expect(kept).not.toContain('dark_mode=on');
    expect((await call('set_device', { name: 'preset' })).text).toBe('no preset is saved');
    // in a flow's file the line is refused before the run: no record, report or log of a run has it
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-flow-'));
    const file = join(dir, 'a.flow');
    // quoted, as a value that holds an equals sign is written
    writeFileSync(file, `app dev.app\nsetting preset "dark_mode=on,passcode=${value}"\n`);
    const e = (() => {
      try {
        return readFlow(file, ANYWHERE);
      } catch (x) {
        return x as Error;
      }
    })();
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('a file holds no passcode');
    expect((e as Error).message).not.toContain(value);
  });

  it("says a driver's own refusal as it is where the passcode was not yet taken", async () => {
    const right = random();
    const { device } = lockable(SERIAL, right);
    const { call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    Object.assign(device, {
      typePasscode: () => Promise.reject(new DeviceError('DEVICE_LOCKED', 'its lock is a pattern')),
    });
    expect((await call('set_device', { name: 'unlock' })).text).toContain('its lock is a pattern');
    expect((await call('set_device', { name: 'passcode' })).text).toBe('saved');
  });

  it("is on no list of the session's secrets: no refusal and no mask tells a text that holds it from one that does not", async () => {
    const right = '5554';
    const { device, lock } = lockable('emulator-5554', right);
    const { ctx, call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    expect((await call('read_screen')).text).toContain(UNLOCKED);
    expect(lock.locked).toBe(false);
    expect(ctx.policy.secrets).toEqual([]);
    // the clipboard refuses a listed secret, and so would answer a guess: both go on it alike
    const [holds, lacks] = [
      await call('set_device', { name: 'clipboard', value: `a${right}b` }),
      await call('set_device', { name: 'clipboard', value: 'a5555b' }),
    ];
    expect(holds).toEqual(lacks);
    expect(holds.error).toBe(false);
    // an export refuses a flow that holds a listed secret: one that types the passcode's digits is no such flow
    const flow = parseFlow(`app dev.app\ntype "${right}"\n`);
    expect(() => refuseHeldSecret(flow, 'a.flow', ctx.policy.secrets)).not.toThrow();
    // digits that are also a device's name are masked nowhere
    expect((await call('list_devices')).text).toContain('emulator-5554 ');
    // a value refused as it was read masks nothing either
    expect((await call('set_device', { name: 'passcode', value: 'a\nb' })).error).toBe(true);
    expect((await call('list_devices')).text).not.toContain('•••');
    expect((await call('list_devices')).text).toContain('passcode saved');
    expect(ctx.policy.secrets).toEqual([]);
  });

  it('is in no file the lanes of a parallel run are given their secrets by', async () => {
    const right = random();
    const { device } = lockable(SERIAL, right);
    const { ctx, call } = serverOf(device, { secrets: ['a-listed-secret'] });
    await call('set_device', { name: 'passcode', value: right });
    expect((await call('read_screen')).text).toContain(UNLOCKED);
    const lanes = laneEnv(ctx);
    try {
      const given = readFileSync(lanes.env.APPDYNO_SECRETS_FILE, 'utf8');
      expect(given).toBe('a-listed-secret');
      expect(given).not.toContain(right);
    } finally {
      lanes.end();
    }
  });

  it('saves none for an iOS simulator, which has no passcode', async () => {
    const { device } = lockable(SERIAL, random());
    const { call } = serverOf(device);
    // the session is open before the device is said to be a simulator: the fake is an Android one to everything else
    expect((await call('set_device', { name: 'passcode' })).text).toBe('none saved');
    Object.assign(device, { platform: 'ios', virtual: true });
    const save = await call('set_device', { name: 'passcode', value: random() });
    expect(save).toMatchObject({ error: true, data: { code: 'UNSUPPORTED' } });
    expect(save.text).toContain('a simulator has no passcode');
    expect((await call('set_device', { name: 'passcode' })).text).toBe('none saved');
    expect(everythingIn(join(state, 'passcode'))).toBe('');
  });
});

describe('the folder the wrong tries are counted in', () => {
  it('is written by no tool, whatever folders the server was started with', () => {
    const file = join(passcodeDir(), 'emulator-5554.json');
    expect(() => inside({ writeDirs: [homedir()] }, file)).toThrow(
      /counts a saved passcode's wrong tries: no tool writes there/,
    );
    expect(() => inside({ writeDirs: [passcodeDir()] }, passcodeDir())).toThrow(/no tool writes/);
  });

  it("and neither is the folder beside it, where a phone's pairing is kept", () => {
    const pairing = join(keptDir(), 'wifi-pairing', '00008110-0000000000000001.json');
    expect(() => inside({ writeDirs: [homedir()] }, pairing)).toThrow(
      /keeps its pairings with phones: no tool reads or writes there/,
    );
    expect(() => readInside({ writeDirs: [homedir()] }, pairing)).toThrow(/no tool reads/);
  });
});

describe('a flow and a passcode', () => {
  const flow = (text: string) => {
    const file = join(mkdtempSync(join(tmpdir(), 'appdyno-flow-')), 'a.flow');
    writeFileSync(file, text);
    return file;
  };

  it('refuses a file with a passcode step before any step runs, in words without the value', async () => {
    const right = random();
    const { device } = lockable(SERIAL, right);
    device.screen = 'settings';
    const { ctx } = serverOf(device);
    const file = flow(`app dev.app\ntap text="Wi-Fi"\nsetting passcode ${right}\n`);
    const e = await flowsFor(ctx)
      .replay(file)
      .catch((x: unknown) => x as Error);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('a file holds no passcode');
    expect((e as Error).message).not.toContain(right);
    expect(device.calls.filter((c) => c.name.startsWith('act'))).toEqual([]);
    expect(everythingIn(join(state, 'passcode'))).toBe('');
  });

  it("saves nothing by a step whose name a variable gave: a name is the file's own word", async () => {
    const right = random();
    const { ctx } = serverOf(lockable(SERIAL, right).device);
    const file = flow('app dev.app\nparam WHAT\nparam VALUE\nsetting ${WHAT} ${VALUE}\n');
    const e = await flowsFor(ctx)
      .replay(file, { params: { WHAT: 'passcode', VALUE: right } })
      .catch((x: unknown) => x as Error);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).not.toContain(right);
    expect(everythingIn(join(state, 'passcode'))).toBe('');
  });

  it('runs a setting unlock step, which holds none', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const { ctx, call } = serverOf(device);
    await call('set_device', { name: 'passcode', value: right });
    expect(() => readFlow(flow('app dev.app\nsetting unlock\n'), ANYWHERE)).not.toThrow();
    await flowsFor(ctx).replay(flow('app dev.app\nsetting unlock\n'));
    expect(lock).toMatchObject({ locked: false, keys: right.length });
  });

  it('leaves a save out of a recording, and keeps an unlock', () => {
    expect(toolStep('set_device')({ name: 'passcode', value: random() }, {})).toBeUndefined();
    expect(toolStep('set_device')({ name: 'unlock' }, {})).toMatchObject({
      action: 'setting',
      args: { name: 'unlock' },
    });
  });
});

describe('nothing answers a passcode', () => {
  /** Every key a schema's answers can hold, with whether a text can stand under it. */
  const fields = (schema: unknown, at = ''): [string, unknown][] => {
    if (schema === null || typeof schema !== 'object') return [];
    return Object.entries(schema).flatMap(([k, v]) =>
      k === 'properties'
        ? Object.entries(v as Record<string, unknown>).flatMap(([name, x]) => [
            [`${at}.${name}`, x] as [string, unknown],
            ...fields(x, `${at}.${name}`),
          ])
        : fields(v, at),
    );
  };

  it('is given back by no tool called with nothing asked, no status, and nothing a report, the flight recorder or Activity keeps', async () => {
    const right = random();
    const { device, lock } = lockable(SERIAL, right);
    const kept = mkdtempSync(join(tmpdir(), 'appdyno-kept-'));
    const { ctx, call } = serverOf(device, { writeDirs: [kept] });
    const said: unknown[] = [];
    const tell = async (work: Promise<unknown>) =>
      said.push(
        await Promise.race([
          work.catch((e: unknown) => String(e)),
          new Promise((r) => setTimeout(() => r('still waiting'), 2_000)),
        ]),
      );
    for (const kind of ['report', 'flight'] as const) {
      const started = await call('record_session', {
        kind,
        action: 'start',
        ...(kind === 'report' && { dir: join(kept, 'run') }),
      });
      expect(started.error, started.text).toBe(false);
      said.push(started);
    }
    await tell(call('set_device', { name: 'passcode', value: right }));
    // the unlock is in the report and the recorder's span too
    await tell(call('read_screen'));
    expect(lock.locked).toBe(false);
    const ops = opsFor(ctx);
    // every tool as it answers with nothing asked of it: what reads by default reads, and the rest say what they take
    for (const op of Object.values(ops)) await tell(opCaller(ops)(op.name as 'read_screen', {}));
    expect(said.length).toBeGreaterThan(20);
    await tell(call('set_device', { name: 'passcode' }));
    await tell(call('record_session', { kind: 'flight', action: 'write' }));
    await tell(call('record_session', { kind: 'report', action: 'stop' }));
    const all = [JSON.stringify(said), everythingIn(state), everythingIn(kept)].join('\n');
    expect(all).toContain(UNLOCKED);
    expect(all).toContain('•••');
    expect(everythingIn(kept)).toContain('set_device');
    for (const form of [
      right,
      Buffer.from(right).toString('hex'),
      Buffer.from(right).toString('base64'),
    ])
      expect(all).not.toMatch(itself(form));
  }, 60_000);

  it('has no field in any output schema that could hold one', () => {
    const { ctx } = serverOf(new FakeDevice());
    const named = Object.values(opsFor(ctx)).flatMap((op) =>
      fields(z.toJSONSchema(op.output, { unrepresentable: 'any', io: 'input' }), op.name),
    );
    expect(named.length).toBeGreaterThan(100);
    const could = named.filter(([name]) => /pass(code|word)|\bpin\b|lock.?code/i.test(name));
    // the one field of the name says that one is saved, and can say nothing else
    expect(could).toEqual([['list_devices.devices.passcode', { type: 'boolean', const: true }]]);
  });
});

describe('a lock screen no passcode guards', () => {
  /** A device whose driver opens such a lock screen itself, as `Device.openLock` says, or finds a passcode guards it. */
  const opening = (stands: 'opened' | 'not locked' | 'passcode') => {
    const { device, lock } = lockable(SERIAL, random());
    lock.locked = stands === 'passcode';
    const opened = vi.fn(() => Promise.resolve(stands));
    Object.assign(device, { openLock: opened });
    return { device, lock, opened };
  };

  it('is opened by set_device unlock, with no passcode saved, on a server with them off too, and the answer says so', async () => {
    for (const policy of [{}, { passcode: false }]) {
      const { device, opened } = opening('opened');
      const r = await serverOf(device, policy).call('set_device', { name: 'unlock' });
      expect(r.text).toBe(OPENED);
      expect(opened).toHaveBeenCalledOnce();
    }
    expect(
      (await serverOf(opening('not locked').device).call('set_device', { name: 'unlock' })).text,
    ).toBe('not locked');
  });

  it('hands a passcode over to the saved one, and with none saved refuses in so many words', async () => {
    const { device, lock } = opening('passcode');
    const { call } = serverOf(device);
    const none = await call('set_device', { name: 'unlock' });
    expect(none).toMatchObject({ error: true, data: { code: 'DEVICE_LOCKED' } });
    expect(none.text).toContain('it is locked behind its passcode, and none is saved for it');
    expect(lock.keys).toBe(0);
    await call('set_device', { name: 'passcode', value: lock.right });
    expect((await call('set_device', { name: 'unlock' })).text).toBe(UNLOCKED);
    expect(lock.keys).toBe(lock.right.length);
  });
});
