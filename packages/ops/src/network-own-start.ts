import { reportProgress, type NetworkPath } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import type { Capture } from './network-capture.js';
import {
  begun,
  connectPhone,
  connectRefusal,
  connects,
  type Connected,
} from './network-connect.js';
import { hostPort, ownProxy, SEES_OWN, startOwnProxy } from './network-own.js';
import { PAIR_HINT, pairedNow, type Paired } from './network-pair.js';
import type { Policy } from './policy.js';
import { notCaptured } from './runner-only.js';
import type { Session } from './session.js';
import { setCondition } from './conditions-change.js';
import { ToolError } from './tool.js';

/** The device's proxy, or why this tool can neither read nor set it, as an iPhone's in its Wi-Fi settings; any other fault is thrown. */
export const proxyNow = (s: Session) =>
  s.device.settings.get('proxy').catch((e: unknown) => {
    if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return e;
    throw e;
  });

/** Why appdyno's proxy cannot run for this device from here, if it cannot: what `paths` and `start` both go by. */
export async function ownProxyRefusal(s: Session, policy: Policy, was: string | Error) {
  const cloud = notCaptured(s);
  if (cloud) return cloud;
  if (!s.owner)
    return new ToolError(
      "appdyno's proxy runs in the server's process, and a command line's ends with its command",
      'UNSUPPORTED',
      'run it through appdyno mcp, or give proxy: one you run',
    );
  const cannot = await s.device.settings.cannotSet?.('proxy');
  if (cannot)
    return new ToolError(`${cannot}; the probe sees a simulator's app: via probe`, 'UNSUPPORTED');
  if (was instanceof Error && !policy.proxyAddress && !pairedNow(s.device.serial))
    return connects(s)
      ? connectRefusal(s, policy)
      : new ToolError(was.message, 'UNSUPPORTED', PAIR_HINT);
  return undefined;
}

/** What a proxy a person runs sees. */
export const SEES_PROXY =
  'a proxy you run, for the apps that keep the system proxy: HTTPS by its host unless the proxy decrypts it with its own CA on the device (none installed here); bodies only in its export. Not pinned apps';

/** What appdyno's proxy, or one a person runs, sees on this device, or why it cannot run for it. */
export async function ownProxyPath(
  s: Session,
  policy: Policy,
  was: string | Error,
): Promise<NetworkPath> {
  // appdyno's own is said only where a start would run it
  const refusal = await ownProxyRefusal(s, policy, was);
  if (typeof was === 'string')
    return { via: 'proxy', sees: `${SEES_PROXY}. Now: ${was}.${refusal ? '' : ` ${SEES_OWN}`}` };
  if (refusal)
    return {
      via: 'proxy',
      // a device a person points by hand: what lets appdyno's own run for it, as a start says
      refused: refusal.hint ? `${refusal.message}; ${refusal.hint}` : refusal.message,
    };
  const paired = pairedNow(s.device.serial);
  const from = paired
    ? `, from the iPhone at ${paired.client}, paired in the Mac app on ${hostPort(paired.address, paired.port)}`
    : policy.proxyAddress
      ? `, on ${policy.proxyAddress}, where a person points this device's Wi-Fi`
      : "; start sets this phone's Wi-Fi proxy in its Settings once a person says yes, and stop puts it back";
  return { via: 'proxy', sees: `${SEES_OWN}${from}` };
}

/**
 * A capture by appdyno's own proxy on this Mac, the device pointed at it where its proxy can be set: through
 * the device's own reverse port, written down and put back as `set_device proxy` is. A device a person points there finds it on the
 * address `--proxy-address` gives, or an iPhone the Mac app paired through the gate the app listens with. It runs in
 * this process, as a command line's ends with its command.
 */
export async function startOwnProxyCapture(
  s: Session,
  policy: Policy,
  bodies: boolean,
  was: string | Error,
): Promise<{ capture: Capture; paired?: Paired | undefined; connected?: Connected }> {
  const refused = await ownProxyRefusal(s, policy, was);
  if (refused) throw refused;
  reportProgress("starting appdyno's proxy");
  // the Mac app's gate listens for a paired iPhone: this proxy, on the loopback alone, is where it passes it on
  const paired = was instanceof Error ? pairedNow(s.device.serial) : undefined;
  if (was instanceof Error && !paired && !policy.proxyAddress)
    return connectPhone(s, policy, bodies, () => startOwnProxyCapture(s, policy, bodies, was));
  const handle = await startOwnProxy({
    bodies,
    ...(paired
      ? { gate: { address: paired.address, port: paired.port } }
      : { address: policy.proxyAddress, client: policy.proxyClient }),
    // a simulator is refused above: a virtual device here is an emulator
    emulator: s.device.virtual,
    phone: !s.device.virtual,
    // a device a person points here keeps its port and its CA, set and trusted once
    ...(was instanceof Error && { kept: s.device.serial }),
  });
  const proxy = `127.0.0.1:${String(handle.port)}`;
  try {
    if (!(was instanceof Error)) await setCondition(s, 'proxy', proxy);
  } catch (e) {
    await ownProxy.stop(handle);
    throw e;
  }
  return { capture: begun(s, handle, bodies), paired };
}
