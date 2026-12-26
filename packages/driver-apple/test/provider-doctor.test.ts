import { DeviceError } from '@appdyno/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simulatorProvider } from '../src/provider.js';

// no test asks this Mac's Xcode: its checks end at the first, as on a Mac without it
vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  run: vi.fn(() => Promise.reject(new Error('xcodebuild: not here'))),
}));

// an Xcode named, so that none is looked for
beforeEach(() => void vi.stubEnv('DEVELOPER_DIR', '/nowhere/Xcode.app/Contents/Developer'));
afterEach(() => void vi.unstubAllEnvs());

describe('doctor where the simulators cannot be listed', () => {
  const why = 'simctl list: CoreSimulatorService connection became invalid';
  const doctor = (e: Error) => simulatorProvider(() => Promise.reject(e)).doctor?.();

  it('warns, with why and what to do as the failure says it', async () => {
    const said = new DeviceError('INTERNAL', why, 'open Simulator once, then try again');
    expect(await doctor(said)).toContainEqual({
      name: 'simulators',
      ok: false,
      warn: true,
      detail: why,
      fix: 'open Simulator once, then try again',
    });
  });

  it('says what to do where the failure does not', async () => {
    expect(await doctor(new Error(why))).toContainEqual({
      name: 'simulators',
      ok: false,
      warn: true,
      detail: why,
      fix: 'run `xcrun simctl list devices` in a terminal: it says why',
    });
  });
});
