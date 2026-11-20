import { rmSync } from 'node:fs';
import { isIP } from 'node:net';
import {
  captureFolder,
  folderDetail,
  probeEntries,
  probeUnseen,
  readLog,
  unreadLog,
  writeControl,
  type NetworkAnswer,
  type NetworkHandle,
  type NetworkSource,
} from '@appdyno/core';
import { startProxy, type RunningProxy } from './proxy/server.js';

/** The proxies this process runs, by their capture's folder. */
const running = new Map<string, RunningProxy>();

/** What appdyno's proxy sees, as `paths` and a start say it. */
export const SEES_OWN =
  "With no proxy given, appdyno's own on this Mac: every app's HTTP whole; HTTPS whole where the app trusts the capture's CA, else by its host from its second connection, where the app's refusal said so (one that refuses silently fails each time); bodies, mock and throttle as the probe's. Not apps that name their own proxy or none, nor Flutter's dart:io; a pinned app's HTTPS by its host";

/**
 * appdyno's proxy for a capture, in this process, in a folder of its own: its handle, which names the folder, the port
 * on this Mac's loopback, and the file of the capture's CA, whose certificate a device may be asked to trust.
 */
export async function startOwnProxy(o: {
  bodies: boolean;
  address?: string | undefined;
  client?: string | undefined;
  emulator: boolean;
}): Promise<NetworkHandle> {
  const { dir, log } = captureFolder();
  writeControl(dir, { bodies: o.bodies, rules: [] });
  try {
    const p = await startProxy({
      dir,
      address: o.address,
      client: o.client,
      emulator: o.emulator,
    });
    running.set(dir, p);
    void p.closed.then(() => running.delete(dir));
    return { via: 'proxy', dir, log, port: p.port, ca: p.ca.certFile, caName: p.ca.name };
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

/** Ends at once a proxy this process runs for the capture of that handle: one another process runs ends with its folder. */
export const closeOwnProxy = (h: NetworkHandle) => running.get(String(h.dir))?.close();

/** What a start of appdyno's proxy says: where it listens, what it set, and whose CA reads HTTPS. */
export function ownProxyStarted(
  c: { handle?: NetworkHandle | undefined },
  byPerson: boolean,
  address: string | undefined,
) {
  const h = c.handle ?? {};
  const port = String(h.port);
  const there = address && `${isIP(address) === 6 ? `[${address}]` : address}:${port}`;
  const where = byPerson
    ? `appdyno's proxy listens on ${String(there)}: set this device's Wi-Fi proxy to it, which appdyno cannot`
    : `traffic goes through appdyno's proxy at 127.0.0.1:${port}, none before, put back at stop${there ? `; it listens on ${there} too` : ''}`;
  return `${where}. HTTPS is read whole where the app trusts the capture's CA, ${String(h.caName)} (${String(h.ca)}), which set_device certificate appdyno puts on the device, or says how; else by its host from its second connection, where the app's refusal said so; one that refuses silently fails each time`;
}

const read = async (h: NetworkHandle): Promise<NetworkAnswer> => {
  const text = await readLog(h);
  return { entries: probeEntries(text), ...probeUnseen(text) };
};

/**
 * appdyno's proxy as a capture's way: its folder read and told as the simulator's probe's is. Its stop ends the proxy
 * where this process runs it; where another does, the folder gone ends it there. The log is read before, as a request
 * the close cuts would read as failed, and a log that cannot be read is said after, ending nothing less.
 */
export const ownProxy: Required<Pick<NetworkSource, 'read' | 'stop' | 'control' | 'detail'>> = {
  read,
  async stop(h) {
    const answer = await read(h).catch(unreadLog);
    closeOwnProxy(h);
    rmSync(String(h.dir), { recursive: true, force: true });
    return answer;
  },
  control: (h, control) => writeControl(String(h.dir), control),
  detail: folderDetail,
};
