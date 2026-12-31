// The processes of hub-run-calls.test.ts: a command the hub runs and a lane it starts, each of which makes one call on
// the device, as `appdyno test --parallel` does. Real ones: what is tested is what each knows of who started it.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { must, type Device } from '@appdyno/core';
import { DEFAULT_POLICY, opsFor, ServerContext } from '@appdyno/ops';
import { endWithHub, startedBy } from '../src/lifetime.js';

endWithHub();
const [mode] = process.argv.slice(2);
const ctx = new ServerContext(
  DEFAULT_POLICY,
  [
    {
      list: () => Promise.resolve([{ serial: 'S', state: 'device', ready: true }]),
      handles: () => true,
      open: () => ({ serial: 'S', close: () => undefined }) as unknown as Device,
    },
  ],
  { device: 'S', ...startedBy() },
);
ctx.currentSerial = 'S';
// a device that can do nothing: the call fails, and is kept as one that was made
await must(opsFor(ctx).press_key, 'press_key')
  .handler({ key: mode === 'lane' ? 'back' : 'home' })
  .catch(() => undefined);
if (mode === 'run')
  spawn(process.execPath, [fileURLToPath(import.meta.url), 'lane'], { stdio: 'ignore' }).on(
    'close',
    () => process.exit(0),
  );
else process.exit(0);
