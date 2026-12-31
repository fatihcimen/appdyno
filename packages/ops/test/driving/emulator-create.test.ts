import { type NewDevice, type VirtualCatalog, type VirtualDevices } from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';
import { describe, expect, it, vi } from 'vitest';
import { askInApp, DEFAULT_POLICY, type Policy, ServerContext } from '../../src/index.js';
import type { Result } from './shared.js';

const IMAGE = 'system-images;android-36;google_apis;arm64-v8a';
const FETCH = {
  parts: ["Android's emulator 37.3.10", 'the system image of Android 16 (API 36)'],
  bytes: 2_293_321_026,
  disk: 7_789_740_007,
  terms:
    "Google's Android Software Development Kit License Agreement (https://developer.android.com/studio/terms)",
};

/** Emulators of a Mac with no SDK: Google's image to download, or one already here. */
class Emulators implements VirtualDevices {
  readonly kind = 'emulator';
  readonly platform = 'android';
  made: NewDevice[] = [];
  constructor(private readonly fetch?: typeof FETCH) {}
  startable = () => Promise.resolve([]);
  boot = () => Promise.resolve('emulator-5554');
  shutdown = () => Promise.resolve();
  catalog = (): Promise<VirtualCatalog> =>
    Promise.resolve({
      models: [
        { id: 'small_phone', name: 'Small Phone' },
        { id: 'pixel_7', name: 'Pixel 7' },
      ],
      systems: [
        { id: IMAGE, name: 'API 36, google apis', ...(this.fetch && { fetch: this.fetch }) },
      ],
    });
  create = (d: NewDevice) => {
    this.made.push(d);
    return Promise.resolve('appdyno_pixel_7');
  };
}

/** A server over the emulators, whose client answers a question as `answer` says, or cannot ask one. */
async function onMac(
  emulators: Emulators,
  answer?: 'accept' | 'decline',
  policy: Partial<Policy> = {},
  inApp = false,
) {
  const ctx = new ServerContext(
    { ...DEFAULT_POLICY, asks: 'person', ...policy },
    [
      {
        list: () => Promise.resolve([]),
        handles: () => true,
        open: () => new FakeDevice('emulator-5554'),
        virtual: emulators,
      },
    ],
    { app: 'dev.app' },
  );
  const asked: string[] = [];
  const window = vi.fn(askInApp(ctx));
  const client = await linkedClient(
    ctx,
    undefined,
    answer && ((q) => (asked.push(q), answer)),
    undefined,
    inApp ? window : undefined,
  );
  const r = (await client.callTool({
    name: 'manage_simulator',
    arguments: { action: 'create', name: 'Android' },
  })) as Result;
  const text = r.content.map((c) => c.text ?? '').join('\n');
  return {
    r,
    text,
    asked,
    ctx,
    window,
    data: r.structuredContent as { code?: string; hint?: string },
  };
}

describe('an Android emulator on request', () => {
  it('asks the person, saying what it downloads, how large, and whose terms the yes accepts, then makes one', async () => {
    const emulators = new Emulators(FETCH);
    const { text, asked, ctx } = await onMac(emulators, 'accept');
    expect(asked).toEqual([
      `Download ${FETCH.parts.join(' and ')} (2.3 GB, and 7.8 GB on disk while unpacked) from Google, and make an emulator of them on this Mac? By saying yes you accept ${FETCH.terms}.`,
    ]);
    expect(emulators.made).toEqual([{ name: '', model: 'pixel_7', system: IMAGE, fetch: true }]);
    expect(text).toContain(
      'a new Pixel 7 of API 36, google apis is up and selected as emulator-5554',
    );
    expect(text).toMatch(
      /downloaded .* \(2\.3 GB\) in \d+ s, once: the next create downloads nothing/,
    );
    expect(ctx.selected).toBe('emulator-5554');
  });

  it('downloads nothing on a no', async () => {
    const emulators = new Emulators(FETCH);
    const { data } = await onMac(emulators, 'decline');
    expect(data.code).toBe('PERMISSION_REQUIRED');
    expect(emulators.made).toEqual([]);
  });

  it("is refused where nobody can be asked, and the app's window, which asks of a device, is not opened for it", async () => {
    const emulators = new Emulators(FETCH);
    const { data, window } = await onMac(emulators, undefined, {}, true);
    expect(data.code).toBe('PERMISSION_REQUIRED');
    expect(data.hint).toContain('by New Emulator');
    expect(window.mock.calls.map(([, about]) => about.serial)).toEqual(['']);
    expect(emulators.made).toEqual([]);
  });

  it('asks nothing and downloads nothing where this Mac has what it needs', async () => {
    const emulators = new Emulators();
    const { text, asked } = await onMac(emulators);
    expect(asked).toEqual([]);
    expect(emulators.made).toEqual([{ name: '', model: 'pixel_7', system: IMAGE }]);
    expect(text).not.toContain('downloaded');
  });

  it.each([
    ['--locked', { locked: true }],
    ['an allow list', { devices: /^emulator-5554$/ }],
  ])('is refused under %s before anyone is asked', async (_, policy) => {
    const emulators = new Emulators(FETCH);
    const { data, asked } = await onMac(emulators, 'accept', policy);
    expect(data.code).toBe('POLICY_DENIED');
    expect(asked).toEqual([]);
    expect(emulators.made).toEqual([]);
  });
});
