import { reportProgress } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { byNow, captures, type Capture } from './network-capture.js';
import { ownProxy, startOwnProxy } from './network-own.js';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { setCondition } from './settings.js';
import { ToolError } from './tool.js';

/** The device's proxy, or why this tool can neither read nor set it, as an iPhone's in its Wi-Fi settings; any other fault is thrown. */
export const proxyNow = (s: Session) =>
  s.device.settings.get('proxy').catch((e: unknown) => {
    if (e instanceof DeviceError && e.code === 'UNSUPPORTED') return e;
    throw e;
  });

/** Why appdyno's proxy cannot run for this device from here, if it cannot: what `paths` and `start` both go by. */
export async function ownProxyRefusal(s: Session, policy: Policy, was: string | Error) {
  if (!s.owner)
    return new ToolError(
      "appdyno's proxy runs in the server's process, and a command line's ends with its command",
      'UNSUPPORTED',
      'run it through appdyno mcp, or give proxy: one you run',
    );
  const cannot = await s.device.settings.cannotSet?.('proxy');
  if (cannot)
    return new ToolError(`${cannot}; the probe sees a simulator's app: via probe`, 'UNSUPPORTED');
  if (was instanceof Error && !policy.proxyAddress)
    return new ToolError(
      was.message,
      'UNSUPPORTED',
      "a person points its Wi-Fi at appdyno's proxy where the server was started with --proxy-address and --proxy-client, the device's address",
    );
  return undefined;
}

/**
 * A capture by appdyno's own proxy on this Mac, the device pointed at it where its proxy can be set: through
 * the device's own reverse port, written down and put back as `set_device proxy` is. A device a person points there finds it on the
 * address `--proxy-address` gives. It runs in this process, as a command line's ends with its command.
 */
export async function startOwnProxyCapture(
  s: Session,
  policy: Policy,
  bodies: boolean,
  was: string | Error,
) {
  const refused = await ownProxyRefusal(s, policy, was);
  if (refused) throw refused;
  reportProgress("starting appdyno's proxy");
  const handle = await startOwnProxy({
    bodies,
    address: policy.proxyAddress,
    client: policy.proxyClient,
    // a simulator is refused above: a virtual device here is an emulator
    emulator: s.device.virtual,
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
  const capture: Capture = {
    via: 'proxy',
    since: Date.now(),
    handle,
    proxy,
    ...(bodies && { bodies }),
    owner: s.owner,
    by: byNow(),
  };
  captures.write(s.device.serial, capture);
  return capture;
}
