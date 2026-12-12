import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFolder, writeControl } from '@appdyno/core';
import { captures, DEFAULT_POLICY } from '@appdyno/ops';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { networkTools } from '../src/window-network-tools.js';
import { nextSerial } from './window-setup.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-tools-'));
  process.env.APPDYNO_STATE_DIR = state;
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

/** What the window is told of the one request a proxy capture logged as `line`. */
async function shown(line: Record<string, unknown>) {
  const device = new FakeDevice(nextSerial());
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: true, rules: [] });
  writeFileSync(log, JSON.stringify({ at: 1_000, method: 'GET', url: 'http://a.test/y', ...line }));
  captures.write(device.serial, {
    via: 'proxy',
    since: Date.now(),
    handle: { via: 'proxy', dir, log, port: 1, ca: join(dir, 'ca.pem') },
    proxy: '127.0.0.1:1',
    bodies: true,
  });
  const told: Record<string, unknown>[] = [];
  const tools = networkTools(
    device,
    DEFAULT_POLICY,
    (m) => told.push(m),
    () => undefined,
    () => Promise.reject(new Error('no op is called for a request shown')),
  );
  await tools.detail(0);
  return told.at(-1);
}

it("gives with a request a rule's set= changed what of the rule it could not set, as an agent reads it", async () => {
  expect(
    await shown({ status: 200, ms: 4, bytes: 2, how: 'changed', unset: 'its body is not JSON' }),
  ).toMatchObject({
    detail: { id: 0, request: { how: 'changed', unset: 'its body is not JSON' } },
  });
});

it("gives with a request that failed the transport's own number, by which the window tells one that reached no server", async () => {
  const error = 'The Internet connection appears to be offline.';
  expect(await shown({ status: 0, ms: 2, bytes: 0, error, code: -1009 })).toMatchObject({
    detail: { id: 0, request: { error, code: -1009 } },
  });
});
