// One of the processes of pool-race.test.ts: a lease of a pool name, in a process of its own.
import { once } from 'node:events';
import type { DeviceProvider } from '@appdyno/core';
import { DEFAULT_POLICY, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';

const provider: DeviceProvider = {
  list: () => Promise.resolve([{ serial: 'emulator-5560', state: 'device', ready: true }]),
  handles: () => true,
  open: (serial) => new FakeDevice(serial),
};
const ctx = new ServerContext(DEFAULT_POLICY, [provider], {
  claims: { share: false },
  tool: 'appdyno test',
  defaultWaitMs: 4_000,
});

process.stdout.write('ready\n');
await once(process.stdin, 'data');
const said = await ctx.lease('pool:android').then(
  (serial) => `got ${serial}`,
  (e: unknown) => `refused ${String((e as { code?: string }).code)}`,
);
process.stdout.write(`${said}\n`);
// the device stays held by a process that is still alive, until the test has read both
await once(process.stdin, 'data');
process.exit(0);
