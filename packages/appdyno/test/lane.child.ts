// A lane of lanes.test.ts: `appdyno test` as the command line runs it, on fake devices, in a process of its own.
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, secretsOf, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { testCommand } from '../src/test-command.js';

/**
 * A device whose app dies with its lane at a link to `app://die`, as a lane's process killed midway does, and takes a
 * while at `app://slow`, so that lanes run at once.
 */
class Mortal extends FakeDevice {
  override async openUrl(url: string, pkg?: string) {
    if (url === 'app://die') process.exit(9);
    if (url === 'app://slow') await new Promise((r) => setTimeout(r, 400));
    return super.openUrl(url, pkg);
  }
}

const provider: DeviceProvider = {
  list: () =>
    Promise.resolve(
      ['emulator-5554', 'emulator-5556'].map((serial) => ({
        serial,
        state: 'device',
        ready: true,
      })),
    ),
  handles: () => true,
  open: (serial) => {
    const d = new Mortal(serial);
    d.screen = 'home';
    // the first emulator turns dark mode on and cannot put it back, as a device that refuses a restore
    if (serial === 'emulator-5554') {
      let dark = 'off';
      d.settings = {
        get: () => Promise.resolve(dark),
        set: (_name, value) => {
          if (value !== 'on') return Promise.reject(new Error('restore failed'));
          dark = value;
          return Promise.resolve(undefined);
        },
      };
    }
    return d;
  },
};

const err = (line: string) => process.stderr.write(`${line}\n`);
// started as the command line is, with the command's word first
process.exitCode = await testCommand(
  process.argv.slice(3),
  ({ wait }) =>
    // its secrets from the environment it inherits, as the command line's are
    new ServerContext({ ...DEFAULT_POLICY, secrets: secretsOf() }, [provider], {
      claims: { share: false },
      tool: 'appdyno test',
      app: 'dev.app',
      say: err,
      ...(wait !== undefined && { waitMs: Number(wait) * 1_000 }),
    }),
  err,
  [process.execPath, process.argv[1] ?? ''],
);
