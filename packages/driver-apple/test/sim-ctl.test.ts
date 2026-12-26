import { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { SimulatorEvents } from '../src/sim-events.js';
import { SimulatorSettings } from '../src/sim-settings.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';

/**
 * devicectl on an iOS 27.2 simulator (Xcode 27.2, devicectl 651.32), as it answered: `settings biometrics` with no flag
 * reads the enrolment of each kind the simulator has, and `orientation get` how it lies.
 */
const simulator = () => {
  const calls: string[][] = [];
  let enabled = false;
  let lies = 'portrait';
  const ctl = (args: string[]) => {
    calls.push(args);
    const [, group, verb, flag] = args;
    if (group === 'settings' && verb === 'biometrics') {
      if (flag === '--enable') enabled = true;
      if (flag === '--disable') enabled = false;
      return Promise.resolve({
        result: {
          biometrics: [{ enabled, type: 'Face ID' }],
          deviceIdentifier: SIM,
          operation: 'query',
        },
      });
    }
    if (group === 'orientation' && verb === 'set') lies = String(flag);
    return Promise.resolve({
      result: {
        deviceIdentifier: SIM,
        deviceIsOrientationLocked: false,
        deviceOrientation: lies,
        deviceOrientationNonFlat: 'portrait',
      },
    });
  };
  return { ctl, calls, lies: () => lies };
};

/** The runner's turn, upright: it reads a simulator lying flat as upright too. */
const upright = {
  start: () => Promise.resolve(),
  now: () => Promise.resolve(0),
  set: () => Promise.resolve(),
};

describe('a simulator by devicectl', () => {
  it('lays flat and reads so, where the runner reads it upright, and stands again by a turn', async () => {
    const { ctl, calls, lies } = simulator();
    const settings = new SimulatorSettings({} as Simctl, SIM, undefined, upright, ctl);
    expect(await settings.get('orientation')).toBe('portrait');
    await settings.set('orientation', 'face_down');
    expect(calls.at(-1)).toEqual(['device', 'orientation', 'set', 'faceDown']);
    expect(await settings.get('orientation')).toBe('face_down');
    await settings.set('orientation', 'face_up');
    expect([await settings.get('orientation'), lies()]).toEqual(['face_up', 'faceUp']);
  });

  it('refuses to lay flat where devicectl cannot reach the simulator', async () => {
    const settings = new SimulatorSettings({} as Simctl, SIM, undefined, upright, () =>
      Promise.reject(
        new DeviceError('INTERNAL', 'devicectl device orientation set: unknown device'),
      ),
    );
    expect(await settings.get('orientation')).toBe('portrait');
    await expect(settings.set('orientation', 'face_up')).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message:
        'face_up is set by devicectl, which could not reach this simulator: devicectl device orientation set: unknown device',
    });
  });

  it('enrols Face ID where it reads none, by the condition given to put it back, then answers by devicectl', async () => {
    const { ctl, calls } = simulator();
    const settings = new SimulatorSettings({} as Simctl, SIM, undefined, undefined, ctl);
    const events = new SimulatorEvents(
      {} as Simctl,
      SIM,
      () => Promise.resolve(undefined),
      undefined,
      ctl,
    );
    const setUp: string[] = [];
    await events.biometric('match', async (name, value) => {
      setUp.push(`${name} ${value}`);
      await settings.set(name, value);
    });
    expect(setUp).toEqual(['enrolment on']);
    expect(await settings.get('enrolment')).toBe('on');
    // enrolled now: nothing more is set up
    await events.biometric('nomatch', () => Promise.reject(new Error('not asked')));
    expect(calls.filter((c) => c[1] === 'simulate')).toEqual([
      ['device', 'simulate', 'biometrics', '--success'],
      ['device', 'simulate', 'biometrics', '--failure'],
    ]);
    await settings.set('enrolment', 'off');
    expect(calls.at(-1)).toEqual(['device', 'settings', 'biometrics', '--disable']);
  });

  it("answers by Simulator's own notifications where devicectl cannot reach the simulator", async () => {
    const spawned: string[] = [];
    const simctl = {
      exec: (args: string[]) => {
        spawned.push(args.slice(2).join(' '));
        return Promise.resolve('');
      },
    } as unknown as Simctl;
    const events = new SimulatorEvents(
      simctl,
      SIM,
      () => Promise.resolve(undefined),
      undefined,
      () => Promise.reject(new DeviceError('INTERNAL', 'devicectl: no such device')),
    );
    await events.biometric('nomatch');
    expect(spawned).toEqual([
      'notifyutil -s com.apple.BiometricKit.enrollmentChanged 1',
      'notifyutil -p com.apple.BiometricKit.enrollmentChanged',
      'notifyutil -p com.apple.BiometricKit_Sim.pearl.nomatch',
      'notifyutil -p com.apple.BiometricKit_Sim.fingerTouch.nomatch',
    ]);
  });
});
