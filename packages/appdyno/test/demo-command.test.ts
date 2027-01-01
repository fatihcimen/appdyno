import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { DeviceProvider, ListedDevice, Startable } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext, type Policy } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { demoCommand, PROMPT } from '../src/demo-command.js';
import { sampleFor } from '../src/sample.js';

const SIM: ListedDevice = {
  serial: '7A2B6C1D-0000-4000-8000-0000000000AA',
  state: 'booted',
  ready: true,
  model: 'iOS simulator iPhone 17',
  name: 'iPhone 17',
};
const EMULATOR: ListedDevice = {
  serial: 'emulator-5554',
  state: 'device',
  ready: true,
  model: 'sdk_gphone64_arm64',
};
const PIXEL: ListedDevice = { serial: 'R58M', state: 'device', ready: true, model: 'Pixel 9' };
const IPHONE: ListedDevice = {
  serial: '00001234-0123456789ABCDEF',
  state: 'usb',
  ready: true,
  model: 'iPhone',
};
const ASK = 'Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Mac = { startable?: Startable[]; policy?: Partial<Policy>; install?: () => Promise<string[]> };

/** `appdyno demo` on a Mac with these devices: what it said, and what was done on which of them. */
async function demo(args: string[], devices: ListedDevice[], mac: Mac = {}) {
  vi.stubEnv('npm_command', '');
  // a booted simulator is known by its name, with its runtime and without
  const booted = devices.flatMap(({ serial, name }): Startable[] =>
    name ? [{ id: serial, serial, name: `${name} (iOS 27.2)`, state: 'running' }] : [],
  );
  const done: string[] = [];
  const open = (serial: string) => {
    const device = new FakeDevice(serial);
    return Object.assign(device, {
      apps: {
        appState: () => Promise.resolve('running'),
        uninstall: (app: string) => Promise.resolve(done.push(`${serial} uninstall ${app}`)),
        install: async (file: string, check: (id: string) => unknown) => {
          await check('dev.appdyno.shop');
          done.push(`${serial} install ${basename(file)}`);
          return mac.install?.() ?? [];
        },
      },
      launch: (app: string) => {
        done.push(`${serial} launch ${app}`);
        return Promise.resolve();
      },
    });
  };
  const provider: DeviceProvider = {
    list: () => Promise.resolve(devices),
    handles: () => true,
    open,
    virtual: {
      kind: 'simulator',
      platform: 'ios',
      startable: () => Promise.resolve([...booted, ...(mac.startable ?? [])]),
      boot: (id) => Promise.resolve(id),
      shutdown: () => Promise.resolve(),
    },
  };
  const out: string[] = [];
  const err: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-demo-'));
  const code = await demoCommand(
    args,
    ({ device }) =>
      new ServerContext({ ...DEFAULT_POLICY, writeDirs: [dir], ...mac.policy }, [provider], {
        ...(device && { device }),
      }),
    { out: (s) => out.push(s), err: (s) => err.push(s) },
    (kind) => {
      const path = join(dir, kind === 'android' ? 'shop.apk' : 'shop.zip');
      writeFileSync(path, kind);
      return Promise.resolve({ path, drop: () => Promise.resolve(void done.push('dropped')) });
    },
  );
  return { code, out: out.join('\n'), err: err.join('\n'), done };
}

describe('appdyno demo', () => {
  it('puts the shop on the one device that runs, opens it, and says what to paste', async () => {
    const { code, out, err, done } = await demo([], [SIM]);
    expect(code).toBe(0);
    expect(err).toBe('installing the sample shop on iPhone 17');
    // an earlier copy goes first: another release signed it with a key of its own
    expect(done).toEqual([
      `${SIM.serial} uninstall dev.appdyno.shop`,
      `${SIM.serial} install shop.zip`,
      'dropped',
      `${SIM.serial} launch dev.appdyno.shop`,
    ]);
    expect(out.split('\n')).toContain(ASK);
    expect(out).toContain('the sample shop is open on iPhone 17');
    expect(out).toContain('appdyno install');
    expect(out).toMatch(
      new RegExp(`appdyno manage-app uninstall --app dev.appdyno.shop --device ${SIM.serial}$`),
    );
    expect([...out.matchAll(PROMPT)].map((m) => m[1])).toEqual([ASK]);
  });

  it('takes the .apk on Android, and a phone only by its name', async () => {
    expect((await demo([], [EMULATOR, PIXEL])).done).toContain('emulator-5554 install shop.apk');
    expect((await demo(['--device', 'Pixel 9'], [EMULATOR, PIXEL])).done).toContain(
      'R58M install shop.apk',
    );
    const { code, err, done } = await demo([], [PIXEL]);
    expect([code, done]).toEqual([1, []]);
    expect(err).toContain('no simulator or emulator is running');
    expect(err).toContain('appdyno demo --device R58M');
  });

  it('says what a phone itself answered to the install', async () => {
    const install = () => Promise.resolve(['passed a Play Protect warning']);
    const { err } = await demo(['--device', 'R58M'], [PIXEL], { install });
    expect(err.split('\n')).toEqual([
      'installing the sample shop on R58M',
      'passed a Play Protect warning',
    ]);
  });

  it('goes to a device a client holds only where the person shares it, as every command does', async () => {
    const asked: unknown[] = [];
    const said = { out: () => undefined, err: () => undefined };
    const context = (o: unknown) => {
      asked.push(o);
      throw new Error('enough');
    };
    for (const args of [
      ['--device', 'S'],
      ['--device', 'S', '--share'],
    ])
      await expect(demoCommand(args, context, said)).rejects.toThrow('enough');
    expect(asked).toEqual([{ device: 'S' }, { device: 'S', share: true }]);
  });

  it('names the device in what to paste where an agent would find more than one', async () => {
    const { out } = await demo(['--device', 'iPhone 17'], [SIM, EMULATOR]);
    const asked =
      'On iPhone 17, open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks.';
    expect(out.split('\n')).toContain(asked);
    expect([...out.matchAll(PROMPT)].map((m) => m[1])).toEqual([asked]);
    // one that shares its name is told by its id
    const twin = { ...SIM, serial: '7A2B6C1D-0000-4000-8000-0000000000BB' };
    expect((await demo(['--device', twin.serial], [SIM, twin])).out).toContain(
      `On ${twin.serial}, open`,
    );
  });

  it('asks which where several run, and installs on none of them', async () => {
    const { code, err, done } = await demo([], [SIM, EMULATOR, IPHONE]);
    expect([code, done]).toEqual([2, []]);
    expect(err.split('\n')).toEqual([
      'more than one is running: say which',
      "  appdyno demo --device 'iPhone 17'",
      '  appdyno demo --device emulator-5554',
    ]);
  });

  it('says how to start one where none runs, by the ones this Mac has', async () => {
    const startable: Startable[] = [
      { id: 'A', name: 'iPhone 16 (iOS 26.4)', state: 'stopped', made: 1 },
      { id: 'B', name: 'iPhone 17 (iOS 27.2)', state: 'stopped', made: 2 },
    ];
    const { code, err } = await demo([], [], { startable });
    expect(code).toBe(1);
    expect(err.split('\n')).toEqual([
      'no simulator or emulator is running: start one, then run this again',
      "  appdyno manage-simulator boot --name 'iPhone 17 (iOS 27.2)'",
    ]);
    // one of an SDK that is gone starts no more
    const gone: Startable[] = [{ id: 'C', name: 'Old', state: 'stopped', bootable: false }];
    const bare = (await demo([], [], { startable: gone })).err;
    expect(bare).toContain('appdyno manage-simulator create --name');
    expect(bare).toContain('appdyno doctor');
  });

  it('says of an iPhone that its app must be signed, and what to do', async () => {
    const { code, err, done } = await demo(['--device', IPHONE.serial], [IPHONE, SIM]);
    expect([code, done]).toEqual([1, []]);
    expect(err).toContain('signed by your own Apple team');
    expect(err).toContain("appdyno demo --device 'iPhone 17'");
    expect(err).toContain('https://appdyno.dev/docs/examples/shop/');
  });

  it('refuses a device that is not here, naming those that are', async () => {
    const { code, err, done } = await demo(['--device', 'iPhone 99'], [SIM]);
    expect([code, done]).toEqual([1, []]);
    expect(err).toContain('no device here is named iPhone 99');
    expect(err).toContain("appdyno demo --device 'iPhone 17'");
  });

  it('leaves it to the device to say what a phone that is not ready lacks', async () => {
    const locked = { ...PIXEL, state: 'unauthorized', ready: false };
    // opened as it is named: what is in the way is said by its driver, as for any command
    expect((await demo(['--device', 'R58M'], [locked, SIM])).err).not.toContain('no device here');
    expect((await demo([], [locked])).err).not.toContain('R58M');
  });

  it('takes none the allow list leaves out', async () => {
    const { done } = await demo([], [SIM, EMULATOR], { policy: { devices: /^emulator-/ } });
    expect(done).toContain('emulator-5554 install shop.apk');
  });

  it('says why an install failed, opens nothing, and leaves no file behind', async () => {
    const install = () =>
      Promise.reject(new DeviceError('INTERNAL', 'no space left on the device'));
    const { code, err, out, done } = await demo([], [EMULATOR], { install });
    expect(code).toBe(1);
    expect(err).toContain('no space left on the device');
    expect(out).toBe('');
    expect(done.filter((d) => d.includes('launch'))).toEqual([]);
    expect(done).toContain('dropped');
  });

  it('says a word a run by npx can type, as it has put no command on the PATH', async () => {
    vi.stubEnv('npm_command', 'exec');
    const said: string[] = [];
    await demoCommand([], () => new ServerContext(DEFAULT_POLICY, []), {
      out: (s) => said.push(s),
      err: (s) => said.push(s),
    });
    expect(said.join('\n')).toContain('npx -y appdyno manage-simulator create');
  });
});

/** An install with these files of the samples, and a release that serves the simulator's. */
async function samples(o: { has?: string[]; sha256?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-samples-'));
  const data = Buffer.from('the simulator build');
  const named = (file: string) => ({
    version: '9.8.7',
    file,
    sha256: o.sha256 ?? createHash('sha256').update(data).digest('hex'),
    bytes: data.length,
  });
  writeFileSync(
    join(dir, 'samples.json'),
    JSON.stringify({ android: named('shop.apk'), simulator: named('shop.zip') }),
  );
  for (const file of o.has ?? []) writeFileSync(join(dir, file), 'carried');
  const asked: string[] = [];
  const server = createServer((req, res) => {
    asked.push(req.url ?? '');
    res.end(data);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => void server.close());
  vi.stubEnv('APPDYNO_RELEASE_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const find = (file: string) => {
    const path = join(dir, file);
    return existsSync(path) ? path : undefined;
  };
  return { dir, asked, find };
}

describe("the sample's build", () => {
  it('is the file this install carries, and nothing is asked for', async () => {
    const { dir, asked, find } = await samples({ has: ['shop.apk', 'shop.zip'] });
    const { path, drop } = await sampleFor('android', find);
    expect(path).toBe(join(dir, 'shop.apk'));
    await drop();
    expect(existsSync(path)).toBe(true);
    expect(asked).toEqual([]);
  });

  it("is the release's where this install carries none, by the hash it names, and gone after", async () => {
    const { asked, find } = await samples({ has: ['shop.apk'] });
    const { path, drop } = await sampleFor('simulator', find);
    expect(asked).toEqual(['/shop.zip']);
    // its ending says to an install what it is
    expect(basename(path)).toBe('shop.zip');
    expect(readFileSync(path, 'utf8')).toBe('the simulator build');
    await drop();
    expect(existsSync(path)).toBe(false);
  });

  it('is refused where its hash is another, or where nothing may be fetched', async () => {
    const other = await samples({ sha256: 'f'.repeat(64) });
    await expect(sampleFor('simulator', other.find)).rejects.toThrow('sha256 mismatch');
    const { asked, find } = await samples();
    vi.stubEnv('APPDYNO_NO_FETCH', '1');
    await expect(sampleFor('simulator', find)).rejects.toThrow('APPDYNO_NO_FETCH');
    expect(asked).toEqual([]);
  });

  it('is said to be missing from a build that was given none, and how one is made', async () => {
    await expect(sampleFor('android', () => undefined)).rejects.toMatchObject({
      message: expect.stringContaining('no sample app') as string,
      hint: expect.stringContaining('scripts/build-samples.mjs') as string,
    });
  });
});
