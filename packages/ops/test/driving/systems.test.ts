import {
  inCall,
  reportProgress,
  type NewDevice,
  type VirtualCatalog,
  type VirtualDevices,
} from '@appdyno/core';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { linkedClient } from '@appdyno/testing/calls.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, type Policy, ServerContext } from '../../src/index.js';
import { downloadSystem } from '../../src/systems.js';
import type { Result } from './shared.js';

const IOS = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';
const PLAY = 'system-images;android-34;google_apis_playstore;arm64-v8a';
const AOSP = 'system-images;android-36;default;arm64-v8a';
const TYPE = 'com.apple.CoreSimulator.SimDeviceType.';

/** A download that ends when the test says. */
const deferred = () => {
  let end: () => void = () => undefined;
  const done = new Promise<void>((resolve) => (end = resolve));
  return { done, end };
};

/** A driver whose catalog has `here` and, asked with downloads, `offered`; it fetches by `fetching`. */
class Maker implements VirtualDevices {
  made: NewDevice[] = [];
  fetched: string[] = [];
  fetching = deferred();
  constructor(
    readonly kind: 'simulator' | 'emulator',
    private readonly here: VirtualCatalog['systems'],
    private readonly offered: VirtualCatalog['systems'],
    private readonly models: VirtualCatalog['models'],
  ) {}
  get platform() {
    return this.kind === 'simulator' ? ('ios' as const) : ('android' as const);
  }
  startable = () => Promise.resolve([]);
  boot = (id: string) => Promise.resolve(this.kind === 'simulator' ? id : 'emulator-5554');
  shutdown = () => Promise.resolve();
  catalog = (downloads = false): Promise<VirtualCatalog> =>
    Promise.resolve({
      models: this.models,
      systems: [...(downloads ? this.offered : []), ...this.here],
      ...(downloads && { free: 40e9 }),
    });
  fetchSystem = async (id: string) => {
    this.fetched.push(id);
    reportProgress('downloading it: 40%', 0.4);
    await this.fetching.done;
  };
  create = (d: NewDevice) => {
    this.made.push(d);
    return Promise.resolve(
      this.kind === 'simulator' ? 'AAAAAAAA-0000-0000-0000-000000000000' : 'appdyno_pixel_7',
    );
  };
}

const simulators = () =>
  new Maker(
    'simulator',
    [
      {
        id: IOS,
        name: 'iOS 27.2',
        models: [`${TYPE}iPhone-18-Pro`, `${TYPE}iPhone-17`],
        bytes: 8_315_434_484,
      },
    ],
    [
      {
        id: '23E244',
        name: 'iOS 26.4',
        models: [`${TYPE}iPhone-17`],
        fetch: {
          parts: ['iOS 26.4 Simulator Runtime (23E244)'],
          bytes: 8_455_792_717,
          disk: 8_455_792_717,
          terms: '',
        },
      },
    ],
    [
      { id: `${TYPE}iPhone-17`, name: 'iPhone 17' },
      { id: `${TYPE}iPhone-18-Pro`, name: 'iPhone 18 Pro' },
    ],
  );

const emulators = () =>
  new Maker(
    'emulator',
    [
      {
        id: PLAY,
        name: 'API 34, google apis playstore',
        models: ['pixel_7'],
        bytes: 4_200_000_000,
      },
    ],
    [
      {
        id: AOSP,
        name: 'API 36, default',
        models: ['pixel_7'],
        fetch: {
          parts: [
            'the system image of Android API 36 with Default Android System Image, revision 2',
          ],
          bytes: 810_000_000,
          disk: 2_835_000_000,
          terms: "Google's Android Software Development Kit License Agreement",
        },
      },
    ],
    [{ id: 'pixel_7', name: 'Pixel 7' }],
  );

/** A server over these drivers, whose client answers a question as `answer` says. */
function onMac(makers: Maker[], policy: Partial<Policy> = {}) {
  return new ServerContext(
    { ...DEFAULT_POLICY, asks: 'person', ...policy },
    makers.map((virtual) => ({
      list: () => Promise.resolve([]),
      handles: () => true,
      open: (serial: string) => new FakeDevice(serial),
      virtual,
    })),
  );
}

async function call(
  ctx: ServerContext,
  args: Record<string, unknown>,
  answer?: 'accept' | 'decline',
) {
  const asked: string[] = [];
  const client = await linkedClient(ctx, undefined, answer && ((q) => (asked.push(q), answer)));
  const r = (await client.callTool({ name: 'manage_simulator', arguments: args })) as Result;
  return {
    text: r.content.map((c) => c.text ?? '').join('\n'),
    asked,
    data: r.structuredContent as { code?: string; hint?: string; systems?: unknown[] },
  };
}

describe('the systems a simulator or emulator is made of', () => {
  it("lists each platform's free disk, what is here with the disk it takes, and what can be downloaded with its size", async () => {
    const { text, data } = await call(onMac([simulators(), emulators()]), { action: 'systems' });
    expect(text).toBe(
      [
        'iOS, 40.0 GB free on this Mac:',
        '  here (GB): iOS-27-2 8.3',
        '  to download (GB): iOS 26.4 8.5',
        'Android, 40.0 GB free on this Mac:',
        '  here (GB): android-34;google_apis_playstore 4.2',
        '  to download (GB): android-36;default 0.8',
      ].join('\n'),
    );
    expect(data.systems).toContainEqual({
      kind: 'emulator',
      id: AOSP,
      name: 'android-36;default',
      download: 810_000_000,
    });
  });

  it('keeps those whose platform or name holds the name given', async () => {
    const { text } = await call(onMac([simulators(), emulators()]), {
      action: 'systems',
      name: 'android-36',
    });
    expect(text).toBe(
      'Android, 40.0 GB free on this Mac:\n  to download (GB): android-36;default 0.8',
    );
  });
});

describe('a system downloaded', () => {
  it('asks once, naming its size, the free disk and where it comes from, and says what create makes of it', async () => {
    const maker = simulators();
    maker.fetching.end();
    const { text, asked } = await call(
      onMac([maker]),
      { action: 'download', name: 'iOS 26.4' },
      'accept',
    );
    expect(asked).toEqual([
      "Download iOS 26.4 Simulator Runtime (23E244) (8.5 GB, of this Mac's 40.0 GB free) from Apple on this Mac? It stays on this Mac until a person removes it.",
    ]);
    expect(maker.fetched).toEqual(['23E244']);
    expect(text).toMatch(
      /^downloaded iOS 26\.4 in \d+ s: manage_simulator create with name: "iOS 26\.4" makes one of it$/,
    );
  });

  it("names Google's terms, which the yes accepts", async () => {
    const maker = emulators();
    maker.fetching.end();
    const { asked } = await call(
      onMac([maker]),
      { action: 'download', name: 'android-36;default' },
      'accept',
    );
    expect(asked[0]).toContain(
      "from Google on this Mac? By saying yes you accept Google's Android Software",
    );
  });

  it('downloads nothing on a no, nor under --locked, where nobody is asked', async () => {
    const maker = simulators();
    expect(
      (await call(onMac([maker]), { action: 'download', name: '23E244' }, 'decline')).data.code,
    ).toBe('PERMISSION_REQUIRED');
    const locked = await call(
      onMac([maker], { locked: true }),
      { action: 'download', name: '23E244' },
      'accept',
    );
    expect([locked.data.code, locked.asked]).toEqual(['POLICY_DENIED', []]);
    expect(maker.fetched).toEqual([]);
  });

  it('answers by the time the client waits, with how far it is; the same call again asks nothing and fetches nothing twice', async () => {
    const maker = simulators();
    const ctx = onMac([maker]);
    const asked: string[] = [];
    const ask = (q: string) => (asked.push(q), Promise.resolve(true));
    const soon = () => ({ ask, deadline: Date.now() + 200 });
    const first = await inCall(soon(), () => downloadSystem(ctx, 'iOS 26.4'));
    expect(first.data).toEqual({
      done: "still downloading it: 40%: appdyno manage-simulator download --name 'iOS 26.4' again says how far it is",
      downloading: { said: 'downloading it: 40%', done: 0.4 },
    });
    const again = await inCall(soon(), () => downloadSystem(ctx, 'iOS 26.4'));
    expect(again.data).toMatchObject({ downloading: { done: 0.4 } });
    maker.fetching.end();
    const last = await inCall(soon(), () => downloadSystem(ctx, 'iOS 26.4'));
    expect(last.data.done).toMatch(/^downloaded iOS 26\.4 in \d+ s/);
    expect([asked.length, maker.fetched]).toEqual([1, ['23E244']]);
  });

  it('says one already here is here, and how to make one of it', async () => {
    const { text, asked } = await call(
      onMac([emulators()]),
      { action: 'download', name: 'android-34;google_apis_playstore' },
      'accept',
    );
    expect([text, asked]).toEqual([
      'android-34;google_apis_playstore is on this Mac: manage_simulator create with name: "android-34;google_apis_playstore" makes one of it',
      [],
    ]);
  });

  it('names none it does not know, and where to read the names', async () => {
    const { data } = await call(
      onMac([emulators()]),
      { action: 'download', name: 'android-99' },
      'accept',
    );
    expect([data.code, data.hint]).toEqual([
      'NOT_FOUND',
      'manage_simulator systems lists them, by the names it takes',
    ]);
  });
});

describe('create, of a system named', () => {
  it('makes a Pixel 7 of an Android image here, and the newest iPhone of an iOS runtime here', async () => {
    const [ios, android] = [simulators(), emulators()];
    const ctx = onMac([ios, android]);
    expect(
      (await call(ctx, { action: 'create', name: 'android-34;google_apis_playstore' })).text,
    ).toContain('a new Pixel 7 of API 34, google apis playstore is up');
    expect(android.made).toEqual([{ name: '', model: 'pixel_7', system: PLAY }]);
    expect((await call(ctx, { action: 'create', name: 'iOS-27-2' })).text).toContain(
      'a new iPhone 18 Pro on iOS 27.2 is up',
    );
    expect(ios.made).toEqual([{ name: '', model: `${TYPE}iPhone-18-Pro`, system: IOS }]);
  });

  it('refuses one not here, saying download brings it first', async () => {
    const { data } = await call(onMac([simulators(), emulators()]), {
      action: 'create',
      name: 'android-36;default',
    });
    expect(data.code).toBe('NOT_FOUND');
  });
});
