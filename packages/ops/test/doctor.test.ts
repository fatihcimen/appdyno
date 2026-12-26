import type { Check, DeviceProvider } from '@appdyno/core';
import { onHost } from '@appdyno/testing/fake-host.js';
import { describe, expect, it, vi } from 'vitest';
import { doctor } from '../src/doctor.js';

/** A driver that notes which serial it was asked about, as the last of two takes what is its own. */
const provider = (name: string, handles: (serial: string) => boolean) => {
  const asked: (string | undefined)[] = [];
  const p: Pick<DeviceProvider, 'handles' | 'doctor'> = {
    handles,
    doctor: (serial): Promise<Check[]> => {
      asked.push(serial);
      return Promise.resolve([{ name, ok: true, detail: serial ?? 'this machine' }]);
    },
  };
  return { asked, provider: p as DeviceProvider };
};

const SIMULATOR = '068C4966-8472-4807-976C-981BBE157DCA';

describe('doctor', () => {
  const drivers = () => ({
    android: provider('android', () => true),
    apple: provider('apple', (s) => s === SIMULATOR),
  });

  it('asks about a device only the driver that would open it', async () => {
    const { android, apple } = drivers();
    await doctor({ providers: [android.provider, apple.provider], serial: SIMULATOR });
    expect(android.asked).toEqual([undefined]);
    expect(apple.asked).toEqual([SIMULATOR]);
  });

  it('leaves a device to the only driver that takes it', async () => {
    const { android, apple } = drivers();
    await doctor({ providers: [android.provider, apple.provider], serial: 'emulator-5554' });
    expect(android.asked).toEqual(['emulator-5554']);
    expect(apple.asked).toEqual([undefined]);
  });

  it('asks about this machine alone with no device named', async () => {
    const { android, apple } = drivers();
    await doctor({ providers: [android.provider, apple.provider] });
    expect(android.asked).toEqual([undefined]);
    expect(apple.asked).toEqual([undefined]);
  });

  it("warns of a platform's missing tool while another platform works, and fails where none does", async () => {
    const lacking = (name: string, has: boolean) =>
      ({
        handles: () => false,
        doctor: () =>
          Promise.resolve([
            has
              ? { name, ok: true, detail: 'found' }
              : { name, ok: false, warn: true, blocks: true, detail: 'not found' },
          ]),
      }) as unknown as DeviceProvider;
    const failing = (checks: Check[]) => checks.filter((c) => !c.ok && !c.warn).map((c) => c.name);
    const some = await doctor({ providers: [lacking('adb', false), lacking('xcode', true)] });
    expect(failing(some)).toEqual([]);
    const none = await doctor({ providers: [lacking('adb', false), lacking('xcode', false)] });
    expect(failing(none)).toContain('devices');
  });

  it("on Linux says in one line what the host cannot do, in place of the Mac's compiler and its advice", async () => {
    const linux = await onHost('linux', () => doctor({ providers: [] }));
    expect(linux.map((c) => c.name)).toEqual(['node', 'host']);
    expect(linux[1]).toEqual({
      name: 'host',
      ok: true,
      detail:
        "Linux, for Android: iOS devices, the live window, the hub and reading a picture's words need a Mac",
    });
    // the app's helpers, which a Mac with them compiles nothing for: no host line there
    vi.stubEnv('APPDYNO_HELPERS', '/Applications/Appdyno.app/Contents/Helpers');
    const mac = await onHost('darwin', () => doctor({ providers: [] }));
    vi.unstubAllEnvs();
    expect(mac.map((c) => c.name)).toEqual(['node']);
  });
});
