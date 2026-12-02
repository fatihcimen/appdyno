import {
  sleep,
  tracesDir,
  type EnergyReading,
  type Measured,
  type NetworkReading,
  must,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { parsePowerBytes, parsePowerImpact } from './trace-parse.js';
import { recordTrace, traceTable } from './trace.js';

const clamp = (seconds: number, least: number) =>
  Math.min(Math.max(Math.round(seconds), least), 30);

/** Its bytes come in periods of 5 s and the unfinished last one is left out: this much longer holds what `during` moved. */
const LAST_PERIOD_SECONDS = 6;
const LEAST_POWER_SECONDS = 5;

/**
 * The Power Profiler attached to the app. Over every process it has no app's rows, and the template holds the
 * instrument that crashes the tool at stop (measured with Xcode 27.1, iOS 27.0.1): the instrument alone, attached,
 * records on a cable and charging. Where the tool finds no process by it, an app signed for development is recorded
 * beside the Leaks template, which still finds it; any other is refused.
 */
async function recordPower(
  device: string,
  bundle: string,
  pid: () => Promise<number>,
  seconds: number,
  signed: () => Promise<boolean>,
  during?: () => Promise<unknown>,
) {
  let paired = false;
  const trace = await recordTrace({
    template: 'Power Profiler',
    instrument: true,
    device,
    attach: pid,
    attachedOnly: true,
    pairable: async () => (paired = await signed()),
    seconds,
    dir: tracesDir(),
    ...(during && { during }),
  });
  const xml = await traceTable(trace, 'ProcessSubsystemPowerImpact');
  const known = await pid();
  if (!parsePowerImpact(xml, known))
    throw new DeviceError(
      'UNSUPPORTED',
      `the Power Profiler recorded no row of ${bundle}`,
      `the trace is at ${trace}`,
    );
  return { trace, xml, pid: known, paired };
}

/** What a reading recorded beside Leaks says of it. */
const BESIDE =
  ' Recorded beside the Leaks template, by which alone the trace tool found the app on this phone.';
const BESIDE_CPU =
  " There a busy core's CPU impact read 7.1, where Power Profiler alone, on an app it launched, read 8.0 (iPhone 13 Pro Max, iOS 27.2.1).";

/** The app's power impact, iOS's own estimate by subsystem. */
export async function phoneEnergy(
  device: string,
  bundle: string,
  pid: () => Promise<number>,
  windowMs: number,
  signed: () => Promise<boolean>,
): Promise<Measured<EnergyReading>> {
  const r = await recordPower(
    device,
    bundle,
    pid,
    clamp(windowMs / 1000, LEAST_POWER_SECONDS),
    signed,
  );
  const breakdown = must(parsePowerImpact(r.xml, r.pid), 'a power impact');
  return {
    value: {
      // each subsystem's to a tenth, as the instrument shows them: their sum to a tenth too, not 7.300000000000001
      impact: Math.round(Object.values(breakdown).reduce((a, b) => a + b, 0) * 10) / 10,
      breakdown,
      note: `Instruments' power impact of the app, a relative score by subsystem from iOS's own estimate; no joules, no mAh.${r.paired ? BESIDE + BESIDE_CPU : ''}`,
    },
    raw: r.trace,
    at: new Date().toISOString(),
  };
}

/**
 * The app's bytes in the recording's periods of 5 s. A recording with none reads no 0 bytes: beside Leaks, one of five
 * on that iPhone 13 Pro Max had no period of the app through a download of 5 MB it made.
 */
export function bytesRead(xml: string, pid: number, bundle: string, trace: string) {
  const read = parsePowerBytes(xml, pid);
  if (!read.windowMs)
    throw new DeviceError(
      'UNSUPPORTED',
      `the Power Profiler recorded no period of ${bundle}'s network`,
      `measure again; the trace is at ${trace}`,
    );
  return read;
}

/** The app's bytes over Wi-Fi and cellular, as iOS counts its process. */
export async function phoneNetwork(
  device: string,
  bundle: string,
  pid: () => Promise<number>,
  windowMs: number,
  signed: () => Promise<boolean>,
  during?: () => Promise<unknown>,
): Promise<Measured<NetworkReading>> {
  const seconds = clamp(windowMs / 1000, 1) + LAST_PERIOD_SECONDS;
  const r = await recordPower(
    device,
    bundle,
    pid,
    seconds,
    signed,
    // the recording's first moment reads no process yet
    during && (() => sleep(1_000).then(during)),
  );
  return {
    value: {
      ...bytesRead(r.xml, r.pid, bundle, r.trace),
      note: `The app's process as iOS counts it, Wi-Fi and cellular, IP and TCP headers included, in periods of 5 s; not what another process fetched for the app.${r.paired ? BESIDE : ''}`,
    },
    raw: r.trace,
    at: new Date().toISOString(),
  };
}
