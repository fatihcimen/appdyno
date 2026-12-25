import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureFolder, writeControl } from '@appdyno/core';
import { captures, DEFAULT_POLICY, ruleStep } from '@appdyno/ops';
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

/** The tools of a window whose proxy capture logged the one request `line`, answered with `body`, and what they told it. */
function toolsOn(line: Record<string, unknown>, body?: string) {
  const device = new FakeDevice(nextSerial());
  const { dir, log } = captureFolder();
  if (body !== undefined) {
    const kept = { requestHeaders: {}, responseHeaders: {}, responseBody: body };
    writeFileSync(join(dir, 'bodies', '0.json'), JSON.stringify(kept));
  }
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
  return { tools, told };
}

/** What the window is told of that request, chosen in its list. */
async function shown(line: Record<string, unknown>) {
  const { tools, told } = toolsOn(line);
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

it.each([
  ['a number', 'items[1].price', 'items[1].price=7.5'],
  ['a text that no other value reads as', 'plan', 'plan=free'],
  ['a text that reads as a number, in its quotes', 'code', 'code="42"'],
  ['null', 'next', 'next=null'],
  ['one that is hidden, left for the person to write', 'token', 'token='],
  ['one hidden with no quotes around it', 'pin', 'pin='],
  ['one the answer no longer has', 'gone.away', 'gone.away='],
])("opens a rule that changes one value of the server's answer: %s", async (_, path, word) => {
  const { tools, told } = toolsOn(
    { status: 200, detail: '0' },
    '{"items":[{"price":3},{"price":7.5}],"plan":"free","code":"42","next":null,"token":"tok-0042","pin":4321}',
  );
  await tools.mockFrom(0, path);
  const { rule, fields } = told.at(-1) as { rule: string; fields: Record<string, string> };
  expect(ruleStep(rule).args).toEqual({ request: 'a.test/y', method: 'GET', set: [word] });
  expect(fields).toMatchObject({ host: 'a.test', path: '/y', method: 'GET' });
  expect(fields.body).toBeUndefined();
});
