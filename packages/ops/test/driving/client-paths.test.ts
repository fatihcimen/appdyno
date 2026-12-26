import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

/**
 * Each path a tool call names, read where a tool reads and nowhere else: a server started with one folder to write in,
 * and beside it one it may not read.
 */
describe('a path a call names', () => {
  let served: string;
  let away: string;
  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), 'appdyno-paths-'));
    served = join(root, 'served');
    away = join(root, 'away');
    mkdirSync(served);
    mkdirSync(away);
  });
  afterEach(() => vi.unstubAllEnvs());
  const server = () => connect(new FakeDevice(), { policy: { writeDirs: [served] } });
  const refused = (r: { error: boolean; data: { code?: string } }) => {
    expect(r.error).toBe(true);
    return r.data.code;
  };

  it('pushes no folder outside to an app, nor installs a package or offers the builds of a folder outside', async () => {
    const { call } = await server();
    mkdirSync(join(away, 'data'));
    writeFileSync(join(away, 'app.apk'), 'not a package');
    writeFileSync(join(served, 'a.apk'), 'not a package');
    expect(
      refused(
        await call('transfer_files', { action: 'push', path: join(away, 'data'), app: 'dev.app' }),
      ),
    ).toBe('POLICY_DENIED');
    expect(
      refused(await call('manage_app', { action: 'install', path: join(away, 'app.apk') })),
    ).toBe('POLICY_DENIED');
    expect(refused(await call('manage_app', { action: 'install', path: away }))).toBe(
      'POLICY_DENIED',
    );
    expect(
      refused(
        await call('manage_app', {
          action: 'install',
          files: [join(served, 'a.apk'), join(away, 'app.apk')],
        }),
      ),
    ).toBe('POLICY_DENIED');
  });

  it('installs a package from the downloads, and none a link there leads out to, nor any other file there', async () => {
    // a home of this test's own: no file of this Mac's is touched
    const home = mkdtempSync(join(tmpdir(), 'appdyno-home-'));
    vi.stubEnv('HOME', home);
    const downloads = join(home, 'Downloads');
    mkdirSync(downloads);
    writeFileSync(join(downloads, 'shop.apk'), '');
    writeFileSync(join(away, 'other.apk'), '');
    symlinkSync(join(away, 'other.apk'), join(downloads, 'other.apk'));
    const given: unknown[] = [];
    const install = (path: unknown) => {
      given.push(path);
      return Promise.resolve([]);
    };
    const device = Object.assign(new FakeDevice(), { apps: { install } });
    const { call } = await connect(device, { policy: { writeDirs: [served] } });
    const shop = join(downloads, 'shop.apk');
    expect((await call('manage_app', { action: 'install', path: shop })).error).toBe(false);
    expect(given).toEqual([shop]);
    const linked = join(downloads, 'other.apk');
    expect(refused(await call('manage_app', { action: 'install', path: linked }))).toBe(
      'POLICY_DENIED',
    );
    expect(refused(await call('read_logs', { source: 'crashes', symbols: downloads }))).toBe(
      'POLICY_DENIED',
    );
    expect(given).toHaveLength(1);
  });

  it('reads no symbols outside, and says nothing of whether they are there', async () => {
    const { call } = await server();
    for (const symbols of [away, join(away, 'none.dSYM')])
      expect(refused(await call('read_logs', { source: 'crashes', symbols }))).toBe(
        'POLICY_DENIED',
      );
  });

  it('answers a rule from no file outside, there or not', async () => {
    const { call } = await server();
    writeFileSync(join(away, 'body.json'), '{}');
    for (const file of ['body.json', 'none.json'])
      expect(
        refused(
          await call('capture_network', {
            action: 'mock',
            rules: [`example.test/a body=@${join(away, file)}`],
          }),
        ),
      ).toBe('POLICY_DENIED');
  });

  it('follows no link of a visual baseline that leads out', async () => {
    const { call } = await server();
    writeFileSync(join(away, 'shot.png'), 'not a picture');
    mkdirSync(join(served, 'shots'));
    symlinkSync(join(away, 'shot.png'), join(served, 'shots', 'home.png'));
    const r = await call('check_screen', {
      check: 'visual',
      name: 'home',
      dir: join(served, 'shots'),
    });
    expect(refused(r)).toBe('POLICY_DENIED');
  });

  it('takes a key of the kept runs as a name, never a path', async () => {
    const { call } = await server();
    for (const key of [{ app: '../..' }, { scenario: '..' }, { deviceClass: 'a/b' }])
      expect(refused(await call('compare_performance', { ...key }))).toBe('INVALID_ARGUMENT');
  });
});
