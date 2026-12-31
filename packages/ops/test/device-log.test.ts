import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deviceLog, noteDevice } from '../src/device-log.js';
import { connect } from './driving/shared.js';

let state = '';
beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), 'appdyno-log-'));
  vi.stubEnv('APPDYNO_STATE_DIR', state);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('keeps what became of each device with its time, a thing said twice in a row once', () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 31, 3, 0, 0) });
  noteDevice('Y9DE', 'live');
  noteDevice('emulator-5554', 'live');
  noteDevice('Y9DE', 'live');
  vi.advanceTimersByTime(63_000);
  noteDevice('Y9DE', 'waiting asleep');
  expect(deviceLog(10)).toEqual([
    { at: Date.UTC(2026, 11, 31, 3, 0, 0), serial: 'Y9DE', said: 'live' },
    { at: Date.UTC(2026, 11, 31, 3, 0, 0), serial: 'emulator-5554', said: 'live' },
    { at: Date.UTC(2026, 11, 31, 3, 1, 3), serial: 'Y9DE', said: 'waiting asleep' },
  ]);
  expect(deviceLog(1).map((l) => l.said)).toEqual(['waiting asleep']);
  // a serial is a person's: no one else on the Mac reads it
  expect(statSync(join(state, 'devices.log')).mode & 0o077).toBe(0);
});

it('stays small however long it runs, and keeps the newest', () => {
  for (let k = 0; k < 6_000; k++) noteDevice('Y9DE', `try ${k} ${'x'.repeat(80)}`);
  const size = (name: string) => statSync(join(state, name)).size;
  expect(size('devices.log') + size('devices.log.1')).toBeLessThan(700_000);
  expect(deviceLog(3_000).at(-1)?.said).toContain('try 5999');
  // a file cut off in the middle of a line, as by a full disk, costs that line alone
  expect(deviceLog(3_000).length).toBeGreaterThan(2_000);
});

it('is in the problem report, each device by a number, with no serial of one that has gone since', async () => {
  noteDevice('Y9DEUKBAT', 'live');
  noteDevice('emulator-5556', 'live');
  noteDevice(undefined, 'awake');
  noteDevice('Y9DEUKBAT', 'stopped: no picture after 10 tries: /Users/someone/x on Y9DEUKBAT');
  noteDevice('Y9DEUKBAT', 'gone from the list');
  const { call } = await connect(new FakeDevice());
  const r = await call('record_session', { kind: 'bug', action: 'write' });
  const text = readFileSync((r.data as { file: string }).file, 'utf8');
  expect(text).toMatch(
    /## What became of the devices\n- \d\d-\d\d \d\d:\d\d:\d\d device 1: live\n/,
  );
  expect(text).toMatch(/ device 2 \(emulator\): live\n/);
  expect(text).toMatch(/ this Mac: awake\n/);
  expect(text).toMatch(/ device 1: stopped: no picture after 10 tries: ~\/x on <device>\n/);
  expect(text).not.toContain('Y9DEUKBAT');
});
