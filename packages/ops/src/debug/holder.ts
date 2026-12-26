import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Device } from '@appdyno/core';
import { attached, keepRecord } from './held.js';
import { listenAt } from './holder-socket.js';
import { work } from './work.js';

/** A debugger nobody has asked for this long is let go: a command line that began it may be closed. */
const IDLE_MS = 30 * 60_000;

/**
 * Puts a debugger on the app and holds it for the commands to come, each a process of its own, which ask it over a
 * socket only this user can open. Returns once it is attached; `ended` once it has let go, by a command, its app's end,
 * or its time.
 */
export async function holdDebugger(
  device: Pick<Device, 'debug' | 'serial'>,
  app: string,
  { idleMs = IDLE_MS } = {},
) {
  const debug = await attached(device, app);
  // a folder of this user's alone, with a name short enough for a socket's
  const folder = mkdtempSync(join(tmpdir(), 'appdyno-debug-'));
  const socket = join(folder, 's');
  const over = new Promise<void>((done) => debug.onChange(() => debug.over && done()));
  let idle: NodeJS.Timeout | undefined;
  const asked = () => {
    clearTimeout(idle);
    idle = setTimeout(() => void debug.detach(), idleMs);
  };
  const server = await listenAt(socket, (ask) => {
    asked();
    return work(debug, ask);
  }).catch(async (e: unknown) => {
    await debug.detach();
    throw e;
  });
  asked();
  keepRecord(device.serial, debug, socket);
  const ended = over.then(async () => {
    clearTimeout(idle);
    // the ask that let it go has its answer first
    await new Promise((closed) => server.close(closed));
    rmSync(folder, { recursive: true, force: true });
  });
  return { ended, letGo: () => debug.detach() };
}
