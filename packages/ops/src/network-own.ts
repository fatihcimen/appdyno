import { rmSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import {
  captureFolder,
  endFolder,
  safeName,
  stateDir,
  folderDetail,
  folderDetails,
  readCaptured,
  unreadLog,
  writeControl,
  type NetworkAnswer,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { CA_PATH, startProxy, type RunningProxy } from './proxy/server.js';

/** The proxies this process runs, by their capture's folder. */
const running = new Map<string, RunningProxy>();

/**
 * The port each device a person points at the proxy is pointed at, by its id: the last capture's for it, kept for this
 * server's life, so that the person's Wi-Fi setting holds from one capture to the next, whatever captured between them.
 */
const personPorts = new Map<string, number>();

/** Where the CA kept for a device a person points at the proxy is, in the state folder, by the device's id. */
export const keptCaHome = (serial: string) => join(stateDir(), 'network-ca', safeName(serial));

/** An address and a port as a URL has them: an IPv6 address in brackets. */
export const hostPort = (address: string, port: unknown) =>
  `${isIP(address) === 6 ? `[${address}]` : address}:${String(port)}`;

/** What appdyno's proxy sees, as `paths` and a start say it. */
export const SEES_OWN =
  "With no proxy given, appdyno's own on this Mac: every app's HTTP; HTTPS whole where the app trusts the capture's CA, else by its host; bodies with bodies: true, mock and throttle. An action's answer does not name its requests: read with after lists them. Not apps that set their own proxy or none, nor Flutter's dart:io";

/**
 * appdyno's proxy for a capture, in this process, in a folder of its own: its handle, which names the folder, the port
 * on this Mac's loopback, and the file of the capture's CA, whose certificate a device may be asked to trust. For
 * `kept`, a device a person points at it on `address`, the port and the CA are those it had before, and the handle
 * names the URL the proxy gives the CA at.
 */
export async function startOwnProxy(o: {
  bodies: boolean;
  address?: string | undefined;
  client?: string | undefined;
  emulator: boolean;
  phone?: boolean | undefined;
  kept?: string | undefined;
  /** Where its requests' numbers start: past a simulator's probe's, beside which it writes in one log. */
  numbersFrom?: number | undefined;
  /** Where the Mac app's gate takes a paired iPhone in, and passes it on here. */
  gate?: { address: string; port: number } | undefined;
}): Promise<NetworkHandle> {
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: o.bodies, rules: [] });
  try {
    const p = await startProxy({
      dir,
      address: o.address,
      client: o.client,
      emulator: o.emulator,
      phone: o.phone,
      numbersFrom: o.numbersFrom,
      gate: o.gate,
      ...(o.kept && { port: personPorts.get(o.kept), caHome: keptCaHome(o.kept) }),
    });
    running.set(dir, p);
    void p.closed.then(() => running.delete(dir));
    if (o.kept) personPorts.set(o.kept, p.port);
    const caUrl = o.kept && o.address && `http://${hostPort(o.address, p.port)}${CA_PATH}`;
    return {
      via: 'proxy',
      dir,
      log,
      port: p.port,
      ca: p.ca.certFile,
      caName: p.ca.name,
      ...(caUrl && { caUrl }),
    };
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

/** Ends at once a proxy this process runs for the capture of that handle: one another process runs ends with its folder. */
export const closeOwnProxy = (h: NetworkHandle) => running.get(String(h.dir))?.close();

/**
 * What a start of appdyno's proxy says: where it listens, what it set, whose CA reads HTTPS, and of an app that runs
 * already, that what it opened before goes around the proxy.
 */
export function ownProxyStarted(
  c: { handle?: NetworkHandle | undefined },
  o: {
    byPerson: boolean;
    address?: string | undefined;
    running?: string | undefined;
    paired?: { client: string; address: string; port: number } | undefined;
    connected?: { network: string; proxy: string; was: string } | undefined;
  },
) {
  const h = c.handle ?? {};
  const port = String(h.port);
  const { paired, connected } = o;
  const there = o.address && hostPort(o.address, port);
  const where = connected
    ? `this phone's Wi-Fi proxy on ${connected.network} is ${connected.proxy}, ${connected.was} before, put back at stop`
    : paired
      ? `appdyno's proxy takes the iPhone at ${paired.client} on ${hostPort(paired.address, paired.port)}, as the Mac app paired it, where its Wi-Fi proxy is set`
      : o.byPerson
        ? `appdyno's proxy listens on ${String(there)}: set this device's Wi-Fi proxy to it, which appdyno cannot; the port stays for this server's life`
        : `traffic goes through appdyno's proxy at 127.0.0.1:${port}, none before, put back at stop${there ? `; it listens on ${there} too` : ''}`;
  const trusted = connected
    ? `the CA appdyno keeps for it, ${String(h.caName)}, which set_device certificate appdyno puts on the phone by the same yes`
    : paired
      ? `the CA appdyno keeps for it, ${String(h.caName)}, which its QR installs`
      : typeof h.caUrl === 'string'
        ? `the CA appdyno keeps for this device, ${String(h.caName)}, which a person installs once from ${h.caUrl} (set_device certificate appdyno says how)`
        : `the capture's CA, ${String(h.caName)} (${String(h.ca)}), which set_device certificate appdyno puts on the device, or says how`;
  // a client keeps a connection open to a host for its next requests, which go on to the host, not through the proxy
  const before = o.running ? `. Restart ${o.running}: its open connections skip the proxy` : '';
  return `${where}. HTTPS is read whole where the app trusts ${trusted}; else by its host from its second connection, where the app's refusal said so; one that refuses silently fails each time${before}`;
}

const read = async (h: NetworkHandle): Promise<NetworkAnswer> => {
  const { entries, unseen } = await readCaptured(h);
  return { entries, ...(unseen && { unseen }) };
};

/**
 * appdyno's proxy as a capture's way: its folder read and told as the simulator's probe's is. Its stop ends the proxy
 * where this process runs it; where another does, the folder gone ends it there. The log is read before, as a request
 * the close cuts would read as failed, and a log that cannot be read is said after, ending nothing less.
 */
export const ownProxy: Required<
  Pick<NetworkSource, 'read' | 'stop' | 'control' | 'detail' | 'detailMany'>
> = {
  read,
  async stop(h) {
    const answer = await read(h).catch(unreadLog);
    closeOwnProxy(h);
    endFolder(h);
    return answer;
  },
  control: (h, control) => writeControl(String(h.dir), control),
  detail: folderDetail,
  detailMany: folderDetails,
};
