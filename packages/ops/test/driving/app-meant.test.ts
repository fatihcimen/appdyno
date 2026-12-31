import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AppManager, type DeviceProvider } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { checkedOps, opCaller } from '@appdyno/testing/calls.js';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { madeFiles, servedFolder } from '@appdyno/testing/served-folder.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, ServerContext, WINDOW } from '../../src/index.js';
import { conditionApp } from '../../src/presets.js';
import { connect } from './shared.js';

const P = madeFiles(['shop.apk', 'shop-tests.apk']);

/** What each package holds, by its file's name. */
const HOLDS: Record<string, string> = {
  'shop.apk': 'dev.shop',
  'shop-tests.apk': 'dev.shop.tests',
};

/** A device that installs what a package holds, builds `dev.built` and stops, uninstalls and starts any app. */
function deviceWith(serial?: string) {
  const did: string[] = [];
  const note = (what: string) => (app: string) => {
    did.push(`${what} ${app}`);
    return Promise.resolve();
  };
  const apps = {
    install: (path: string, check?: (app: string) => void) => {
      check?.(HOLDS[path.split('/').at(-1) ?? ''] ?? 'none');
      did.push(`install ${path}`);
      return Promise.resolve([]);
    },
    buildAndInstall: () => Promise.resolve('dev.built'),
    uninstall: note('uninstall'),
    clearData: note('clear'),
    replaceData: note('replace'),
    listApps: () => Promise.resolve([{ id: 'dev.shop', name: 'Shop', version: '1' }]),
    appState: () => Promise.resolve('running'),
    launchWith: note('start'),
  } as unknown as AppManager;
  return { device: Object.assign(new FakeDevice(serial), { apps }), did };
}

/** A server on that device with no app selected, or with `app`. */
const served = async (app?: string, policy = {}) => {
  const { device, did } = deviceWith();
  const { call, ctx } = await connect(device, {
    policy: { allowDataLoss: 'virtual', ...policy },
    defaults: { app },
  });
  const said = async (...asked: Parameters<typeof call>) => (await call(...asked)).done;
  return { call, said, ctx, device, did };
};

const install = (file: string) => ({ action: 'install', path: `${P}/${file}` });

describe('the app the calls after a launch, a build or an install mean', () => {
  it('is the launched one where none is selected, said once and until another is launched', async () => {
    const { said, call, did } = await served();
    expect(await said('launch_app', { app: 'dev.shop' })).toBe(
      'brought dev.shop to the front, on the screen it was on; later calls mean it',
    );
    expect(await said('launch_app', { app: 'dev.shop', restart: true })).toBe(
      'restarted dev.shop, which was running',
    );
    expect((await call('manage_app', { action: 'state' })).error).toBe(false);
    expect(await said('launch_app', { app: 'dev.other', restart: true })).toBe(
      'restarted dev.other, which was running; later calls mean it',
    );
    await call('launch_app', { restart: true });
    expect(did.at(-1)).toBe('start dev.other');
  });

  it('is the one built and launched, or the one installed', async () => {
    const built = await served(undefined, { allowBuild: true });
    expect(await built.said('manage_app', { action: 'build_and_run', path: P })).toBe(
      'built and launched dev.built; later calls mean it',
    );
    const installed = await served();
    expect(await installed.said('manage_app', install('shop.apk'))).toBe(
      `installed dev.shop from ${P}/shop.apk; later calls mean it`,
    );
    await installed.call('launch_app', { restart: true });
    expect(installed.did.at(-1)).toBe('start dev.shop');
  });

  it("stays the launched one when the package of its tests is installed, and goes with the app's uninstall", async () => {
    const { said, call } = await served();
    await call('launch_app', { app: 'dev.shop' });
    expect(await said('manage_app', install('shop-tests.apk'))).toBe(
      `installed dev.shop.tests from ${P}/shop-tests.apk; later calls still mean dev.shop`,
    );
    await call('manage_app', { action: 'uninstall', app: 'dev.shop' });
    expect((await call('manage_app', { action: 'state' })).text).toContain(
      'INVALID_ARGUMENT: give app',
    );
  });

  it('stays the app a person or use_device chose', async () => {
    const { said, call, ctx, did } = await served('dev.app');
    expect(await said('launch_app', { app: 'dev.shop' })).toBe(
      'brought dev.shop to the front, on the screen it was on; later calls still mean dev.app',
    );
    expect(await said('manage_app', install('shop.apk'))).toBe(
      `installed dev.shop from ${P}/shop.apk; later calls still mean dev.app`,
    );
    await call('manage_app', { action: 'clear' });
    expect(did.at(-1)).toBe('clear dev.app');
    expect((await ctx.session()).appId).toBe('dev.app');
    await call('use_device', { device: 'emulator-5580', app: 'dev.shop' });
    expect(await said('launch_app', { app: 'dev.shop' })).toBe(
      'brought dev.shop to the front, on the screen it was on',
    );
  });

  it('is selected by a recording, whose file names one app for its steps', async () => {
    const { said, call, ctx } = await served();
    await call('launch_app', { app: 'dev.shop' });
    expect(await said('run_flow', { action: 'record' })).toBe(
      'recording on emulator-5580 (dev.shop)',
    );
    expect((await ctx.session()).appId).toBe('dev.shop');
  });

  it("leaves a language set for no app the whole device's, and takes an app's own settings", async () => {
    const { call, ctx } = await served();
    await call('launch_app', { app: 'dev.shop' });
    const s = await ctx.session();
    s.device.settings.inSettingsApp = () => false;
    expect([
      await conditionApp(ctx.policy, s, 'locale', undefined, undefined),
      await conditionApp(ctx.policy, s, 'standby_bucket', undefined, undefined),
    ]).toEqual([undefined, 'dev.shop']);
  });

  it('is none where the launch failed or was refused', async () => {
    const gone = await served();
    gone.device.launch = () => Promise.reject(new DeviceError('NOT_FOUND', 'no such app'));
    expect((await gone.call('launch_app', { app: 'dev.shop' })).error).toBe(true);
    expect((await gone.ctx.session()).meantApp).toBeUndefined();

    const held = await served(undefined, { apps: ['dev.app'] });
    expect((await held.call('launch_app', { app: 'dev.shop' })).data.code).toBe('POLICY_DENIED');
    expect((await held.call('manage_app', install('shop.apk'))).data.code).toBe('POLICY_DENIED');
    expect((await held.ctx.session()).meantApp).toBeUndefined();
  });

  it('is of its own device: another held beside it means none', async () => {
    const fakes = new Map(['A', 'B'].map((serial) => [serial, deviceWith(serial).device]));
    const provider: DeviceProvider = {
      list: () =>
        Promise.resolve(
          [...fakes.keys()].map((serial) => ({ serial, state: 'device', ready: true })),
        ),
      handles: () => true,
      open: (serial) => fakes.get(serial) ?? new FakeDevice(serial),
    };
    const ctx = new ServerContext({ ...DEFAULT_POLICY, asks: 'person' }, [provider], {});
    const call = opCaller(checkedOps(ctx));
    await call('use_device', { device: 'A', as: 'one' });
    await call('use_device', { device: 'B', as: 'two' });
    await call('launch_app', { app: 'dev.shop', device: 'one' });
    expect((await call('manage_app', { action: 'state', device: 'one' })).error).toBe(false);
    expect((await call('manage_app', { action: 'state', device: 'two' })).text).toContain(
      'INVALID_ARGUMENT: give app',
    );
  });

  it("is a command line's too, until its next command names another, and is no choice of a person's", async () => {
    const { device, did } = deviceWith();
    const remember = join(mkdtempSync(join(tmpdir(), 'appdyno-cli-')), 'cli.json');
    const command = async (name: 'launch_app' | 'manage_app', args: Record<string, unknown>) => {
      const { call, ctx } = await connect(device, {
        policy: { allowDataLoss: 'virtual' },
        defaults: { app: undefined, storage: { remember } },
      });
      const { done } = await call(name, args);
      ctx.close();
      return done;
    };
    await command('launch_app', { app: 'dev.shop' });
    const kept = JSON.parse(readFileSync(remember, 'utf8')) as { app?: string; last?: unknown };
    expect([kept.app, kept.last]).toEqual([undefined, { app: 'dev.shop', launched: true }]);
    await command('launch_app', { restart: true });
    expect(did.at(-1)).toBe('start dev.shop');
    expect(await command('launch_app', { app: 'dev.other' })).toMatch(/; later calls mean it$/);
  });

  it("is not said, nor kept, in a person's window, which names its app with each call", async () => {
    const { device } = deviceWith();
    const { call, ctx } = await connect(device, { defaults: { app: undefined, tool: WINDOW } });
    expect((await call('launch_app', { app: 'dev.shop' })).done).toBe(
      'brought dev.shop to the front, on the screen it was on',
    );
    expect((await ctx.session()).meantApp).toBeUndefined();
  });
});

describe('what cannot be undone', () => {
  const pushed = servedFolder();
  const ACTS: ['manage_app' | 'transfer_files', Record<string, unknown>, string][] = [
    ['manage_app', { action: 'clear' }, 'clearing its data'],
    ['manage_app', { action: 'uninstall' }, 'uninstalling it'],
    ['transfer_files', { action: 'push', path: pushed }, 'replacing its data'],
  ];

  it.each(ACTS)(
    '%s %j is of the app a call names or a person chose, never of the one launched or installed last',
    async (tool, args, act) => {
      for (const [how, first] of [
        ['launched', { tool: 'launch_app', args: { app: 'dev.shop' } }],
        ['installed', { tool: 'manage_app', args: install('shop.apk') }],
      ] as const) {
        const { call, did } = await served();
        await call(first.tool, first.args);
        const n = did.length;
        const r = await call(tool, args);
        expect(r.data.code).toBe('INVALID_ARGUMENT');
        expect(r.text).toBe(
          `INVALID_ARGUMENT: give app: dev.shop was only ${how} last, and ${act} cannot be undone\nhint: the same call with app: "dev.shop", or use_device with app selects it`,
        );
        expect(did).toHaveLength(n);
        expect((await call(tool, { ...args, app: 'dev.shop' })).error).toBe(false);
        expect(did).toHaveLength(n + 1);
      }
      const chosen = await served('dev.app');
      await chosen.call('launch_app', { app: 'dev.shop' });
      expect((await chosen.call(tool, args)).error).toBe(false);
      expect(chosen.did.at(-1)).toMatch(/ dev\.app$/);
    },
  );
});

describe('a call that needs an app, with none selected or launched', () => {
  const HINT =
    'manage_app list names the installed apps by id; use_device with app selects one for the calls after';

  it('names the app in front', async () => {
    const { call } = await served();
    for (const [tool, args] of [
      ['manage_app', { action: 'state' }],
      ['read_logs', {}],
      ['launch_app', {}],
      ['manage_app', { action: 'stop' }],
      ['measure_performance', { metric: 'snapshot' }],
    ] as const)
      expect((await call(tool, args)).text, tool).toBe(
        `INVALID_ARGUMENT: give app: dev.app is in front\nhint: ${HINT}`,
      );
  });

  it('names none that is the home screen, or that --allow-apps keeps from it', async () => {
    const home = await served();
    const { platformScreen } = home.device;
    Object.assign(home.device, {
      platformScreen: { ...platformScreen, homeScreen: (app: string) => app === 'dev.app' },
    });
    const held = await served(undefined, { apps: ['dev.shop'] });
    for (const { call } of [home, held])
      expect((await call('manage_app', { action: 'state' })).text).toBe(
        `INVALID_ARGUMENT: give app: none is selected\nhint: ${HINT}`,
      );
  });
});
