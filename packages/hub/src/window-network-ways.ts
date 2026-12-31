import type { Device, NetworkPath, NetworkVia } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { byOwnProxy, pairedNow, type Capture } from '@appdyno/ops';
import { frontApp } from './controls.js';

/** The ways that list requests; the others count bytes. */
export const REQUESTS: readonly NetworkVia[] = ['probe', 'proxy', 'trace', 'dart'];
export const IPHONE_NEEDS =
  "An iPhone's requests show here over Wi-Fi, through appdyno's own proxy, or by a trace, for an app signed for development. This window changes no setting on a phone.";
export const ANDROID_NEEDS =
  'Requests show only through an HTTP proxy you run, set on this device. This window changes no proxy: without one it counts what the app sends and receives.';
export const PROBE_WHILE =
  'In-app capture restarts the app: stop the recording first, or wait for the measure to end';
const NO_APP = 'Open an app of yours to capture its requests';
/**
 * A build the probe cannot go into, said to a person by the app's name with what they can do: the driver's words name it
 * by its id and point an agent at another way by its op's name.
 */
export const NOT_DEBUGGABLE = {
  said: ' is not a debuggable build: the probe goes into one alone',
  only: "%@'s requests show only from a debuggable build: install one of yours to see them here.",
  bytes:
    "%@'s requests show only from a debuggable build: install one of yours to see them here, or choose Data Totals to count what this one sends and receives.",
};

/** A capture by appdyno's own proxy, which takes rules, a throttle and bodies as the probe's does, is said to be. */
export const owned = (c: Capture | undefined) => (byOwnProxy(c) ? { own: true } : {});

/** A refusal as a person reads it, where the op's own words were an agent's. */
export async function refused(
  device: Device,
  said: { ok: boolean; text: string },
  front: Awaited<ReturnType<typeof frontApp>> | undefined,
) {
  if (!said.text.endsWith(NOT_DEBUGGABLE.said)) return said;
  const name = front?.apps.find((a) => a.id === front.app)?.name ?? front?.app ?? '';
  const { ways } = await waysOf(device);
  const text = ways.includes('bytes') ? NOT_DEBUGGABLE.bytes : NOT_DEBUGGABLE.only;
  return { ok: false, text: text.replace('%@', name) };
}

/** What a device can see, read from it alone: listing them opens no session, and starts no agent. */
export async function waysOf(device: Device) {
  const own: NetworkPath[] = (await device.network?.paths().catch(() => [])) ?? [];
  // a device whose proxy this tool has no switch for is one a person points, as an iPhone in its Wi-Fi settings; one
  // that could not be asked is no such device
  const held = await device.settings
    .get('proxy')
    .catch((e: unknown) =>
      e instanceof DeviceError && e.code === 'UNSUPPORTED' ? undefined : 'none',
    );
  const proxy = held ?? 'none';
  // an iPhone its card paired goes through appdyno's own, first; else the device's own, those that list requests
  // before those that count: a proxy the Mac or the device goes through is a person's, and is offered last
  const paired = held === undefined && pairedNow(device.serial) !== undefined;
  const usable = [
    ...(paired ? (['proxy'] as const) : []),
    ...own
      .filter((p) => !p.refused)
      .map((p) => p.via)
      .sort((a, b) => Number(REQUESTS.includes(b)) - Number(REQUESTS.includes(a))),
    ...(proxy === 'none' ? [] : (['proxy'] as const)),
  ];
  // an iPhone is told both its ways, as is a device with no way of its own; an Android that only counts, what it lacks
  const needs =
    held === undefined
      ? paired
        ? undefined
        : IPHONE_NEEDS
      : // a Flutter app's own profile lists only a Flutter build's: what an app of another kind needs is still said
        usable.some((v) => REQUESTS.includes(v) && v !== 'dart')
        ? undefined
        : device.network
          ? ANDROID_NEEDS
          : IPHONE_NEEDS;
  return {
    ways: usable,
    platform: device.platform,
    ...(proxy !== 'none' && { proxy }),
    ...(needs && { needs }),
  };
}

/**
 * The app a capture begins in, the one in front unless it is `known`, or why it begins in none; `busy`: in-app capture
 * may not restart it now.
 */
export async function startsIn(device: Device, via: NetworkVia, busy: boolean, known?: string) {
  if (via === 'probe' && busy) return { no: PROBE_WHILE };
  if (known) return { front: undefined, app: known };
  const front = await frontApp(device).catch(() => undefined);
  const app = front?.mine ? front.app : undefined;
  return !app && via !== 'proxy' ? { no: NO_APP } : { front, app };
}

/** What the op is asked for a start: bodies only of a way that keeps them. */
export const startOf = (via: NetworkVia, app: string | undefined, bodies: boolean) => ({
  action: 'start',
  via,
  ...(app && { app }),
  ...(bodies && (via === 'probe' || via === 'dart' || via === 'proxy') && { bodies }),
});

/** A capture that runs no more, as the pane is told of it: the list it holds stays. */
export const goneOf = async (device: Device, was: Capture) => ({
  capturing: false as const,
  was: was.via,
  ...owned(was),
  ...(await waysOf(device)),
});
