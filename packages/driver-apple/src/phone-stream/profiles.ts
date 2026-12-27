import { plistXml, type Plist } from '../usbmux.js';
import type { IpStack } from './ipstack.js';
import type { ServiceList } from './services.js';
import { askShim, checkIn } from './shim.js';

/**
 * A phone's configuration profiles, by the service Apple's own configuration tools speak to: what is installed, one
 * more queued as if downloaded, which a person or the runner then installs in Settings, and one taken off.
 */
const MC_INSTALL = 'com.apple.mobile.MCInstall.shim.remote';

type Answer = Record<string, unknown>;
type Ask = (message: Record<string, Plist>) => Promise<Answer>;

/** `use` with the phone's profiles to ask of; a service that ends without an answer refuses. */
export async function withProfiles<T>(
  stack: IpStack,
  services: ServiceList,
  use: (ask: Ask) => Promise<T>,
): Promise<T> {
  const port = services.ports[MC_INSTALL];
  if (!port) throw new Error('the phone lists no service for its profiles');
  const connection = await stack.connect(port);
  const ended = new Promise<never>((_, reject) => {
    connection.onClose((why) =>
      reject(new Error(`the phone ended its service for profiles: ${why}`)),
    );
  });
  ended.catch(() => undefined);
  try {
    return await Promise.race([
      ended,
      checkIn(connection).then(() => use((message) => askShim(connection, message))),
    ]);
  } finally {
    connection.close();
  }
}

async function acknowledged(ask: Ask, message: Record<string, Plist> & { RequestType: string }) {
  const answer = await ask(message);
  if (answer.Status === 'Acknowledged') return answer;
  const [first] = (answer.ErrorChain ?? []) as { LocalizedDescription?: string }[];
  throw new Error(
    `the phone refused ${message.RequestType}: ${first?.LocalizedDescription ?? String(answer.Status)}`,
  );
}

/** The identifiers of the profiles installed: one queued and not yet installed is in none of them. */
export async function installedProfiles(ask: Ask) {
  const { OrderedIdentifiers } = await acknowledged(ask, { RequestType: 'GetProfileList' });
  return (OrderedIdentifiers ?? []) as string[];
}

/** Hands the phone a profile, which its Settings lists as downloaded: iOS drops one not installed in 8 minutes. */
export async function queueProfile(ask: Ask, profile: string) {
  await acknowledged(ask, { RequestType: 'InstallProfile', Payload: Buffer.from(profile) });
}

/** Takes off the profile of that identifier, as the phone holds it; false where it holds none. */
export async function removeProfile(ask: Ask, id: string) {
  const list = await acknowledged(ask, { RequestType: 'GetProfileList' });
  const held = (
    list.ProfileMetadata as Partial<Record<string, Record<string, Plist>>> | undefined
  )?.[id];
  if (!held) return false;
  const named = plistXml({
    PayloadType: 'Configuration',
    PayloadIdentifier: id,
    PayloadUUID: held.PayloadUUID ?? '',
    PayloadVersion: held.PayloadVersion ?? 1,
  });
  await acknowledged(ask, { RequestType: 'RemoveProfile', ProfileIdentifier: Buffer.from(named) });
  return true;
}
