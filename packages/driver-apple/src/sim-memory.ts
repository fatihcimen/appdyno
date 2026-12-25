import { run, type Check } from '@appdyno/core';
import { ofSimulator, type Simctl, type Simulator } from './simctl.js';

/**
 * A daemon each simulator runs from its boot on, lean or not, which has loaded its libraries by the time a boot is
 * said to be done: 39 MB of their constants where this Mac does not share them. `sharingd` holds more, 89 MB, and
 * under 7 where they are shared, but loads them some seconds after a boot, and reads as shared until then.
 */
const PROCESS = 'mobiletimerd';
/** More of those constants than this in one process are a copy of its own, in bytes. */
const OWN_COPY = 16 * 2 ** 20;

/** The major version of a simulator's iOS, by its runtime's id; none of a watch's. */
const iosOf = (runtime: string) => /SimRuntime\.iOS-(\d+)-/.exec(runtime)?.[1];

const SAID = (ios: string) => `On this macOS, iOS ${ios} simulators use several times the memory`;
const AVOIDED_BY = 'macOS 27.3 or an iOS 26 simulator avoids it';

/**
 * The bytes of the system libraries' constants one of a simulator's processes keeps to itself: undefined where none
 * can be read, which says nothing. On macOS 26.7 and 27.2 each process of an iOS 27 simulator keeps its own, 11 GB
 * over the 339 of one; the library cache a runtime of iOS 26 has is made on this Mac, and is shared.
 */
async function ownConstants(simctl: Simctl, udid: string) {
  const pid = new RegExp(`^(\\d+) .*/${PROCESS}$`, 'm').exec(
    ofSimulator(await simctl.processes(true), udid) ?? '',
  )?.[1];
  if (!pid) return undefined;
  const { stdout } = await run('footprint', ['-f', 'bytes', pid], { timeout: 10_000 });
  const bytes = /^\s*(\d+) B .*\s__DATA_CONST$/m.exec(stdout)?.[1];
  return bytes === undefined ? undefined : Number(bytes);
}

/**
 * That one booted iOS simulator's processes do not share the system's libraries, as doctor says it. None where they do,
 * nor where it cannot be read: a process still starting reads the same as one that shares them.
 */
export async function memoryCheck(simctl: Simctl, sim: Simulator): Promise<Check | undefined> {
  const ios = iosOf(sim.runtime);
  // the advice is of iOS 27 and later alone: an older one's copies come of a library cache this Mac did not make
  if (!ios || Number(ios) < 27) return undefined;
  const bytes = await ownConstants(simctl, sim.udid).catch(() => undefined);
  if (bytes === undefined || bytes <= OWN_COPY) return undefined;
  return {
    name: `simulator ${sim.udid} memory`,
    ok: false,
    warn: true,
    detail: `${SAID(ios)}: each process keeps its own copy of what they share elsewhere, ${String(Math.round(bytes / 2 ** 20))} MB in ${PROCESS}`,
    fix: AVOIDED_BY,
  };
}

/** The same in a line for the answer that booted it: none where the libraries are shared, or it cannot be told. */
export async function memoryNote(simctl: Simctl, udid: string): Promise<string | undefined> {
  const sim = (await simctl.list().catch(() => [])).find((d) => d.udid === udid);
  const check = sim && (await memoryCheck(simctl, sim));
  const ios = sim && iosOf(sim.runtime);
  return check && ios ? `${SAID(ios)}. ${AVOIDED_BY}.` : undefined;
}
