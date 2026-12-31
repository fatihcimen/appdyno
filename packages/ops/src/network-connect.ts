import {
  CERTIFICATE,
  isThisProcess,
  macName,
  ownerGone,
  type NetworkHandle,
  type Owner,
} from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { approveConnect } from './approval.js';
import { agreeTo, byOwnHands, readCa } from './certificate.js';
import { restoreCondition, setCondition } from './conditions-change.js';
import { conditions, keep } from './conditions-kept.js';
import { byNow, captures, proxyCa, type Capture } from './network-capture.js';
import { onNetworkOf } from './network-lan.js';
import { hostPort, keptCaHome, ownProxy, startOwnProxy } from './network-own.js';
import {
  cardElsewhere,
  PAIR_HINT,
  phonePairing,
  tellConnecting,
  type PhoneCard,
} from './network-pair.js';
import { checkInSettings, checkLocked, type Policy } from './policy.js';
import { keptCa } from './proxy/tls.js';
import type { Session } from './session.js';
import { ToolError } from './tool.js';

const DOING = 'capture_network start via=proxy';

/** Whether a runner sets this device's Wi-Fi proxy in its Settings, as an iPhone's. */
export const connects = (s: Session) => s.device.settings.wifi !== undefined;

/** Why this server may not set the phone up, if it may not: a person still can, in the Mac app. */
export function connectRefusal(s: Session, policy: Policy) {
  try {
    checkLocked(policy, `${DOING} on a phone`);
    checkInSettings(policy, s.device.platform);
    return undefined;
  } catch (e) {
    return orInTheApp(e);
  }
}

const orInTheApp = (e: unknown) => {
  if (!(e instanceof ToolError)) throw e;
  return new ToolError(e.message, e.code, [e.hint, PAIR_HINT].filter(Boolean).join('; or '));
};

/** What a phone was set to: its Wi-Fi network, the proxy there now, and the one before. */
export type Connected = { network: string; proxy: string; was: string };

/** A capture by appdyno's proxy, written down as it begins. */
export function begun(s: Session, handle: NetworkHandle, bodies: boolean) {
  const capture: Capture = {
    via: 'proxy',
    since: Date.now(),
    handle,
    proxy: `127.0.0.1:${String(handle.port)}`,
    ...(bodies && { bodies }),
    owner: s.owner,
    by: byNow(),
  };
  captures.write(s.device.serial, capture);
  return capture;
}

/**
 * A capture for a phone whose Wi-Fi proxy is in its Settings and which no card has paired: once a person said yes,
 * appdyno's proxy listens on this Mac's address on the phone's network for that phone alone, and the runner sets the
 * phone's Wi-Fi proxy to it, written down and put back as any condition is. The yes covers the proxy's CA too, which
 * `set_device certificate appdyno` puts on. Where Settings shows another page than the one known, nothing is set, and the
 * answer has what the caller's own hands need; `paired` then starts the capture as the phone comes.
 */
export async function connectPhone(
  s: Session,
  policy: Policy,
  bodies: boolean,
  paired: () => Promise<unknown>,
): Promise<{ capture: Capture; connected: Connected }> {
  const { serial, settings } = s.device;
  // this Mac's own file: nothing is on the phone yet
  const ca = await keptCa(keptCaHome(serial), await macName());
  await approveConnect(policy, s, DOING, ca.name).catch((e: unknown) => {
    throw orInTheApp(e);
  });
  endPairing(s);
  try {
    const wifi = await settings.wifi?.();
    if (!wifi) throw new DeviceError('UNSUPPORTED', 'this phone tells no Wi-Fi network');
    const address = onNetworkOf(wifi.address, wifi.mask);
    if (!address)
      throw new ToolError(
        `the phone is on the Wi-Fi ${wifi.network} at ${wifi.address}, and this Mac has no address there`,
        'UNSUPPORTED',
        "join this Mac and the phone to one network; a VPN on this Mac may hide the network's address",
      );
    const handle = await startOwnProxy({
      bodies,
      address,
      client: wifi.address,
      emulator: false,
      kept: serial,
    });
    const proxy = hostPort(address, handle.port);
    try {
      const set = await setCondition(s, 'wifi_proxy', proxy, wifi.network);
      if (set.now !== proxy)
        throw new ToolError(
          `the phone's Wi-Fi proxy reads ${set.now} after it was set to ${proxy}`,
          'INTERNAL',
        );
    } catch (e) {
      await ownProxy.stop(handle);
      throw e;
    }
    s.acted();
    const capture = begun(s, handle, bodies);
    agreeTo(s, ca.sha256);
    tellConnecting(serial, { by: capture.by, proxied: true });
    return { capture, connected: { network: wifi.network, proxy, was: wifi.proxy } };
  } catch (e) {
    s.acted();
    if (e instanceof DeviceError && e.code === 'UNSUPPORTED' && !e.hint)
      throw await forHands(s, e, readCa(ca.certFile), paired);
    throw e;
  }
}

/** The phones each session's own pairing takes in, and what is said once it is over. */
const pairings = new WeakMap<Session, ReturnType<typeof phonePairing>>();
export const pairingHeld = (s: Session) => pairings.has(s);

export function endPairing(s: Session) {
  const held = pairings.get(s);
  pairings.delete(s);
  void held?.end();
  return held !== undefined;
}

/**
 * What the caller's own hands need where this tool lost its way in the phone's Settings: an address that pairs the phone
 * that opens it, good once, and the server and the port. The CA it gives is written down before, so that it comes off
 * whoever's hands put it on; the Wi-Fi proxy is theirs to put back.
 */
async function forHands(
  s: Session,
  e: DeviceError,
  ca: ReturnType<typeof readCa>,
  paired: () => Promise<unknown>,
) {
  const { serial, settings } = s.device;
  if (cardElsewhere(serial))
    return new ToolError(e.message, e.code, `the Mac app listens for it now: ${PAIR_HINT}`);
  let card: PhoneCard | undefined;
  let began = false;
  const pairing = phonePairing(serial, (now) => {
    card = now;
    if (!now.paired || began) return;
    began = true;
    tellConnecting(serial, { by: byNow(), proxied: false });
    // one that cannot start is said by the read that finds none
    void paired().catch(() => (began = false));
  });
  await pairing.on();
  if (!card?.url || !card.address)
    return new ToolError(`${e.message}; ${card?.fault ?? 'nothing listens for the phone'}`, e.code);
  pairings.set(s, pairing);
  const there = await settings.certificates?.installed?.(ca.sha256).catch(() => false);
  if (!there)
    await keep(s, (now = {}) => ({
      ...now,
      [CERTIFICATE]: now[CERTIFICATE] ?? {
        was: 'none',
        now: `${ca.sha256} ${ca.who}`,
        ...(ca.name && { ca: ca.name }),
        owner: s.owner,
      },
    }));
  agreeTo(s, ca.sha256);
  return new ToolError(
    `${e.message}: nothing was set`,
    e.code,
    byOwnHands(
      `open_link ${card.url} on the phone within 10 minutes, which pairs it, downloads the certificate and starts the capture; Settings, Wi-Fi, the network's page, Configure Proxy, Manual: Server ${card.address}, Port ${String(card.port)}, Save; then set_device certificate appdyno. Set the proxy back by hand before stop`,
    ),
  );
}

/** The SHA-256 of the CA the capture reads HTTPS by; none where its file has gone. */
function caOf(c: Capture) {
  const file = proxyCa(c);
  try {
    return file && readCa(file).sha256;
  } catch {
    return undefined;
  }
}

/** What a capture's end takes back of a phone: what is written down as this process's, or as the capture's own owner's. */
export function connectedPhone(s: Session, c: Capture) {
  const { serial } = s.device;
  // what a process that died left goes back after, unless another hand changed it since
  const mine = c.via === 'proxy' && !ownerGone(c.owner);
  // read before the capture's folder goes, which its CA is in where none is kept for the device
  const sha256 = mine ? caOf(c) : undefined;
  const back = async (name: 'wifi_proxy' | typeof CERTIFICATE, owner: Owner | undefined) => {
    await restoreCondition(s, name, owner);
    const left = conditions.read(serial)?.[name];
    if (left && (!left.owner || isThisProcess(left.owner)))
      throw new ToolError(
        `the phone still has the capture's ${name === CERTIFICATE ? 'certificate' : 'Wi-Fi proxy'}`,
        'INTERNAL',
        'set_device restore tries again',
      );
  };
  return {
    proxyBack: async () => {
      if (mine && conditions.read(serial)?.wifi_proxy) await back('wifi_proxy', c.owner);
    },
    /** The capture's own CA on a phone, which its Settings holds: the yes it went on by was for the capture. */
    caBack: async () => {
      const held = conditions.read(serial)?.[CERTIFICATE]?.now;
      if (sha256 && held?.startsWith(sha256) && s.device.settings.certificates?.inSettings)
        await back(CERTIFICATE, c.owner);
    },
    /** The phone is told of no more, and what its own hands set is said. */
    over: () => {
      agreeTo(s, undefined);
      tellConnecting(serial, undefined);
      return endPairing(s)
        ? 'its Wi-Fi proxy is as your own hands set it: turn it back in Settings, or the phone has no network'
        : undefined;
    },
  };
}
