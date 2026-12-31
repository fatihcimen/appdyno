// The processes of client-dies.test.ts: a client, the server it starts, and what that server hands its device to. Real
// ones: what is tested is a client that dies, which closes all three of the server's pipes at once.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DeviceSettings, SettingName } from '@appdyno/core';
import { must } from '@appdyno/core';
import { DEFAULT_POLICY, PUT_BACK_TOOL, ServerContext } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { serveCommand } from '../src/serve.js';

const [mode, on, ...flags] = process.argv.slice(2);
/** The device's settings, which outlive each process, as a device's do. */
const file = must(on, 'the file of its settings');

type Values = Record<string, string>;
const values = () => JSON.parse(readFileSync(file, 'utf8')) as Values;

/** Until the client is dead, with this process held at its work: nothing of what the pipes say is read meanwhile. */
function busyUntilItDies() {
  const client = process.ppid;
  writeFileSync(`${file}.busy`, '');
  while (process.ppid === client) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
}

function serve() {
  const settings = {
    get: (name: SettingName) => {
      if (name === 'text_size') busyUntilItDies();
      return Promise.resolve(values()[name]);
    },
    set: (name: SettingName, value: string) => {
      writeFileSync(file, JSON.stringify({ ...values(), [name]: value }));
      return Promise.resolve();
    },
  } as unknown as DeviceSettings;
  const device = Object.assign(new FakeDevice(), { settings });
  const provider = {
    list: () => Promise.resolve([{ serial: device.serial, state: 'device', ready: true }]),
    handles: () => true,
    open: () => device,
  };
  return serveCommand(
    flags,
    (given) =>
      new ServerContext(DEFAULT_POLICY, [provider], {
        device: device.serial,
        tool: given['put-back-after'] ? PUT_BACK_TOOL : 'appdyno mcp',
      }),
  );
}

/** A client in the middle of a call: dark mode is on, and the call after it is still at work. */
function client() {
  const server = spawn(process.execPath, [fileURLToPath(import.meta.url), 'server', file], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const say = (line: object) =>
    server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...line })}\n`);
  const call = (id: number, args: object) => {
    say({ id, method: 'tools/call', params: { name: 'set_device', arguments: args } });
  };
  let said = '';
  server.stdout.on('data', (chunk) => {
    said += String(chunk);
    const lines = said.split('\n');
    said = lines.pop() ?? '';
    for (const line of lines) {
      const { id } = JSON.parse(line) as { id?: number };
      if (id === 1) {
        say({ method: 'notifications/initialized' });
        call(2, { name: 'dark_mode', value: 'yes' });
      }
      if (id === 2) call(3, { name: 'text_size' });
    }
  });
  server.stderr.resume();
  say({
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'Acme Agent', version: '1' },
    },
  });
}

if (mode === 'client') client();
else await serve();
