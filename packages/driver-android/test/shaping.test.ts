import type { DeviceError } from '@appdyno/protocol';
import { describe, expect, it } from 'vitest';
import { AndroidShaping, CAP_SAYS, CONSOLE_SAYS } from '../src/shaping.js';

/** What an emulator's console says of its network, as an API 34 one does: slow is the edge speed and 40 ms. */
const status = (shaped: boolean) =>
  shaped
    ? 'Current network status:\n  download speed:     473600 bits/s (57.8 KB/s)\n  upload speed:       473600 bits/s (57.8 KB/s)\n  minimum latency:  40 ms\n  maximum latency:  40 ms\nOK'
    : 'Current network status:\n  download speed:          0 bits/s (0.0 KB/s)\n  upload speed:            0 bits/s (0.0 KB/s)\n  minimum latency:  0 ms\n  maximum latency:  0 ms\nOK';

/** A device of this serial and API level whose download cap is `cap`, and what it was asked. */
const on = (serial: string, sdk: number, cap = 'null') => {
  const asked: string[] = [];
  let shaped = false;
  const shaping = new AndroidShaping(
    serial,
    (c) => {
      asked.push(c);
      if (c.startsWith('getprop')) return Promise.resolve(`${sdk}\n`);
      const put = /settings put global ingress_rate_limit_bytes_per_second (-?\d+)/.exec(c)?.[1];
      if (put) cap = put;
      if (c.startsWith('settings delete')) cap = 'null';
      return Promise.resolve(c.startsWith('settings get') ? `${cap}\n` : '');
    },
    (_what, ...words) => {
      asked.push(`emu ${words.join(' ')}`);
      if (words[1] === 'speed') shaped = words[2] !== 'full';
      return Promise.resolve(words[1] === 'status' ? status(shaped) : 'OK');
    },
  );
  return { shaping, asked };
};

describe('a slow network', () => {
  it('puts back the -1 or 0 a device held for no cap as it, where full deletes the cap', async () => {
    for (const [serial, held] of [
      ['R68T', '-1'],
      ['emulator-5554', '0'],
    ] as const) {
      const { shaping } = on(serial, 34, held);
      const was = await shaping.get();
      await shaping.set('100000');
      await shaping.set(was);
      expect([was, await shaping.get()]).toEqual([`full (${held})`, `full (${held})`]);
    }
  });

  it('is a download cap on a phone with Android 13, which the answer says, and goes at full', async () => {
    const { shaping, asked } = on('R68T', 34);
    expect(await shaping.get()).toBe('full');
    expect(await shaping.set('slow')).toBe(`${CAP_SAYS}, at 30 kB/s`);
    expect(asked).toContain('settings put global ingress_rate_limit_bytes_per_second 29600');
    expect(await shaping.get()).toBe('29600');
    await shaping.set('full');
    expect(await shaping.get()).toBe('full');
    expect(asked.filter((c) => c.startsWith('emu'))).toEqual([]);
  });

  it("caps an emulator's downloads as a phone's from Android 13, as its console does not slow its Wi-Fi", async () => {
    const { shaping, asked } = on('emulator-5554', 37);
    expect(await shaping.set('slow')).toBe(`${CAP_SAYS}, at 30 kB/s`);
    expect(asked).toContain('settings put global ingress_rate_limit_bytes_per_second 29600');
    expect(asked.filter((c) => c.startsWith('emu'))).toEqual([]);
    expect(await shaping.get()).toBe('29600');
    expect(await shaping.set('100000')).toBe(`${CAP_SAYS}, at 100 kB/s`);
    expect(await shaping.get()).toBe('100000');
    await shaping.set('full');
    expect(asked.slice(-3)).toEqual([
      'settings delete global ingress_rate_limit_bytes_per_second',
      'emu network speed full',
      'emu network delay none',
    ]);
    expect(await shaping.get()).toBe('full');
  });

  it('shapes an emulator below Android 13 both ways by its console, its delay in one word', async () => {
    const { shaping, asked } = on('emulator-5554', 30);
    expect(await shaping.get()).toBe('full');
    expect(await shaping.set('slow')).toBe(CONSOLE_SAYS);
    expect(asked).toContain('emu network speed edge');
    // as two words the console reads 40 to 40 ms
    expect(asked).toContain('emu network delay 40:100');
    expect(await shaping.get()).toBe('slow');
    await shaping.set('full');
    expect(await shaping.get()).toBe('full');
  });

  it("caps the device at a speed's download by its name from Android 13, and below it gives the name to an emulator's console", async () => {
    for (const serial of ['R68T', 'emulator-5554']) {
      const { shaping, asked } = on(serial, 37);
      expect(await shaping.set('3g')).toBe(`${CAP_SAYS}, at 240 kB/s`);
      expect(await shaping.get()).toBe('240000');
      expect(await shaping.set('EDGE')).toBe(`${CAP_SAYS}, at 30 kB/s`);
      expect(asked.filter((c) => c.startsWith('emu'))).toEqual([]);
    }
    const { shaping, asked } = on('emulator-5554', 30);
    expect(await shaping.set('umts')).toBe(CONSOLE_SAYS);
    expect(asked.slice(-2)).toEqual(['emu network speed umts', 'emu network delay none']);
    // the console names 3G otherwise
    await shaping.set('3g');
    expect(asked.slice(-2)).toEqual(['emu network speed umts', 'emu network delay none']);
    expect(await shaping.get()).toBe('slow');
  });

  it('refuses a name that loses requests, on every Android device, and says where it is made', async () => {
    for (const [serial, sdk] of [
      ['R68T', 34],
      ['emulator-5554', 37],
      ['emulator-5554', 30],
    ] as const)
      for (const name of ['lossy', 'flaky', 'offline']) {
        const { shaping, asked } = on(serial, sdk);
        const e = (await shaping.set(name).catch((x: unknown) => x)) as DeviceError;
        expect(e).toMatchObject({
          code: 'UNSUPPORTED',
          message: `network ${name}: Android's cap and an emulator's console slow a network, and lose no request`,
        });
        expect(e.hint).toMatch(
          name === 'offline' ? /^airplane on/ : /^an app's own throttle makes/,
        );
        expect(asked).toEqual([]);
      }
  });

  it('is refused on a phone below Android 13, and in words a phone has not', async () => {
    await expect(on('R68T', 32).shaping.set('slow')).rejects.toThrow('Android below 13');
    await expect(on('R68T', 32).shaping.get()).rejects.toThrow('Android below 13');
    await expect(on('R68T', 34).shaping.set('warp')).rejects.toThrow(
      "network on a phone: full, slow, a speed's name or bytes a second, not warp",
    );
    const old = on('emulator-5554', 30);
    expect(await old.shaping.get()).toBe('full');
    await expect(old.shaping.set('100000')).rejects.toThrow('Android below 13');
  });
});
