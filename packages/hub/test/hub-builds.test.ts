import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { hubBuilds } from '../src/hub-apps.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-chosen-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const APP = join(dir, 'Shop.app');
const PHONE = join(dir, 'Shop.ipa');
mkdirSync(APP);
writeFileSync(join(APP, 'Info.plist'), '');
const MADE = Date.parse('2026-12-12T09:00:00Z');
utimesSync(APP, MADE / 1000 - 9e5, MADE / 1000 - 9e5);
utimesSync(join(APP, 'Info.plist'), MADE / 1000, MADE / 1000);

function setup(has: { version: string; build: string } | undefined) {
  const device = {
    serial: 'A',
    apps: {
      appInfo: () => (has ? Promise.resolve(has) : Promise.reject(new Error('no such app'))),
      appState: () => Promise.resolve(has ? 'running' : 'not_installed'),
      packageInfo: (path: string) =>
        path === APP
          ? Promise.resolve({ app: 'dev.shop', name: 'Shop', version: '1.5', build: '4' })
          : Promise.reject(
              new DeviceError(
                'UNSUPPORTED',
                `${path} is built for an iPhone (iPhoneOS), not for a simulator (iPhoneSimulator): nothing was sent to it`,
              ),
            ),
    },
    close: vi.fn(),
  };
  const told: Record<string, unknown>[] = [];
  const ask = hubBuilds(
    () => device as unknown as Device,
    (m) => told.push(m),
  );
  return { device, told, ask };
}

describe('the builds a page that compares two has chosen', () => {
  it('are each read from its file, by the day its build wrote it, beside the one on the device', async () => {
    const t = setup({ version: '1.4', build: '3' });
    await t.ask({ device: 'A', app: 'dev.shop', new: APP });
    expect(t.told).toEqual([
      {
        builds: {
          of: 'A',
          app: 'dev.shop',
          now: { version: '1.4 (3)' },
          new: { file: APP, app: 'dev.shop', name: 'Shop', version: '1.5 (4)', made: MADE },
        },
      },
    ]);
    // the device is let go of: a connection kept would hold an Android's one UI automation
    expect(t.device.close).toHaveBeenCalledOnce();
  });

  it('say at once, in words, where this device takes none of it, and where the app is not there', async () => {
    const t = setup(undefined);
    await t.ask({ device: 'A', app: 'dev.shop', old: PHONE });
    expect(t.told[0]?.builds).toEqual({
      of: 'A',
      app: 'dev.shop',
      old: {
        file: PHONE,
        why: 'This is a build for an iPhone, and this is a simulator.',
        fix: 'Build it for a simulator: in Xcode, choose a simulator as the destination. An .ipa is always for an iPhone.',
      },
    });
  });
});
