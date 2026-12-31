import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppManager } from '@appdyno/core';
import { describe, expect, it, vi } from 'vitest';
import type { Policy } from '../src/index.js';
import { fakeTimed } from '@appdyno/testing/fake-time.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { onDevice } from './power-device.js';

// an Xcode project is built on a Mac: this file holds what a Mac does, on any host
asHost('darwin');

const folder = mkdtempSync(join(tmpdir(), 'appdyno-launch-env-'));

/** What a caller could name to have its own library loaded, by the app's own loader and by a service it starts. */
const LOADS = ['DYLD_INSERT_LIBRARIES', 'DYLD_LIBRARY_PATH', '__XPC_DYLD_INSERT_LIBRARIES'];

/** Each way a caller's environment reaches an app. */
const WAYS: [string, string, (env: Record<string, string>) => Record<string, unknown>][] = [
  ['launch_app', 'launch_app', (env) => ({ env, read: 'none' })],
  [
    'manage_app build_and_run',
    'manage_app',
    (env) => ({ action: 'build_and_run', path: folder, env, read: 'none' }),
  ],
  [
    "a flow's launch",
    'run_flow',
    (env) => {
      const file = join(folder, 'env.flow');
      const pairs = Object.entries(env).map(([k, v]) => `env="${k}=${v}"`);
      writeFileSync(file, `launch ${pairs.join(' ')}\n`);
      return { action: 'run', file };
    },
  ],
];

/** A server of this policy, which asks nobody, on a device that only writes down what it is asked. */
async function server(policy: Partial<Policy>) {
  const { call, device } = await onDevice('android-system-en', {
    policy: { asks: undefined, writeDirs: [folder], ...policy },
  });
  const launchWith = vi.fn(() => Promise.resolve());
  const buildAndInstall = vi.fn(() => Promise.resolve('dev.built'));
  device.apps = { launchWith, buildAndInstall } as unknown as AppManager;
  return { call, launchWith, buildAndInstall };
}

describe.each(WAYS)("a caller's environment by %s", (_, tool, args) => {
  it.each(LOADS)('is refused where it holds %s, and nothing is built or started', async (name) => {
    for (const locked of [false, true]) {
      const { call, launchWith, buildAndInstall } = await server({ locked });
      const r = await call(tool, args({ GREETING: 'hi', [name]: '/tmp/x.dylib' }));
      expect(r, r.text).toMatchObject({ error: true, code: 'POLICY_DENIED' });
      expect([launchWith.mock.calls, buildAndInstall.mock.calls]).toEqual([[], []]);
      if (locked) continue;
      expect(r.text).toContain(
        `${name} loads code into the app, which on a simulator runs on this Mac`,
      );
      expect(r.text).toContain(
        'a probe is put in by launch_app probe or capture_network via probe; the person who runs this server allows it by --allow-build',
      );
    }
  });

  const goesIn = (policy: Partial<Policy>, env: Record<string, string>) =>
    fakeTimed(async () => {
      const { call, launchWith } = await server(policy);
      const r = await call(tool, args(env));
      expect(r.error, r.text).toBe(false);
      expect(launchWith).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ env }));
    });

  it(
    'goes in where the person who started the server allowed what runs on this Mac',
    goesIn({ allowBuild: true }, { DYLD_INSERT_LIBRARIES: '/tmp/x.dylib' }),
  );

  it(
    'goes in as it is where nothing of it loads code',
    goesIn({}, { GREETING: 'hi', MY_DYLD_INSERT_LIBRARIES: 'x' }),
  );
});

it('is never let in by a locked server, however its policy was made', async () => {
  const { call, launchWith } = await server({ locked: true, allowBuild: true });
  const r = await call('launch_app', { env: { DYLD_INSERT_LIBRARIES: '/tmp/x.dylib' } });
  expect(r.code).toBe('POLICY_DENIED');
  expect(launchWith).not.toHaveBeenCalled();
});
