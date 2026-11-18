import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { must } from '@appdyno/core';
import { holder } from '@appdyno/ops';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { openDevice } from '../src/device.js';
import { connect, poolStatus } from '../src/library.js';

vi.mock('../src/providers.js', () => ({
  deviceProviders: () => [
    {
      list: () =>
        Promise.resolve(
          ['emulator-5560', 'emulator-5554'].map((serial) => ({
            serial,
            state: 'device',
            ready: true,
          })),
        ),
      handles: () => true,
      open: (serial: string) => new FakeDevice(serial),
    },
  ],
}));

const was = process.env.APPDYNO_STATE_DIR;
// claims and lines of their own: another test's devices are not this one's
beforeAll(() => {
  const state = mkdtempSync(join(tmpdir(), 'appdyno-pool-lib-'));
  process.env.APPDYNO_STATE_DIR = state;
  mkdirSync(join(state, 'pool'), { recursive: true });
  writeFileSync(
    join(state, 'pool', 'pool.json'),
    JSON.stringify({
      devices: [
        {
          serial: 'emulator-5560',
          platform: 'android',
          name: 'pool-a',
          from: 'Pixel_9',
          made: '2026-11-18T10:00:00.000Z',
        },
      ],
    }),
  );
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
});

describe('a program', () => {
  it('connects to a free device of the pool by its name, and lets it go at close', async () => {
    const app = connect({ device: 'pool:android' });
    expect((await app.tool('read_screen', {})).data.elements).toBeGreaterThan(0);
    expect(holder('emulator-5560')).toMatchObject({ pid: process.pid, tool: 'appdyno library' });
    await app.close();
    expect(holder('emulator-5560')).toBeUndefined();
  });

  it('opens one too, refused in line past its wait while it is held, and never shared', async () => {
    const d = await openDevice('pool:android');
    expect(d.serial).toBe('emulator-5560');
    await expect(openDevice('pool:android', { waitMs: 600 })).rejects.toMatchObject({
      code: 'DEVICE_CLAIMED',
      message: `queued: 1st of 1 for pool:android; held: pool-a by pid ${process.pid} (appdyno device) since ${must(holder('emulator-5560'), 'its holder').since}`,
    });
    await expect(openDevice('pool', { share: true })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    await d.close();
    expect(holder('emulator-5560')).toBeUndefined();
  });

  it('waits for a device by its serial that another process holds, as long as waitMs says', async () => {
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    try {
      const pid = must(other.pid, "the other's pid");
      const started = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
        encoding: 'utf8',
      }).trim();
      const claim = join(
        must(process.env.APPDYNO_STATE_DIR, 'the state'),
        'claims',
        'emulator-5554.json',
      );
      mkdirSync(dirname(claim), { recursive: true });
      writeFileSync(claim, JSON.stringify({ pid, started, tool: 'appdyno mcp', since: 'then' }));
      await expect(openDevice('emulator-5554')).rejects.toMatchObject({ code: 'DEVICE_CLAIMED' });
      const waiting = openDevice('emulator-5554', { waitMs: 20_000 });
      setTimeout(() => other.kill('SIGKILL'), 700);
      const d = await waiting;
      expect(holder('emulator-5554')).toMatchObject({ pid: process.pid });
      await d.close();
    } finally {
      other.kill('SIGKILL');
    }
  });

  it('reads the pool as appdyno pool status --json gives it', async () => {
    const status = await poolStatus();
    expect(status.devices).toEqual([
      {
        serial: 'emulator-5560',
        platform: 'android',
        name: 'pool-a',
        from: 'Pixel_9',
        made: '2026-11-18T10:00:00.000Z',
        state: 'running',
      },
    ]);
    expect(status.waiting).toEqual([]);
    expect(status.host.mostUp).toBeGreaterThan(0);
  });

  it('is refused a wait that is no number of ms', async () => {
    expect(() => connect({ waitMs: -1 })).toThrow(
      expect.objectContaining({
        code: 'INVALID_ARGUMENT',
        message: 'waitMs is a number of ms, 0 or more',
      }),
    );
    await expect(openDevice('emulator-5554', { waitMs: '5' as never })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });
});
