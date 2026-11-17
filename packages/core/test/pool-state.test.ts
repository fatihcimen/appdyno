import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { joinLine, poolDevices, poolFile, thisOwner, waitersFor } from '../src/index.js';

const was = process.env.APPDYNO_STATE_DIR;
// a line of its own: another test's waiters are not this one's
beforeAll(() => {
  process.env.APPDYNO_STATE_DIR = mkdtempSync(join(tmpdir(), 'appdyno-pool-'));
});
afterAll(() => {
  process.env.APPDYNO_STATE_DIR = was;
});

describe('the line for a device', () => {
  it('orders waiters by when they came, two of one process in one millisecond apart', () => {
    const places = [
      joinLine('pool:ios', 'a'),
      joinLine('pool:ios', 'b'),
      joinLine('pool:ios', 'c'),
    ];
    expect(waitersFor('pool:ios').map((w) => w.owner.tool)).toEqual(['a', 'b', 'c']);
    places[1]?.leave();
    expect(waitersFor('pool:ios').map((w) => w.owner.tool)).toEqual(['a', 'c']);
    for (const p of places) p.leave();
    expect(waitersFor('pool:ios')).toEqual([]);
    expect(waitersFor('pool:android')).toEqual([]);
  });

  it('skips a dead waiter and removes its file, and leaves one it cannot read', () => {
    const mine = joinLine('emulator-5554', 'mine');
    const dir = dirname(mine.file);
    const dead = join(dir, '1000-1-0.json');
    writeFileSync(dead, JSON.stringify({ ...thisOwner('gone'), pid: spawnSync('true').pid }));
    const unread = join(dir, '1001-1-0.json');
    writeFileSync(unread, '{');
    expect(waitersFor('emulator-5554').map((w) => w.owner.tool)).toEqual(['mine']);
    expect(existsSync(dead)).toBe(false);
    expect(existsSync(unread)).toBe(true);
    mine.leave();
  });

  it('reads the pool from its file, and none where none was made', () => {
    expect(poolDevices()).toEqual([]);
    const device = {
      serial: 'emulator-5560',
      platform: 'android',
      name: 'Pixel-pool-1',
      from: 'Pixel_9',
      made: '2026-11-18T10:00:00.000Z',
    };
    mkdirSync(dirname(poolFile()), { recursive: true });
    writeFileSync(poolFile(), JSON.stringify({ devices: [device] }));
    expect(poolDevices()).toEqual([device]);
  });
});
