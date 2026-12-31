import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { followDevice } from '../../hub/src/follow.js';
import { activitySince } from '@appdyno/ops';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { HubRuns } from '../src/hub-run.js';
import { childFile } from './child-file.js';

const dir = mkdtempSync(join(tmpdir(), 'appdyno-hub-run-calls-'));
const command = join(dir, 'command.mjs');

beforeAll(() => childFile('test/hub-run-calls.child.ts', command));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(dir, 'state-')));
});
afterEach(() => vi.unstubAllEnvs());

/** What the device's window is told while `during` goes on, and a look after it. */
async function toldWhile(during: () => unknown) {
  const told: Record<string, unknown>[] = [];
  const off = followDevice('S', { tell: (m) => told.push(m) });
  await during();
  // the window looks four times a second
  await new Promise((r) => setTimeout(r, 600));
  off();
  return told.map((m) => m.op);
}

it('names no agent for a run a person started from the window, nor for a lane of it', async () => {
  const told = await toldWhile(
    () =>
      new Promise<void>((done) => {
        new HubRuns([process.execPath, command, 'run'], process.env, dir).start(
          'tools',
          {},
          (said) => 'code' in (said.run as object) && done(),
        );
      }),
  );
  // both calls were made, and said by no client
  expect(activitySince('S', 0).map((l) => [l.tool, l.client])).toEqual([
    ['press_key', undefined],
    ['press_key', undefined],
  ]);
  expect(told).toEqual([]);
});

it('still says an AI client is there for a command no window started, as an agent may run one in a shell', async () => {
  const told = await toldWhile(() =>
    spawnSync(process.execPath, [command, 'lane'], { env: process.env }),
  );
  expect(told).toEqual(['agent', 'activity']);
});
