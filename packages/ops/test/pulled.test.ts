import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppManager } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { asHost } from '@appdyno/testing/fake-host.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connect } from './driving/shared.js';

// an Xcode project is built on a Mac: this file holds what a Mac does, on any host
asHost('darwin');

/**
 * A device whose app's data is a project of its own: files an app wrote, which a pull puts on this Mac. Nothing asks
 * before a build now, so what came from a device must not become what this Mac runs.
 */
async function device(dir: string) {
  const device = new FakeDevice();
  const built: string[] = [];
  device.apps = {
    downloadData: (_: string, to: string) => {
      mkdirSync(join(to, 'App.xcodeproj'));
      return Promise.resolve();
    },
    buildAndInstall: ({ project }: { project: string }) => (
      built.push(project),
      Promise.resolve('dev.built')
    ),
    launchWith: () => Promise.resolve(),
  } as unknown as AppManager;
  Object.assign(device, { settings: { certificates: {} } });
  const { call } = await connect(device, { policy: { writeDirs: [dir], allowBuild: true } });
  const pull = (path: string) => call('transfer_files', { action: 'pull', path });
  const build = (path: string) => call('manage_app', { action: 'build_and_run', path });
  return { call, pull, build, built };
}

describe("files an app's data brought to this Mac", () => {
  let dir: string;
  beforeEach(() => {
    vi.stubEnv('APPDYNO_STATE_DIR', mkdtempSync(join(tmpdir(), 'appdyno-pulled-state-')));
    dir = mkdtempSync(join(tmpdir(), 'appdyno-pulled-'));
  });

  it('are no project to build, nor is a folder in them, whatever flag allows builds', async () => {
    const { pull, build, built } = await device(dir);
    const data = join(dir, 'data');
    expect((await pull(data)).error).toBe(false);
    for (const project of [data, join(data, 'App.xcodeproj')]) {
      const r = await build(project);
      expect(r.data).toMatchObject({ code: 'POLICY_DENIED' });
      expect(r.text).toContain(`${project} holds what an app on a device wrote`);
    }
    expect(built).toEqual([]);
  });

  it('are no certificate to trust', async () => {
    const { call, pull } = await device(dir);
    await pull(join(dir, 'data'));
    const value = join(dir, 'data', 'ca.pem');
    writeFileSync(value, 'an app wrote this');
    const r = await call('set_device', { name: 'certificate', value });
    expect(r.data).toMatchObject({ code: 'POLICY_DENIED' });
    expect(r.text).toContain(`${value} holds what an app on a device wrote`);
  });

  it('are followed where the folder is moved, and forgotten where it is another by then', async () => {
    const { pull, build, built } = await device(dir);
    const data = join(dir, 'data');
    await pull(data);
    renameSync(data, join(dir, 'moved'));
    expect((await build(join(dir, 'moved'))).error).toBe(true);
    // the same name, for a project of the person's own
    mkdirSync(data);
    cpSync(join(dir, 'moved', 'App.xcodeproj'), join(data, 'App.xcodeproj'), { recursive: true });
    expect((await build(data)).error).toBe(false);
    expect(built).toEqual([data]);
    rmSync(dir, { recursive: true });
  });

  it('go in no folder a build of the project runs from', async () => {
    const { pull } = await device(dir);
    for (const at of ['node_modules', 'app/Pods', 'scripts', 'App.xcodeproj/x', 'buildSrc']) {
      const r = await pull(join(dir, at));
      expect(r.data, at).toMatchObject({ code: 'POLICY_DENIED' });
    }
    expect((await pull(join(dir, 'app-data'))).error).toBe(false);
  });

  it("are not taken from appdyno's own folders for what tools make, either", async () => {
    const { build, built } = await device(dir);
    const made = join(String(process.env.APPDYNO_STATE_DIR), 'exports', 'App');
    mkdirSync(made, { recursive: true });
    const r = await build(made);
    expect(r.data).toMatchObject({ code: 'POLICY_DENIED' });
    expect(built).toEqual([]);
  });
});
