import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inCall } from '@appdyno/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Downloadable,
  downloadRuntime,
  type Offer,
  offersOf,
  progressOf,
} from '../src/runtimes.js';
import type { Simctl } from '../src/simctl.js';
import { Simulators } from '../src/simulators.js';

/** An entry of Apple's list, as it writes one. */
const entry = (
  name: string,
  version: string,
  build: string,
  fileSize: number,
  more: Partial<Downloadable> = {},
): Downloadable => ({
  name,
  platform: 'com.apple.platform.iphoneos',
  downloadMethod: 'mobileAsset',
  fileSize,
  architectures: ['arm64'],
  simulatorVersion: { version, buildUpdate: build },
  ...more,
});

const UNIVERSAL = { architectures: ['arm64', 'x86_64'] };

/** As Apple's list stood on 2026-11-21, cut to what tells the rules apart. */
const LIST: Downloadable[] = [
  entry('iOS 18.6 Simulator Runtime', '18.6', '22G86', 8_858_413_428, { architectures: undefined }),
  entry('iOS 16.4 Simulator Runtime', '16.4', '20E247', 7_000_000_000, {
    hostRequirements: { maxXcodeVersion: '26.99.0', maxHostVersion: '26.99.0' },
  }),
  entry('iOS 26.1 Simulator Runtime', '26.1', '23B80', 10_335_047_223, UNIVERSAL),
  entry('iOS 26.1 Simulator Runtime', '26.1', '23B80', 8_321_575_812),
  entry('iOS 26.1 Simulator Runtime', '26.1', '23B86', 10_335_047_072, UNIVERSAL),
  entry('iOS 26.1 Simulator Runtime', '26.1', '23B86', 8_321_575_375),
  entry('iOS 27.1 beta Simulator Runtime', '27.1', '24A94401', 7_851_822_592, {
    hostRequirements: { maxXcodeVersion: '27.1.0', minXcodeVersion: '27.1.0' },
  }),
  entry('iOS 27.1 Release Candidate Simulator Runtime', '27.1', '24A94232', 7_851_822_592),
  entry('iOS 27.1 Simulator Runtime', '27.1', '24A94425', 7_851_823_104),
  entry('iOS 27.2 Simulator Runtime', '27.2', '24B91016s', 8_321_588_736),
  entry('iOS 27.2 Simulator Runtime', '27.2', '24B8117', 8_321_588_736),
  entry('watchOS 27.2 Simulator Runtime', '27.2', '24S118', 3_856_669_156, {
    platform: 'com.apple.platform.watchos',
  }),
  entry('iOS 17.5 Simulator Runtime', '17.5', '21F79', 7_336_630_623, {
    downloadMethod: undefined,
  }),
];

const MAC = { xcode: '27.2', macos: '26.7.3', arch: 'arm64' };

describe("Apple's runtimes for this Xcode", () => {
  it("offers each version's latest build once, this processor's own where a build has two, no beta, no release candidate", () => {
    expect(offersOf(LIST, MAC)).toEqual([
      { build: '23B86', version: '26.1', name: 'iOS 26.1', bytes: 8_321_575_375 },
      { build: '24A94425', version: '27.1', name: 'iOS 27.1', bytes: 7_851_823_104 },
      { build: '24B8117', version: '27.2', name: 'iOS 27.2', bytes: 8_321_588_736 },
    ]);
  });

  it("takes an Intel Mac's the universal ones, and an Xcode's bounds as Xcode 27.1 is in them", () => {
    expect(offersOf(LIST, { ...MAC, arch: 'x86_64' }).map((o) => [o.build, o.bytes])).toEqual([
      ['23B86', 10_335_047_072],
    ]);
    expect(offersOf(LIST, { ...MAC, xcode: '27.1' }).map((o) => o.build)).toContain('24A94425');
    expect(offersOf(LIST, { ...MAC, xcode: '26.4' }).map((o) => o.build)).toContain('20E247');
  });

  it("reads how far along a download is in this Mac's own numbers", () => {
    // as xcodebuild said it on this Mac, in Turkish
    expect(
      progressOf('Downloading iOS 27.1 Simulator (24A94425) (arm64): %31,5 (2,48 GB of 7,85 GB)'),
    ).toEqual({ done: 0.315, of: '2,48 GB of 7,85 GB' });
    expect(
      progressOf('Downloading iOS 26.4 Simulator (23E244) (arm64): 7.3% (571.8 MB of 8.46 GB)'),
    ).toEqual({ done: 0.073, of: '571.8 MB of 8.46 GB' });
    expect(
      progressOf('Downloading iOS 27.1 Simulator (24A94425) (arm64): Preparing to download...'),
    ).toBeUndefined();
  });
});

const OFFER = { build: '24A94425', version: '27.1', name: 'iOS 27.1', bytes: 1_000 };
const RUNTIME = 'com.apple.CoreSimulator.SimRuntime.iOS-27-1';
const PIECE = 'Downloading iOS 27.1 Simulator (24A94425) (arm64):';

describe('a runtime downloaded', () => {
  let bin = '';
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'appdyno-xcodebuild-'));
    vi.stubEnv('PATH', `${bin}:${process.env.PATH ?? ''}`);
    vi.stubEnv('DEVELOPER_DIR', bin);
  });
  afterEach(() => vi.unstubAllEnvs());

  /**
   * An xcodebuild that says `pieces` as its download goes, waits `sleep` seconds, and ends with `code`; Control-C ends
   * it as the real one's does. The runtime is listed once it has ended, where `lists`. It is Node's, not a shell's: the
   * Mac's sh, bash 3.2, kept a Control-C that came between `sleep &` and its `wait` until the sleep ended, some 3 in 100
   * that came 150 to 190 µs after the piece was read, and a cancel then waited the whole 30 s.
   */
  const xcodebuild = (pieces: string[], { code = 0, sleep = 0, lists = true } = {}) => {
    const file = (name: string) => JSON.stringify(join(bin, name));
    writeFileSync(
      join(bin, 'xcodebuild'),
      [
        `#!${process.execPath}`,
        "const { writeFileSync, writeSync } = require('node:fs');",
        `writeFileSync(${file('args')}, process.argv.slice(2).join(' '));`,
        "process.on('SIGINT', () => { writeSync(1, 'Download was cancelled.\\n'); process.exit(70); });",
        ...pieces.map((p) => `writeSync(1, ${JSON.stringify(`${p}\r`)});`),
        `setTimeout(() => {`,
        lists ? `  writeFileSync(${file('listed')}, '');` : '',
        `  process.exit(${String(code)});`,
        `}, ${String(sleep * 1000)});`,
      ].join('\n'),
    );
    chmodSync(join(bin, 'xcodebuild'), 0o755);
  };

  /** simctl, whose runtime list has the runtime once xcodebuild has ended, where it lists it. */
  const simctl = () =>
    ({
      exec: () =>
        Promise.resolve(
          JSON.stringify(
            existsSync(join(bin, 'listed'))
              ? {
                  X: {
                    runtimeIdentifier: RUNTIME,
                    build: '24A94425',
                    version: '27.1',
                    state: 'Ready',
                  },
                }
              : {},
          ),
        ),
    }) as unknown as Simctl;

  it('tells how far along it is, and is judged by the runtime list, whatever xcodebuild ended with', async () => {
    xcodebuild(
      [
        `${PIECE} %0,0 (66 kB of 7,85 GB)`,
        `${PIECE} %0,0 (66 kB of 7,85 GB)`,
        `${PIECE} %50,2 (3,94 GB of 7,85 GB)`,
        `${PIECE} %100,0 (7,85 GB of 7,85 GB)`,
        'Error: CoreSimulator did not return status',
      ],
      { code: 70 },
    );
    const heard: string[] = [];
    const id = await inCall({ progress: (said) => heard.push(said) }, () =>
      downloadRuntime(simctl(), OFFER),
    );
    expect(id).toBe(RUNTIME);
    expect(readFileSync(join(bin, 'args'), 'utf8').trim()).toBe(
      '-downloadPlatform iOS -buildVersion 24A94425',
    );
    expect(heard).toEqual([
      'downloading iOS 27.1 (24A94425): 0% (66 kB of 7,85 GB)',
      'downloading iOS 27.1 (24A94425): 50% (3,94 GB of 7,85 GB)',
      'downloading iOS 27.1 (24A94425): 100% (7,85 GB of 7,85 GB)',
      'installing iOS 27.1 (24A94425)',
    ]);
  });

  it("says why one did not come, in xcodebuild's words, and waits for none that stopped early", async () => {
    xcodebuild(
      [
        `${PIECE} Preparing to download...`,
        `${PIECE} Error: Error Domain=DVTDownloadsUtilitiesErrorDomain Code=1 "Insufficient space available. Requires 7,87 GB" UserInfo={NSLocalizedDescription=Insufficient space available. Requires 7,87 GB}`,
      ],
      { code: 70, lists: false },
    );
    const started = Date.now();
    await expect(downloadRuntime(simctl(), OFFER)).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message:
        'the download of iOS 27.1 (24A94425) did not come: Insufficient space available. Requires 7,87 GB; simctl runtime list does not have it',
    });
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('is stopped by a cancel as Control-C stops it, and is not listed', async () => {
    xcodebuild([`${PIECE} %10,0 (785,3 MB of 7,85 GB)`], { sleep: 30, lists: false });
    const stop = new AbortController();
    const going = inCall(
      {
        signal: stop.signal,
        progress: (said) => {
          if (said.includes('10%')) stop.abort();
        },
      },
      () => downloadRuntime(simctl(), OFFER),
    );
    await expect(going).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('downloads nothing that would leave the disk too little', async () => {
    xcodebuild([]);
    await expect(
      downloadRuntime(simctl(), { ...OFFER, bytes: Number.MAX_SAFE_INTEGER }),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining(
        'which would leave too little: nothing was downloaded',
      ) as unknown,
    });
    expect(existsSync(join(bin, 'args'))).toBe(false);
  });
});

const TYPE = 'com.apple.CoreSimulator.SimDeviceType.';
const IOS_27_2 = 'com.apple.CoreSimulator.SimRuntime.iOS-27-2';

/** A device type of Xcode's, with the runtimes it runs on as CoreSimulator packs them. */
const type = (name: string, min: number, max = 4_294_967_295) => ({
  name,
  identifier: `${TYPE}${name.replaceAll(' ', '-')}`,
  productFamily: 'iPhone',
  minRuntimeVersion: min * 65536,
  maxRuntimeVersion: max,
});

/** A Mac with iOS 27.2 here, Xcode's device types of three generations, and Apple's offers as `offers`. */
const simulators = (
  offers: { offers: Offer[]; unread?: string } = { offers: offersOf(LIST, MAC) },
) =>
  new Simulators(
    {
      exec: (args: string[]) =>
        Promise.resolve(
          JSON.stringify(
            args[0] === 'runtime'
              ? {
                  U: {
                    runtimeIdentifier: IOS_27_2,
                    build: '24B8117',
                    version: '27.2',
                    sizeBytes: 8_315_434_484,
                  },
                }
              : {
                  devicetypes: [
                    type('iPhone 18 Pro', 27),
                    type('iPhone 17', 26),
                    type('iPhone Xs', 12, 18 * 65536 + 99 * 256),
                  ],
                  runtimes: [
                    {
                      name: 'iOS 27.2',
                      identifier: IOS_27_2,
                      platform: 'iOS',
                      supportedDeviceTypes: [
                        { identifier: `${TYPE}iPhone-18-Pro` },
                        { identifier: `${TYPE}iPhone-17` },
                      ],
                    },
                  ],
                },
          ),
        ),
    } as unknown as Simctl,
    () => Promise.resolve(),
    () => Promise.resolve(offers),
  );

describe('the runtimes a new simulator is made of', () => {
  it('offers what is not here first, with its size and the models it will run, then what is here with the disk it takes', async () => {
    const made = await simulators().catalog(true);
    expect(made.systems.map((s) => [s.id, s.fetch?.bytes, s.bytes, s.models])).toEqual([
      ['23B86', 8_321_575_375, undefined, [`${TYPE}iPhone-17`]],
      ['24A94425', 7_851_823_104, undefined, [`${TYPE}iPhone-18-Pro`, `${TYPE}iPhone-17`]],
      [IOS_27_2, undefined, 8_315_434_484, [`${TYPE}iPhone-18-Pro`, `${TYPE}iPhone-17`]],
    ]);
    expect(made.systems[0]?.fetch?.parts).toEqual(['iOS 26.1 Simulator Runtime (23B86)']);
    expect(made.free).toBeGreaterThan(0);
    // what is here alone, asked with no list
    expect((await simulators().catalog()).systems.map((s) => s.id)).toEqual([IOS_27_2]);
  });

  it("says Apple's list could not be read, and offers what is here", async () => {
    const made = await simulators({ offers: [], unread: 'download failed (HTTP 503)' }).catalog(
      true,
    );
    expect(made.unread).toBe("Apple's list of simulator runtimes: download failed (HTTP 503)");
    expect(made.systems).toHaveLength(1);
  });

  it('downloads no runtime the person did not say yes to', async () => {
    await expect(
      simulators().create({ name: 'x', model: `${TYPE}iPhone-17`, system: '23B86' }),
    ).rejects.toMatchObject({ code: 'PERMISSION_REQUIRED' });
  });
});
