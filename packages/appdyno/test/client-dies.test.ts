import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { childFile } from './child-file.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-client-dies-'));
const processes = join(dir, 'processes.mjs');
const started: ChildProcess[] = [];

beforeAll(() => childFile('test/client-dies.child.ts', processes));

afterAll(() => {
  for (const c of started) c.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
});

it('a client killed in the middle of a call leaves the device as it was', async () => {
  const settings = join(dir, 'settings.json');
  const values = () => JSON.parse(readFileSync(settings, 'utf8')) as Record<string, string>;
  writeFileSync(settings, JSON.stringify({ dark_mode: 'no', text_size: '1.0' }));
  const client = spawn(process.execPath, [processes, 'client', settings], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, APPDYNO_STATE_DIR: join(dir, 'state') },
  });
  started.push(client);
  await expect.poll(() => existsSync(`${settings}.busy`), { timeout: 20_000 }).toBe(true);
  expect(values().dark_mode).toBe('yes');
  // the server writes its next log line to a pipe with nobody at the other end, before it reads that the client has gone
  client.kill('SIGKILL');
  await expect.poll(() => values().dark_mode, { timeout: 20_000 }).toBe('no');
});
