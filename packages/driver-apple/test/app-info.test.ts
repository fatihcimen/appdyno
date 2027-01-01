import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Devicectl } from '../src/devicectl.js';
import { PhoneApps } from '../src/phone-manage.js';
import type { Simctl } from '../src/simctl.js';
import { SimulatorApps } from '../src/simulator-manage.js';

const APP = 'dev.app';
const UDID = '00000000-0000-0000-0000-000000000001';

describe('what is read of an installed app', () => {
  let folder = '';
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.runIf(hostCan('iOS'))(
    'tells an install over the same version from the one before, on a simulator',
    async () => {
      folder = mkdtempSync(join(tmpdir(), 'appdyno-bundles-'));
      let at = '';
      const put = (container: string) => {
        at = join(folder, container, 'App.app');
        mkdirSync(at, { recursive: true });
      };
      const exec = () =>
        Promise.resolve(
          `<plist version="1.0"><dict><key>${APP}</key><dict><key>ApplicationType</key><string>User</string><key>CFBundleShortVersionString</key><string>1.4</string><key>CFBundleVersion</key><string>318</string><key>Path</key><string>${at}</string></dict></dict></plist>`,
        );
      const apps = new SimulatorApps({ exec } as unknown as Simctl, UDID);
      put('A');
      const first = await apps.appInfo(APP);
      expect(first).toMatchObject({ version: '1.4', build: '318' });
      expect(await apps.appInfo(APP)).toEqual(first);
      put('B');
      const second = await apps.appInfo(APP);
      expect(second.version).toBe('1.4');
      expect(second.installed).not.toBe(first.installed);
      expect(await apps.appInfo('dev.none')).toEqual({});
    },
  );

  it('tells it by the folder an iPhone put the app in', async () => {
    let url: string | undefined = 'file:///private/var/containers/Bundle/Application/A/App.app/';
    const app = (id: string) =>
      Promise.resolve(
        id === APP
          ? { bundleIdentifier: id, version: '1.4', ...(url && { bundleVersion: '318' }), url }
          : undefined,
      );
    const apps = new PhoneApps({ app } as unknown as Devicectl, {} as never);
    expect(await apps.appInfo(APP)).toEqual({
      version: '1.4',
      build: '318',
      installed: url,
    });
    url = undefined;
    expect(await apps.appInfo(APP)).toEqual({ version: '1.4' });
    expect(await apps.appInfo('dev.none')).toEqual({});
  });
});
