import { describe, expect, it } from 'vitest';
import { deviceMb } from '../src/device-memory.js';

const SIM = '9BE770B3-66F2-43E9-B090-800C3E20E1CD';
const OTHER = '8583DB55-7BD2-40D3-A02B-0E53830E66B6';
const devices = '/Users/me/Library/Developer/CoreSimulator/Devices';

/** A process table as `ps -axww -o pid=,ppid=,rss=,command=` gives it, resident memory in KB. */
const TABLE = [
  `  89005     1  20480 launchd_sim ${devices}/${SIM}/data/var/run/launchd_bootstrap.plist`,
  `  89010 89005 102400 /Library/Developer/CoreSimulator/Volumes/iOS_27C5/SpringBoard`,
  `  89020 89010  51200 /Users/me/Library/Developer/CoreSimulator/Devices/${SIM}/data/Containers/Bundle/App`,
  `  68114     1  30720 launchd_sim ${devices}/${OTHER}/data/var/run/launchd_bootstrap.plist`,
  `  68120 68114 409600 /Library/Developer/CoreSimulator/Volumes/iOS_27C5/backboardd`,
  `   4100     1   9216 /Users/me/Library/Android/sdk/emulator/emulator -avd lane -port 5556`,
  `   4101  4100 2097152 /Users/me/Library/Android/sdk/emulator/qemu/darwin-aarch64/qemu-system-aarch64 -avd lane -port 5556 -read-only`,
  `   4200     1 1048576 /Users/me/Library/Android/sdk/emulator/qemu/darwin-aarch64/qemu-system-aarch64 -avd other -port 55560`,
].join('\n');

describe("a device's memory", () => {
  it("sums a simulator's launchd_sim and all under it, and no other simulator's", () => {
    expect(deviceMb(TABLE, SIM)).toBe(170);
    expect(deviceMb(TABLE, OTHER)).toBe(430);
  });

  it("is an emulator's own process, by its console port alone", () => {
    expect(deviceMb(TABLE, 'emulator-5556')).toBe(2048);
    expect(deviceMb(TABLE, 'emulator-5554')).toBeUndefined();
  });

  it('is none for a device the table does not hold, as a phone', () => {
    expect(deviceMb(TABLE, '00001234-0123456789ABCDEF')).toBeUndefined();
    expect(deviceMb('', SIM)).toBeUndefined();
  });
});
