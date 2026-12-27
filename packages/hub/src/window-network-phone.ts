import type { Device, ViewerControl, ViewerTold } from '@appdyno/core';
import { phonePairing } from '@appdyno/ops';
import { DeviceError } from '@appdyno/protocol';

/**
 * What the page that connects an iPhone over Wi-Fi is told and asks, on a device whose proxy this tool has no switch
 * for, as an iPhone's is in its Wi-Fi settings: off until a person turns it on, then the gate on this Mac's network that
 * pairs the phone by the QR the page shows. It is the window's own control, which no agent's call reaches, and it goes
 * with the window. `paired` hears that the phone was paired or let go, as the ways it has change, and whether a person
 * wants bodies kept of it.
 */
export function phoneCard(
  device: Device,
  tell: (m: ViewerTold<'network'>) => void,
  paired: (phone: { on: boolean; bodies: boolean }) => Promise<void>,
) {
  let was: string | undefined;
  let keeps = true;
  let card: ReturnType<typeof phonePairing> | undefined;
  let ours: Promise<boolean> | undefined;
  /** The card, where the device is one a person points; asked of the device once, as the pane first shows. */
  const cardOf = async () => {
    ours ??= device.settings.get('proxy').then(
      () => false,
      (e: unknown) => e instanceof DeviceError && e.code === 'UNSUPPORTED',
    );
    if (!(await ours)) return undefined;
    return (card ??= phonePairing(device.serial, (phone) => {
      tell({ phone });
      if (phone.paired === was) return;
      was = phone.paired;
      void paired({ on: phone.paired !== undefined, bodies: keeps }).catch(() => undefined);
    }));
  };
  return {
    control: async ({ act, address, bodies }: ViewerControl<'networkPhone'>) => {
      if (act === 'on') keeps = bodies !== false;
      const c = await cardOf();
      await (act === 'on' ? c?.on(address) : c?.[act]());
    },
    show: async () => (await cardOf())?.show(),
    end: async () => card?.end(),
  };
}
