import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deviceState, must, startOf, type AppManager } from '@appdyno/core';
import { installedNow, madeOf, writeMirrorFile } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { answerOf, followDevice } from '../src/follow.js';
import { goalSends } from '../src/window-goals.js';
import { windowSends } from '../src/window-sends.js';
import { nextSerial, setup } from './window-setup.js';
import { madeFiles } from '@appdyno/testing/served-folder.js';

/** The packages a person drops on the window, in a folder no server reads in. */
const P = madeFiles(['shop.aab', 'Shop.ipa', 'shop.apk']);

/**
 * The Apps pane's sends on a device whose installs write down what they were given, as `install` says, with the app on
 * it as `state` says, and an uninstall written down as one.
 */
function pane(install: AppManager['install'], state = 'not_installed', asks?: 'person') {
  const device = new FakeDevice(nextSerial());
  const t = setup(device);
  if (asks) t.ctx.policy.asks = asks;
  const given: unknown[][] = [];
  device.apps = {
    installs: ['apk', 'aab'],
    install: (...a: Parameters<AppManager['install']>) => {
      given.push(a.slice(0, 1));
      return install(...a);
    },
    listApps: () => Promise.resolve([{ id: 'dev.shop', name: 'Shop' }]),
    appState: () => Promise.resolve(state),
    uninstall: (app: string) => {
      given.push([`uninstall ${app}`]);
      return Promise.resolve();
    },
  } as unknown as AppManager;
  const told: Record<string, unknown>[] = [];
  const sends = windowSends(t.ctx, device, () => ({
    tell: (m: Record<string, unknown>) => void told.push(m),
  }));
  const control = (name: string, more: Record<string, unknown> = {}) =>
    sends.onWindow({ op: 'control', name, ...more } as Parameters<typeof sends.onWindow>[0]);
  const apps = () => told.filter((m) => m.name === 'apps');
  const goal = goalSends(t.ctx, device, sends.call);
  return { given, control, apps, goal, device, serial: device.serial };
}

describe("the Apps pane's install, by the op an agent calls", () => {
  afterEach(() => vi.unstubAllEnvs());

  it('installs the package dropped or chosen, says its progress, then what was installed by its name', async () => {
    const p = pane(async (_path, allowed) => {
      await allowed?.('dev.shop');
      return ["signed with this Mac's debug key (~/.android/debug.keystore), as a debug build is"];
    });
    p.control('appInstall', { path: `${P}/shop.aab`, fresh: true });
    await expect.poll(() => p.apps().at(-1)).toMatchObject({ ok: true });
    expect(p.given).toEqual([[`${P}/shop.aab`]]);
    // after the session's own first word, as it connects
    expect(
      p
        .apps()
        .map((m) => m.line ?? m.text)
        .slice(-2),
    ).toEqual(['Installing shop.aab', 'Installed Shop']);
    expect(p.apps().at(-1)?.hint).toBe("Signed with this Mac's debug key, as a debug build is");
  });

  it("says a build for the other kind of device in a person's words, with what to build", async () => {
    const p = pane(() =>
      Promise.reject(
        new DeviceError(
          'UNSUPPORTED',
          '/b/Shop.ipa is built for an iPhone (iPhoneOS), not for a simulator (iPhoneSimulator): nothing was sent to it',
        ),
      ),
    );
    p.control('appInstall', { path: `${P}/Shop.ipa` });
    await expect.poll(() => p.apps().at(-1)?.ok).toBe(false);
    expect(p.apps().at(-1)).toMatchObject({
      text: 'This is a build for an iPhone, and this is a simulator.',
      hint: expect.stringContaining('choose a simulator as the destination') as unknown,
    });
    // nothing to install sends nothing to the op
    p.control('appInstall', { path: ' ' });
    await expect.poll(() => p.apps().at(-1)?.text).toBe('Choose a package to install');
    expect(p.given).toHaveLength(1);
  });

  it('offers the builds found, by name, kind and age, those this device takes first', async () => {
    const home = mkdtempSync(join(tmpdir(), 'appdyno-pane-home-'));
    vi.stubEnv('HOME', home);
    mkdirSync(
      join(
        home,
        'Library/Developer/Xcode/DerivedData/Shop-a/Build/Products/Debug-iphonesimulator/Shop.app',
      ),
      { recursive: true },
    );
    const p = pane(() => Promise.resolve([]));
    p.control('appBuilds');
    await expect.poll(() => p.apps().at(-1)?.builds).toBeDefined();
    // a project another file kept in the run's state may offer its own too
    expect(p.apps().at(-1)?.builds).toContainEqual({
      path: join(
        home,
        'Library/Developer/Xcode/DerivedData/Shop-a/Build/Products/Debug-iphonesimulator/Shop.app',
      ),
      name: 'Shop.app',
      kind: 'iOS simulator build',
      age: expect.stringMatching(/ago$/) as unknown,
      fits: false,
    });
    expect(p.given).toEqual([]);
  });

  it('asks in the window before a fresh install uninstalls, and on a no uninstalls nothing', async () => {
    for (const allow of [true, false]) {
      vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-install-state-')));
      const p = pane(
        async (_path, allowed) => {
          await allowed?.('dev.shop');
          return [];
        },
        'running',
        'person',
      );
      // a window stands on the device, which asks the person in its own question
      writeMirrorFile({
        pid: process.pid,
        started: startOf(process.pid),
        session: 's',
        serial: p.serial,
        status: { state: 'live', since: 1, inputDropped: 0, inputFailed: 0 },
      });
      const asked: string[] = [];
      const off = followDevice(p.serial, {
        tell: (m) => {
          if (m.op !== 'approval' || typeof m.id !== 'string') return;
          asked.push(String(m.doing));
          answerOf(p.serial)(m.id, allow);
        },
      });
      try {
        p.control('appInstall', { path: `${P}/shop.apk`, fresh: true });
        await expect.poll(() => p.apps().some((m) => 'ok' in m), { timeout: 10_000 }).toBe(true);
        expect(asked).toEqual(['Uninstall dev.shop']);
        expect(p.given).toEqual(
          allow ? [[`${P}/shop.apk`], ['uninstall dev.shop']] : [[`${P}/shop.apk`]],
        );
        expect(p.apps().at(-1)).toMatchObject(
          allow
            ? {
                ok: true,
                text: 'Installed Shop fresh: what it kept on this device was removed first',
              }
            : { ok: false, text: 'Nothing was installed: its question in the window got no yes.' },
        );
      } finally {
        off();
      }
    }
  });
});

describe('a build of a comparison, put over what is there', () => {
  /** What the driver was asked, with whether an older one may go over a newer one. */
  const older = (install: AppManager['install']) => {
    const may: unknown[] = [];
    const p = pane((...a) => {
      may.push(a[3]);
      return install(...a);
    });
    return { ...p, may };
  };

  it('may be an older one, as the Apps pane is refused one, and its file names it from then on', async () => {
    const p = older(async (_path, allowed) => {
      await allowed?.('dev.shop');
      return [];
    });
    p.device.apps.appInfo = () => Promise.resolve({ version: '1.4', installed: 'i1' });
    expect(await p.goal.install(`${P}/shop.apk`)).toMatchObject({
      ...{ ok: true, app: 'dev.shop', installed: 'i1' },
    });
    p.control('appInstall', { path: `${P}/shop.apk` });
    await expect.poll(() => p.may).toEqual([true, undefined]);
    expect(await installedNow(p.device, 'dev.shop')).toMatchObject({
      ...{ version: '1.4', made: madeOf(`${P}/shop.apk`).toISOString() },
    });
    // the pane says nothing of it: the page that asked does
    expect(p.apps().filter((m) => m.path)).toEqual([]);
  });

  it('says why it did not go as the Apps pane does, an older release build among them', async () => {
    const p = older(() =>
      Promise.reject(
        new DeviceError(
          'INVALID_ARGUMENT',
          'INSTALL_FAILED_VERSION_DOWNGRADE: the file is an older version than the app on the device',
        ),
      ),
    );
    expect(await p.goal.install(`${P}/shop.apk`)).toEqual({
      ok: false,
      text: 'This build is older than the one on the device, and Android puts an older one only over a debug build.',
      hint: 'Uninstall the app first, which removes its data, or use debug builds.',
    });
  });

  it('is not put there while another drives the device', async () => {
    const p = older(() => Promise.resolve([]));
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    const pid = must(other.pid, "the other's pid");
    deviceState('claims', z.record(z.string(), z.unknown())).write(p.serial, {
      ...{ pid, started: startOf(pid), tool: 'appdyno mcp', since: '2026-12-31T00:00:00Z' },
    });
    try {
      await expect(p.goal.install(`${P}/shop.apk`)).rejects.toMatchObject({
        code: 'DEVICE_CLAIMED',
      });
    } finally {
      other.kill();
    }
    expect(p.given).toEqual([]);
  });
});
