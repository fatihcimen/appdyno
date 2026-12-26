import { inCall } from '@appdyno/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { simulatorProvider } from '../src/provider.js';
import { Simctl, type Simulator } from '../src/simctl.js';
import { DirectSim } from '../src/simdirect.js';
import { memoryCheck } from '../src/sim-memory.js';
import { Simulators } from '../src/simulators.js';

/** What `footprint` says of a pid, which a test sets: every other program is not here. */
const said = vi.hoisted(() => ({ of: (_pid: string): string | undefined => undefined }));
vi.mock('@appdyno/core', async (actual) => ({
  ...(await actual<typeof import('@appdyno/core')>()),
  run: vi.fn((file: string, args: string[]) => {
    const stdout = file === 'footprint' ? said.of(args.at(-1) ?? '') : undefined;
    return stdout === undefined
      ? Promise.reject(new Error(`${file}: not here`))
      : Promise.resolve({ stdout, stderr: '' });
  }),
}));
afterEach(() => {
  said.of = () => undefined;
  vi.restoreAllMocks();
});

const UDID = 'C8F701E7-9A02-4465-AC91-F4C85FBA788D';
const OTHER = '0E5C1B6A-2F3D-4C7E-9A1B-5D8F6E2C4A10';
const ROOT = '/Runtimes/iOS 27.2.simruntime/Contents/Resources/RuntimeRoot';
const sim = (runtime = 'iOS-27-2'): Simulator => ({
  udid: UDID,
  name: 'Mine',
  state: 'Booted',
  runtime: `com.apple.CoreSimulator.SimRuntime.${runtime}`,
});

/** Two booted simulators in the Mac's list, each with its own mobiletimerd: 201 is this one's. */
const PROCESSES = [
  `  100     1 Ss   launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/${OTHER}/data/var/run/launchd_bootstrap.plist`,
  `  101   100 S    ${ROOT}/System/Library/PrivateFrameworks/MobileTimer.framework/Executables/mobiletimerd`,
  `  200     1 Ss   launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/${UDID}/data/var/run/launchd_bootstrap.plist`,
  `  201   200 S    ${ROOT}/System/Library/PrivateFrameworks/MobileTimer.framework/Executables/mobiletimerd`,
  `  202   200 S    ${ROOT}/usr/libexec/sharingd`,
].join('\n');

/** `footprint -f bytes` of one process, as macOS 26.7 writes it, with `bytes` of constants of its own. */
const footprint = (
  bytes: number,
) => `mobiletimerd [201]: 64-bit    Footprint: 48332136 B (16384 bytes per page)
    Dirty       Clean  Reclaimable    Regions    Category
 ${String(Math.round(bytes))} B           0 B           0 B        592    __DATA_CONST
  2565731 B       16384 B           0 B        590    __DATA
`;
const MB = 2 ** 20;

const simctl = (all: Simulator[] = [sim()], processes = PROCESSES) =>
  ({
    list: () => Promise.resolve(all),
    boot: () => Promise.resolve(),
    processes: () => Promise.resolve(processes),
  }) as unknown as Simctl;

const WARNED = {
  name: `simulator ${UDID} memory`,
  ok: false,
  warn: true,
  detail:
    'On this macOS, iOS 27 simulators use several times the memory: each process keeps its own copy of what they share elsewhere, 39 MB in mobiletimerd',
  fix: 'macOS 27.3 or an iOS 26 simulator avoids it',
};

describe("a simulator's memory", () => {
  it("is warned of where a process of it keeps its own copy of the system's libraries", async () => {
    said.of = (pid) => (pid === '201' ? footprint(39 * MB) : undefined);
    expect(await memoryCheck(simctl(), sim())).toEqual(WARNED);
  });

  it('is not spoken of where they are shared, nor of a process still starting, which reads the same', async () => {
    // what a daemon of twice its libraries kept on iOS 26.5: the threshold is well over it, and well under 39
    said.of = () => footprint(6.9 * MB);
    expect(await memoryCheck(simctl(), sim())).toBeUndefined();
    said.of = () => footprint(48 * 1024);
    expect(await memoryCheck(simctl(), sim())).toBeUndefined();
  });

  it('is not spoken of where it cannot be read, as by a process list with none of it', async () => {
    expect(await memoryCheck(simctl(), sim())).toBeUndefined();
    said.of = () => footprint(39 * MB);
    expect(await memoryCheck(simctl([sim()], ''), sim())).toBeUndefined();
    said.of = () => 'footprint: unable to find process';
    expect(await memoryCheck(simctl(), sim())).toBeUndefined();
    // the advice is of iOS: a watch has no other runtime to take
    said.of = () => footprint(39 * MB);
    expect(await memoryCheck(simctl(), sim('watchOS-27-2'))).toBeUndefined();
    // one of iOS 26 with copies of its own has another cause, and is told to become what it is
    expect(await memoryCheck(simctl(), sim('iOS-26-5'))).toBeUndefined();
  });

  it('is a line in the answer that booted it, and in no answer where the libraries are shared', async () => {
    const boot = async () => {
      const notes: string[] = [];
      await inCall({ notes }, () => new Simulators(simctl()).boot(UDID));
      return notes;
    };
    said.of = () => footprint(39 * MB);
    expect(await boot()).toEqual([
      'On this macOS, iOS 27 simulators use several times the memory. macOS 27.3 or an iOS 26 simulator avoids it.',
    ]);
    said.of = () => footprint(MB);
    expect(await boot()).toEqual([]);
  });

  it('that fails to be read never fails the boot', async () => {
    const broken = Object.assign(simctl(), {
      processes: () => Promise.reject(new Error('ps: not here')),
    });
    expect(await new Simulators(broken).boot(UDID)).toBe(UDID);
  });

  it("is one of doctor's checks of the simulator it is asked of", async () => {
    said.of = () => footprint(39 * MB);
    vi.spyOn(Simctl.prototype, 'processes').mockResolvedValue(PROCESSES);
    vi.spyOn(DirectSim.prototype, 'probe').mockResolvedValue({ input: 'ok', read: 'ok' });
    const doctor = (serial?: string) =>
      simulatorProvider(() => Promise.resolve([sim()])).doctor?.(serial);
    expect(await doctor(UDID)).toContainEqual(WARNED);
    expect((await doctor())?.map((c) => c.name)).not.toContain(WARNED.name);
  });
});
