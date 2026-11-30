import { describe, expect, it, vi } from 'vitest';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { Simulators } from '../src/simulators.js';
import { Simctl } from '../src/simctl.js';

const UDID = 'C8F701E7-9A02-4465-AC91-F4C85FBA788D';

const RUNTIME = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
const TYPE = 'com.apple.CoreSimulator.SimDeviceType.';

const simulators = (said: string[] = []) =>
  new Simulators(
    {
      list: () =>
        Promise.resolve([
          {
            udid: 'A',
            name: 'Mine',
            state: 'Booted',
            runtime: RUNTIME,
            deviceType: `${TYPE}iPhone-17-Pro`,
          },
          {
            udid: 'C',
            name: 'Tablet',
            state: 'Shutdown',
            runtime: RUNTIME,
            deviceType: `${TYPE}iPad-Pro-11-inch-M5-12GB`,
          },
          {
            udid: 'D',
            name: 'Folds',
            state: 'Shutdown',
            // a runtime of one model's own, as Xcode 27.2 has for the iPhone Duo
            runtime: `${RUNTIME}-iPhone19-4`,
            deviceType: `${TYPE}iPhone-Duo`,
          },
          {
            udid: 'E',
            name: 'A television',
            state: 'Shutdown',
            runtime: 'com.apple.CoreSimulator.SimRuntime.tvOS-27-2',
            deviceType: `${TYPE}Apple-TV-4K-3rd-generation-4K`,
          },
          {
            udid: 'B',
            name: 'A watch',
            state: 'Shutdown',
            runtime: 'com.apple.CoreSimulator.SimRuntime.watchOS-27-2',
            deviceType: `${TYPE}Apple-Watch-Series-12-46mm`,
          },
        ]),
      typeNames: () =>
        Promise.resolve(new Map([[`${TYPE}iPad-Pro-11-inch-M5-12GB`, 'iPad Pro 11-inch (M5)']])),
      shutdown: (udid: string) => {
        said.push(`shutdown ${udid}`);
        return Promise.resolve();
      },
    } as unknown as Simctl,
    (udid) => {
      said.push(`end the runner of ${udid}`);
      return Promise.resolve();
    },
  );

describe("a Mac's simulators", () => {
  it('are named as people name them, with the hardware each stands for', async () => {
    expect(await simulators().startable()).toEqual([
      { id: 'A', name: 'Mine (iOS 27.2)', state: 'running', serial: 'A', model: 'iPhone 17 Pro' },
      { id: 'C', name: 'Tablet (iOS 27.2)', state: 'stopped', model: 'iPad Pro 11-inch (M5)' },
      { id: 'D', name: 'Folds (iOS 27.2)', state: 'stopped', model: 'iPhone Duo' },
      {
        id: 'B',
        name: 'A watch (watchOS 27.2)',
        state: 'stopped',
        model: 'Apple Watch Series 12 46mm',
      },
    ]);
  });

  it('end the runner on one before it shuts down, as a runner alive boots it again', async () => {
    const said: string[] = [];
    await simulators(said).shutdown('A');
    expect(said).toEqual(['end the runner of A', 'shutdown A']);
  });
});

describe('a shutdown', () => {
  it(
    'is asked once, so one booted again as it went down, as by Start pressed just after Stop, is left on',
    fakeTimed(async () => {
      let state = 'Booted';
      const asked: string[] = [];
      const simctl = Object.assign(new Simctl({}), {
        state: () => Promise.resolve(state),
        exec: (args: string[]) => {
          asked.push(args.join(' '));
          // the other's boot waited on this one, and came up as it ended
          state = 'Booted';
          return Promise.resolve('');
        },
      });
      await simctl.shutdown(UDID);
      await new Promise((r) => setTimeout(r, 10_000));
      expect(asked).toEqual([`shutdown ${UDID}`]);
      expect(state).toBe('Booted');
    }),
  );

  it(
    'waits while the list says it is still going down, as on a loaded Mac',
    fakeTimed(async () => {
      const states = ['Booted', 'Shutting Down', 'Shutting Down', 'Shutdown'];
      let asked = 0;
      const simctl = Object.assign(new Simctl({}), {
        state: () => Promise.resolve(states.shift() ?? 'Booted'),
        exec: () => {
          asked++;
          return Promise.resolve('');
        },
      });
      await simctl.shutdown(UDID);
      expect([asked, states]).toEqual([1, []]);
    }),
  );
});

describe('the names of kinds of device', () => {
  it('are asked once a process for each Xcode, whichever device object asks, and a failure is not kept', async () => {
    const exec = vi
      .spyOn(Simctl.prototype, 'exec')
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue(
        JSON.stringify({
          devicetypes: [{ identifier: `${TYPE}iPhone-17-Pro`, name: 'iPhone 17 Pro' }],
        }),
      );
    const xcode = { DEVELOPER_DIR: '/Applications/Xcode-names.app/Contents/Developer' };
    await expect(new Simctl(xcode).typeNames()).rejects.toThrow('busy');
    const [one, other] = await Promise.all([
      new Simctl(xcode).typeNames(),
      new Simctl(xcode).typeNames(),
    ]);
    expect(one.get(`${TYPE}iPhone-17-Pro`)).toBe('iPhone 17 Pro');
    expect(other).toBe(one);
    expect(exec).toHaveBeenCalledTimes(2);
    exec.mockRestore();
  });
});
