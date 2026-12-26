import type { PhoneFacts } from '../phone-stream-port.js';
import type { IpStack } from './ipstack.js';
import type { ServiceList } from './services.js';
import { askShim, checkIn } from './shim.js';

const LOCKDOWN = 'com.apple.mobile.lockdown.remote.trusted';

type Values = Record<string, unknown> | undefined;

/** The phone's battery and free space, as lockdown's domains give them; what one does not give is left out. */
export function factsOf(battery: Values, disk: Values): PhoneFacts {
  const level = battery?.BatteryCurrentCapacity;
  const free = disk?.AmountDataAvailable;
  return {
    ...(typeof level === 'number' && {
      battery: { level, charging: battery?.BatteryIsCharging === true },
    }),
    ...(typeof free === 'number' && { freeBytes: free }),
  };
}

/** Read through lockdown on the tunnel, which asks nothing of the phone's person and changes nothing. */
export async function readFacts(stack: IpStack, services: ServiceList): Promise<PhoneFacts> {
  const port = services.ports[LOCKDOWN];
  if (!port) throw new Error('the phone lists no lockdown service');
  const connection = await stack.connect(port);
  try {
    await checkIn(connection);
    const domain = async (Domain: string) =>
      (await askShim(connection, { Request: 'GetValue', Domain })).Value as Values;
    return factsOf(await domain('com.apple.mobile.battery'), await domain('com.apple.disk_usage'));
  } finally {
    connection.close();
  }
}
