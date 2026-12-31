import {
  beyondCancel,
  kindOf,
  NEEDS,
  type DeviceProvider,
  type ListedDevice,
  type Startable,
} from '@appdyno/core';
import { marksOf, type Marks } from '@appdyno/hub';

/** How long the menu waits for a phone to name itself: it stands open meanwhile, and a phone may not answer. */
const NAMED_MS = 3_000;

/** A device as the item in the menu bar lists it: by the name its row in the hub has, with what that row says of it. */
export type MenuDevice = {
  serial: string;
  name: string;
  kind: ReturnType<typeof kindOf>;
  link?: 'USB' | 'Wi-Fi';
  /** What the phone itself waits for, as one that does not trust this Mac. */
  need?: string;
} & Marks;

/** The names of the simulators and emulators that run, by serial, as the hub lists them: with their system. */
async function namesInHub(providers: DeviceProvider[], kinds: Set<string>) {
  const started = await Promise.all(
    providers.flatMap(({ virtual }) =>
      virtual && kinds.has(virtual.kind) ? [virtual.startable().catch((): Startable[] => [])] : [],
    ),
  );
  return new Map(started.flat().flatMap((d) => (d.serial ? [[d.serial, d.name] as const] : [])));
}

/** What `devices --json` says of the devices listed. Nothing on a device is changed, and one that does not answer is there by what its driver calls it. */
export async function menuDevices(
  providers: DeviceProvider[],
  listed: ListedDevice[],
): Promise<MenuDevice[]> {
  // a phone on its cable is found by the network too, and is one device to a person
  const shown = listed.filter((d) => !listed.some((other) => other.serial === d.sameAs));
  // adb lists an emulator by the model of its image, the same for all of one, and two simulators may share a name:
  // only those are asked for by the longer list, which is a tool's own run
  const names = shown.map((d) => d.name);
  const known = (d: ListedDevice) =>
    names.filter((name) => name === d.name).length === 1 ? d.name : undefined;
  const unknown = new Set(
    shown.filter((d) => kindOf(d) !== 'phone' && !known(d)).map((d): string => kindOf(d)),
  );
  const inHub = unknown.size > 0 ? await namesInHub(providers, unknown) : new Map<string, string>();
  const marks = marksOf(shown.map((d) => d.serial));
  return Promise.all(
    shown.map(async (d) => {
      const { serial, link } = d;
      const kind = kindOf(d);
      const driver = providers.findLast((p) => p.handles(serial));
      const asked = <T>(ask: () => Promise<T> | undefined) =>
        beyondCancel(NAMED_MS, async () => ask()).catch(() => undefined);
      const [phone, need] = await Promise.all([
        kind === 'phone' && d.ready ? asked(() => driver?.open(serial).hardware()) : undefined,
        d.ready ? undefined : asked(() => driver?.need?.(d)),
      ]);
      return {
        serial,
        name:
          known(d) ??
          inHub.get(serial) ??
          d.name ??
          phone?.name ??
          phone?.model ??
          d.model ??
          serial,
        kind,
        ...(link && { link }),
        ...(need && { need: NEEDS[need].title }),
        ...marks.get(serial),
      };
    }),
  );
}
