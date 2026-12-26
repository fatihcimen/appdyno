import { deviceState, unlisted, type Check, type DeviceProvider, type Need } from '@appdyno/core';
import { z } from 'zod';
import { Devicectl, phoneFacts } from './devicectl.js';
import { iphoneGuide } from './guide.js';
import { IosBarePhone } from './phone-bare.js';
import { driveOf, phoneKind, phoneOs, runnerAtHand } from './phone-drive.js';
import { phoneReadiness } from './phone-ready.js';
import type { GivenSigning } from './signing.js';
import { xcodeTools } from './simctl.js';
import { listPhones, sameUdid, type UsbAttach } from './usbmux.js';
import { pairedPhones } from './wifi-paired.js';

const USBMUX_FIX = 'restart this Mac: its USB service lists the iPhones on a cable';

/** The runner's deployment target. */
const RUNNER_MIN_IOS = 17;

/** An iPhone's UDID. */
export const PHONE_ID = /^[0-9A-F]{8}-[0-9A-F]{16}$|^[0-9a-f]{40}$/;

/**
 * What keeps a phone from being driven: what the Mac knows of it, then its lock, which asks the phone. `trusted`: it
 * has been seen to trust this Mac on this cable, so its lock is asked alongside; the answer is the fresh list's either way.
 */
export async function phoneNeed(
  ctl: Pick<Devicectl, 'listed' | 'lockState'>,
  trusted = false,
): Promise<Need | undefined> {
  const lock = trusted ? ctl.lockState() : undefined;
  // its failure counts only once the list has passed
  lock?.catch(() => undefined);
  const listed = await ctl.listed();
  if (!listed) return 'not-connected';
  const phone = phoneFacts(listed);
  if (phone.pairingState !== 'paired') return 'not-trusted';
  if (phone.developerModeStatus !== 'enabled') return 'developer-mode-off';
  if (parseInt(phone.osVersion ?? '', 10) < RUNNER_MIN_IOS) return 'os-too-old';
  return (await (lock ?? ctl.lockState())).passcodeRequired ? 'locked' : undefined;
}

/**
 * The plug-in on which each phone's list last passed, by the multiplexer's number: on it, the phone trusts this Mac.
 * On disk, as a session's first list is a process of its own. Any other answer, or a failed read, takes it away.
 * shortcut: usbmux numbers plug-ins anew when it restarts, so a kept number may come back; that changes when the lock
 * is asked, never the answer. Upgrade if usbmux gives a plug-in an identity that outlives it.
 */
const trustedOn = deviceState('iphone-trusted-on', z.number().int());

/** What is kept says only when to ask the lock: a file that cannot be written changes no answer. */
function keepTrusted(serial: string, plugIn: number | undefined) {
  try {
    if (plugIn === undefined) trustedOn.remove(serial);
    else if (trustedOn.read(serial) !== plugIn) trustedOn.write(serial, plugIn);
  } catch {
    // the next list asks the lock after the list, as with nothing kept
  }
}

/** A phone's need, its lock asked alongside the list on a plug-in where it has been seen to trust this Mac. */
async function usbPhoneNeed(
  serial: string,
  plugIn: number | undefined,
  ctl: Pick<Devicectl, 'listed' | 'lockState'>,
) {
  let trusts = false;
  try {
    const need = await phoneNeed(ctl, plugIn !== undefined && trustedOn.read(serial) === plugIn);
    trusts = need === undefined || need === 'locked';
    return need;
  } finally {
    keepTrusted(serial, trusts ? plugIn : undefined);
  }
}

/** What a phone says of itself, asked once a plug-in: it changes only through a restart, which plugs it in anew. */
function perPlugIn(read: (udid: string) => Promise<string | undefined>) {
  const asked = new Map<string, Promise<string | undefined>>();
  return ({ udid, deviceId }: UsbAttach) => {
    const key = `${udid}@${deviceId}`;
    let v = asked.get(key);
    if (!v) {
      v = read(udid).catch(() => {
        asked.delete(key);
        return undefined;
      });
      asked.set(key, v);
    }
    return v;
  };
}

/** iPhones and iPads on a cable, and those paired for Wi-Fi with none. */
export function iphoneProvider(
  connected: {
    phones: () => Promise<UsbAttach[]>;
    /** Paired for Wi-Fi: what is on disk, as a list comes often and a look on the network takes seconds. */
    paired?: () => string[];
    devicectl?: (udid: string) => Pick<Devicectl, 'listed' | 'lockState'>;
    /** The phone's iOS, which says how it is driven. */
    osVersion?: (udid: string) => Promise<string | undefined>;
    /** What it is, as lockdown's `DeviceClass` says: iPhone, iPad. */
    kind?: (udid: string) => Promise<string | undefined>;
    /** What a phone needs before it is driven, read from it. */
    readiness?: (udid: string) => Promise<Check[]>;
  } = {
    phones: listPhones,
    paired: pairedPhones,
  },
  /** What signs the runner for the phones opened here, in place of what the environment names. */
  signing?: GivenSigning,
): DeviceProvider {
  const devicectl = connected.devicectl ?? ((udid) => new Devicectl(udid));
  const versionOf = perPlugIn(connected.osVersion ?? phoneOs);
  const kindOf = perPlugIn(connected.kind ?? phoneKind);
  /** How the phone is driven when it is opened; unsaid where its iOS cannot be read. */
  const driveFor = async (attached: UsbAttach) => {
    if (runnerAtHand(attached.udid, signing)) return 'runner' as const;
    const v = await versionOf(attached);
    return v === undefined ? undefined : driveOf(false, v);
  };
  const readiness = connected.readiness ?? ((udid) => phoneReadiness(new Devicectl(udid)));
  return {
    list: async () => {
      const attached = await connected.phones().catch((e: unknown) => {
        throw unlisted('iPhones', e, USBMUX_FIX, '');
      });
      const phones = attached.map((p) => p.udid);
      return [
        ...(await Promise.all(
          attached.map(async (p) => {
            const [drive, kind] = await Promise.all([driveFor(p), kindOf(p)]);
            return {
              serial: p.udid,
              state: 'usb',
              ready: true,
              model: kind ?? 'iPhone',
              link: 'USB' as const,
              ...(drive && { drive }),
            };
          }),
        )),
        // with no cable a window is all it can do, and whether the phone is there is that window's to say
        // shortcut: named an iPhone, as nothing is asked of it off its cable; upgrade if an iPad paired for Wi-Fi is met
        ...(connected.paired?.() ?? [])
          .filter((udid) => !phones.some((phone) => sameUdid(phone, udid)))
          .map((udid) => ({
            serial: udid,
            state: 'network',
            ready: false,
            model: 'iPhone',
            link: 'Wi-Fi' as const,
          })),
      ];
    },
    handles: (serial) => PHONE_ID.test(serial),
    need: async ({ serial, state }) => {
      if (state === 'network') return undefined;
      const plugged = await connected.phones().catch(() => []);
      const plugIn = plugged.find((p) => sameUdid(p.udid, serial));
      return usbPhoneNeed(serial, plugIn?.deviceId, devicectl(serial));
    },
    guide: iphoneGuide,
    tools: xcodeTools,
    // a phone is read only where it is named, as a problem report's doctor touches no device; the runner's profile is
    // Xcode's checks', with the simulators'
    doctor: async (serial) =>
      serial
        ? (await readiness(serial)).map((c) => ({ ...c, name: `iPhone ${serial} ${c.name}` }))
        : [],
    // the runner where one is at hand or its iOS is older than 27, else nothing installed: chosen as it starts
    open: (serial) =>
      new IosBarePhone(serial, undefined, {
        ...(signing && { signing }),
        ...(connected.osVersion && { osVersion: connected.osVersion }),
      }),
  };
}
