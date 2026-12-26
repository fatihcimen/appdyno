import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { opCaller, checkedOps } from '@appdyno/testing/calls.js';
import { DEFAULT_POLICY, ServerContext } from '../src/index.js';

/** A shop's session: 16 requests to four hosts, a checkout refused, failed and taken, a timeout, and GraphQL. */
export const SHOP = readFileSync(
  join(import.meta.dirname, '../../testing/src/fixtures/shop.har'),
  'utf8',
);

/** `capture_network` as a client calls it, with no capture on its device, and the shop's session in a file. */
export function shop(text = SHOP) {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-har-read-'));
  const har = join(dir, 'shop.har');
  writeFileSync(har, text);
  const device = new FakeDevice(`har-${dir.slice(-6)}`);
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, writeDirs: [dir] },
    [
      {
        list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
        handles: () => true,
        open: () => device,
      },
    ],
    { device: device.serial },
  );
  const call = opCaller(checkedOps(ctx));
  const network = (args: Record<string, unknown>) => call('capture_network', { har, ...args });
  return { dir, har, device, network };
}
