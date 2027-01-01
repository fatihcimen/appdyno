import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { running } from './network-running.js';

let state: string;
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-bytes-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(state, { recursive: true, force: true });
});

const BYTES = Buffer.from([0x0a, 0x06, ...Buffer.from('s3cret'), 0x10, 0xff]).toString('base64');
const answered = (mimeType: string, text: string) => ({
  startedDateTime: '2026-11-20T10:00:00.000Z',
  time: 10,
  request: { method: 'GET', url: 'https://shop.test/', headers: [] },
  response: { status: 200, headers: [], content: { size: 10, mimeType, encoding: 'base64', text } },
});

it("tells the bytes of a file's answer that is no text only to a person who asked for real values", async () => {
  const p = running(1);
  const file = join(state, 'shop.har');
  const entries = [
    answered('application/x-protobuf', BYTES),
    answered('application/json', Buffer.from('{"a":1}').toString('base64')),
  ];
  writeFileSync(file, JSON.stringify({ log: { entries } }));
  await p.after(() => p.control({ name: 'networkHar', file }), true);
  const detail = async (id: number, real?: boolean) => {
    await p.after(() => p.control({ name: 'networkDetail', id, ...(real && { real }) }));
    return (p.last() as { detail?: Record<string, unknown> }).detail;
  };
  const hidden = await detail(0);
  expect(hidden).toMatchObject({ responseBodySize: 10, responseCoded: true });
  expect(JSON.stringify(hidden)).not.toContain(BYTES);
  expect(await detail(0, true)).toMatchObject({ responseBytes: BYTES });
  const text = await detail(1, true);
  expect(text).toMatchObject({ responseBody: '{"a":1}' });
  expect(text).not.toHaveProperty('responseBytes');
  expect(text).not.toHaveProperty('responseCoded');
});
