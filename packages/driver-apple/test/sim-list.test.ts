import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { deviceSetStamp, heldList } from '../src/sim-list.js';

describe("simctl's list, held while the device set stands", () => {
  const counted = () => {
    let asked = 0;
    return {
      ask: () => Promise.resolve(++asked),
      get asked() {
        return asked;
      },
    };
  };

  it('answers everyone who asks with one call while the set is as it was', async () => {
    const tool = counted();
    const answers = await Promise.all([
      heldList('a', tool.ask, 'set 1', 1_000),
      heldList('a', tool.ask, 'set 1', 1_500),
      heldList('a', tool.ask, 'set 1', 9_000),
    ]);
    expect(answers).toEqual([1, 1, 1]);
    expect(tool.asked).toBe(1);
  });

  it('asks again once a file of the set changed, past its time, or with no stamp to go by', async () => {
    const tool = counted();
    expect(await heldList('b', tool.ask, 'set 1', 1_000)).toBe(1);
    expect(await heldList('b', tool.ask, 'set 2', 1_100)).toBe(2);
    expect(await heldList('b', tool.ask, 'set 2', 11_200)).toBe(3);
    expect(await heldList('b', tool.ask, '', 11_300)).toBe(4);
    expect(await heldList('b', tool.ask, '', 11_400)).toBe(5);
  });

  it('keeps no failure', async () => {
    let calls = 0;
    const flaky = () =>
      ++calls === 1 ? Promise.reject(new Error('busy')) : Promise.resolve(calls);
    await expect(heldList('c', flaky, 'set 1', 1_000)).rejects.toThrow('busy');
    expect(await heldList('c', flaky, 'set 1', 1_100)).toBe(2);
  });

  const devices = mkdtempSync(join(tmpdir(), 'appdyno-set-'));
  afterAll(() => rmSync(devices, { recursive: true, force: true }));

  it("changes as a simulator's file is written, one is made, or one goes", () => {
    writeFileSync(join(devices, 'device_set.plist'), '');
    mkdirSync(join(devices, 'A'));
    writeFileSync(join(devices, 'A', 'device.plist'), '');
    utimesSync(join(devices, 'A', 'device.plist'), 1, 1);
    const first = deviceSetStamp(devices);
    expect(deviceSetStamp(devices)).toBe(first);
    utimesSync(join(devices, 'A', 'device.plist'), 2, 2);
    const booted = deviceSetStamp(devices);
    expect(booted).not.toBe(first);
    mkdirSync(join(devices, 'B'));
    const made = deviceSetStamp(devices);
    expect(made).not.toBe(booted);
    rmSync(join(devices, 'B'), { recursive: true });
    expect(deviceSetStamp(devices)).toBe(booted);
    expect(deviceSetStamp(join(devices, 'none'))).toBe('');
  });
});
